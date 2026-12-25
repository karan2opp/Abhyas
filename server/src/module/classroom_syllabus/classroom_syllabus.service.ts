import { and, asc, count, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";
import db from "../../common/db/index.js";
import { classroomQuestions, classroomSyllabi, syllabusModules, syllabusTopics } from "../../common/db/schema.js";
import { ApiError } from "../../common/utils/ApiError.js";
import { runWithUsageContext } from "../../common/agent/usage_context.js";
import type { Requester } from "../../common/permissions/index.js";
import { assertCredits } from "../billing/usage.service.js";
import { assertCanManageClassroom, assertCanViewClassroom } from "../classrooms/classroom.service.js";
import { topicKey } from "../question_bank/question_bank_topic_tree.js";
import { extractSyllabusModules, readSyllabusPdf } from "./syllabus_reader.js";
import type { SaveSyllabusDto } from "./dto/classroom_syllabus.dto.js";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

// A classroom's modules with their topics, in syllabus order. Empty when it has no syllabus. No permission check: for other services.
export const listClassroomModules = async (classroomId: string, tx: typeof db | Tx = db) => {
    const rows = await tx.select({ id: syllabusModules.id, name: syllabusModules.name, topicId: syllabusTopics.id, topicName: syllabusTopics.name })
        .from(syllabusModules)
        .innerJoin(classroomSyllabi, eq(classroomSyllabi.id, syllabusModules.syllabusId))
        .leftJoin(syllabusTopics, eq(syllabusTopics.moduleId, syllabusModules.id))
        .where(eq(classroomSyllabi.classroomId, classroomId))
        .orderBy(asc(syllabusModules.position), asc(syllabusTopics.position));

    const modules = new Map<string, { id: string; name: string; topics: { id: string; name: string }[] }>();
    for (const row of rows) {
        if (!modules.has(row.id)) modules.set(row.id, { id: row.id, name: row.name, topics: [] });
        if (row.topicId && row.topicName) modules.get(row.id)!.topics.push({ id: row.topicId, name: row.topicName });
    }
    return [...modules.values()];
};

const loadSyllabus = async (classroomId: string) => {
    const [syllabus] = await db.select({ title: classroomSyllabi.title, updatedAt: classroomSyllabi.updatedAt })
        .from(classroomSyllabi).where(eq(classroomSyllabi.classroomId, classroomId));
    return syllabus ? { ...syllabus, modules: await listClassroomModules(classroomId) } : null;
};

// The saved syllabus, or null when the classroom has none yet.
export const getSyllabus = async (classroomId: string, requester: Requester) => {
    await assertCanViewClassroom(requester, classroomId);
    return loadSyllabus(classroomId);
};

// Reads a PDF or pasted text into a draft for the teacher to check. Nothing is saved.
export const readSyllabus = async (classroomId: string, text: string, requester: Requester, pdf?: Express.Multer.File) => {
    await assertCanManageClassroom(requester, classroomId);
    if (!pdf && !text) throw ApiError.badRequest("Upload the syllabus PDF or paste its text");
    await assertCredits(requester.organisationId);
    const syllabusText = pdf ? await readSyllabusPdf(pdf.buffer) : text;
    // The file upload step loses the context set at sign-in, so who the AI call is for (whose credits it uses) is set again here.
    return runWithUsageContext({ userId: requester.id, organisationId: requester.organisationId }, () => extractSyllabusModules(syllabusText));
};

type Named = { id: string; name: string };

// Which saved item each sent one is: the one with its id, else one with the same name, else none (it is new).
const matchSaved = <T extends Named>(sent: { id?: string | undefined; name: string }[], saved: T[]): (T | undefined)[] => {
    const free = new Map(saved.map((item) => [item.id, item]));
    const take = (item: T | undefined) => {
        if (item) free.delete(item.id);
        return item;
    };
    const byId = sent.map((item) => take(item.id ? free.get(item.id) : undefined));
    return sent.map((item, i) => byId[i] ?? take([...free.values()].find((other) => topicKey(other.name) === topicKey(item.name))));
};

// Saves the checked list. Modules and topics that were there before keep their ids, so their questions stay with them.
export const saveSyllabus = async (classroomId: string, data: SaveSyllabusDto, requester: Requester) => {
    await assertCanManageClassroom(requester, classroomId);

    await db.transaction(async (tx) => {
        const values = { title: data.title, updatedBy: requester.id, updatedAt: new Date() };
        // Also locks the syllabus, so two people saving at once take turns.
        const [syllabus] = await tx.insert(classroomSyllabi)
            .values({ classroomId, ...values })
            .onConflictDoUpdate({ target: classroomSyllabi.classroomId, set: values })
            .returning({ id: classroomSyllabi.id });

        const saved = await listClassroomModules(classroomId, tx);
        const matched = matchSaved(data.modules, saved);
        const modules = data.modules.map((module, position) => {
            const before = matched[position];
            const topics = matchSaved(module.topics, before?.topics ?? []);
            const id = before?.id ?? createId();
            return {
                row: { id, syllabusId: syllabus!.id, name: module.name, position },
                topics: module.topics.map((topic, i) => ({ id: topics[i]?.id ?? createId(), moduleId: id, name: topic.name, position: i })),
            };
        });
        const topics = modules.flatMap((module) => module.topics);

        const keptModules = new Set(modules.map((module) => module.row.id));
        const keptTopics = new Set(topics.map((topic) => topic.id));
        const goneModules = saved.filter((module) => !keptModules.has(module.id)).map((module) => module.id);
        const goneTopics = saved.flatMap((module) => module.topics).filter((topic) => !keptTopics.has(topic.id)).map((topic) => topic.id);

        if (goneModules.length + goneTopics.length > 0) {
            const [affected] = await tx.select({ total: count() }).from(classroomQuestions).where(and(
                isNull(classroomQuestions.deletedAt),
                or(inArray(classroomQuestions.moduleId, goneModules), inArray(classroomQuestions.topicId, goneTopics)),
            ));
            const total = affected?.total ?? 0;
            if (total > 0 && !data.confirmRemoval) {
                throw ApiError.conflict(`${total === 1 ? "1 question belongs" : `${total} questions belong`} to a module or topic you removed. ${total === 1 ? "It" : "They"} will stay in the classroom, but without that module or topic.`);
            }
            // Their questions lose the link by themselves (ON DELETE SET NULL).
            await tx.delete(syllabusTopics).where(inArray(syllabusTopics.id, goneTopics));
            await tx.delete(syllabusModules).where(inArray(syllabusModules.id, goneModules));
        }

        await tx.insert(syllabusModules).values(modules.map((module) => module.row))
            .onConflictDoUpdate({ target: syllabusModules.id, set: { name: sql`excluded.name`, position: sql`excluded.position` } });
        if (topics.length > 0) {
            await tx.insert(syllabusTopics).values(topics)
                .onConflictDoUpdate({ target: syllabusTopics.id, set: { name: sql`excluded.name`, position: sql`excluded.position` } });
        }
    });
    return loadSyllabus(classroomId);
};

// Its modules and topics go with it; the questions stay, without a module.
export const deleteSyllabus = async (classroomId: string, requester: Requester) => {
    await assertCanManageClassroom(requester, classroomId);
    const [deleted] = await db.delete(classroomSyllabi).where(eq(classroomSyllabi.classroomId, classroomId)).returning({ id: classroomSyllabi.id });
    if (!deleted) throw ApiError.notFound("This classroom has no syllabus");
};
