import { and, eq, asc, sql, count, max, isNull, isNotNull } from "drizzle-orm";
import db from "../../common/db/index.js";
import { classrooms, classroomQuestions, classroomPotd, classroomQuestionProgress, syllabusModules, syllabusTopics } from "../../common/db/schema.js";
import { ApiError } from "../../common/utils/ApiError.js";
import { toPage, type PageParams } from "../../common/utils/pagination.js";
import type { Requester } from "../../common/permissions/index.js";
import { uploadToCloudinary, deleteFromCloudinaryByUrl } from "../../common/config/cloudinary.js";
import { assertCanManageClassroom, assertCanViewClassroom } from "../classrooms/classroom.service.js";
import { listClassroomModules } from "../classroom_syllabus/classroom_syllabus.service.js";
import type { SaveClassroomQuestionDto } from "./dto/classroom_question.dto.js";

export type SolvedFilter = "all" | "solved" | "unsolved";

// Which questions a list shows. "none" means the ones without a module (or without a topic).
export type QuestionScope = { filter: SolvedFilter; number?: number | undefined; moduleId?: string | undefined; topicId?: string | undefined };

// Today's date in India as YYYY-MM-DD: the Problem of the Day changes at Indian midnight.
const todayInIndia = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

// What a list shows for a question: everything except the answer (correct option and written solution), and whether this
// user ticked it solved. The video link is shown openly, as its own button.
const listColumns = {
    id: classroomQuestions.id,
    number: classroomQuestions.number,
    moduleId: classroomQuestions.moduleId,
    moduleName: syllabusModules.name,
    topicId: classroomQuestions.topicId,
    topicName: syllabusTopics.name,
    type: classroomQuestions.type,
    questionText: classroomQuestions.questionText,
    imageUrl: classroomQuestions.imageUrl,
    options: classroomQuestions.options,
    videoUrl: classroomQuestions.videoUrl,
    createdAt: classroomQuestions.createdAt,
    solved: sql<boolean>`${classroomQuestionProgress.id} is not null`,
};

const solvedBy = (userId: string) => and(
    eq(classroomQuestionProgress.questionId, classroomQuestions.id),
    eq(classroomQuestionProgress.studentId, userId),
);

// Questions as `listColumns` shows them to this user.
const selectQuestions = (userId: string) => db.select(listColumns).from(classroomQuestions)
    .leftJoin(classroomQuestionProgress, solvedBy(userId))
    .leftJoin(syllabusModules, eq(syllabusModules.id, classroomQuestions.moduleId))
    .leftJoin(syllabusTopics, eq(syllabusTopics.id, classroomQuestions.topicId));

// The classroom's questions that haven't been deleted. Every read goes through this.
const activeIn = (classroomId: string) => and(eq(classroomQuestions.classroomId, classroomId), isNull(classroomQuestions.deletedAt));

const findQuestion = async (classroomId: string, questionId: string) => {
    const [question] = await db.select().from(classroomQuestions)
        .where(and(eq(classroomQuestions.id, questionId), activeIn(classroomId)));
    if (!question) throw ApiError.notFound("Question not found");
    return question;
};

// The form's fields as table columns. Only an MCQ keeps options and a correct option.
const toColumns = (data: SaveClassroomQuestionDto) => ({
    type: data.type,
    questionText: data.questionText,
    options: data.type === "mcq" ? data.options : [],
    correctOption: data.type === "mcq" ? data.correctOption ?? null : null,
    solution: data.solution,
    videoUrl: data.videoUrl,
});

// ── Problem of the Day ───────────────────────────────────────────────────────
// Picked the first time anyone opens the classroom's questions on a day. Picks at random among the questions that have
// been POTD the fewest times, so none repeats until every question has had a turn, and a new question gets its turn
// before any repeat.
const getTodaysPotdId = async (classroomId: string): Promise<string | null> => {
    const day = todayInIndia();
    const findToday = async () => {
        const [row] = await db.select({ questionId: classroomPotd.questionId }).from(classroomPotd)
            .where(and(eq(classroomPotd.classroomId, classroomId), eq(classroomPotd.day, day)));
        return row?.questionId ?? null;
    };

    const existing = await findToday();
    if (existing) return existing;

    const [pick] = await db.select({ id: classroomQuestions.id })
        .from(classroomQuestions)
        .leftJoin(classroomPotd, eq(classroomPotd.questionId, classroomQuestions.id))
        .where(activeIn(classroomId))
        .groupBy(classroomQuestions.id)
        .orderBy(count(classroomPotd.id), sql`random()`)
        .limit(1);
    if (!pick) return null;

    // Two people opening the page at the same moment both try to save a pick: one row per classroom per day keeps the first.
    await db.insert(classroomPotd).values({ classroomId, questionId: pick.id, day }).onConflictDoNothing();
    return findToday();
};

// ── The questions page's first screen ───────────────────────────────────────
// Today's Problem of the Day, and how many questions there are (and this user solved) in each module and topic.
const getOverview = async (classroomId: string, requester: Requester) => {
    await assertCanViewClassroom(requester, classroomId);

    const [modules, groups, potdId] = await Promise.all([
        listClassroomModules(classroomId),
        db.select({ moduleId: classroomQuestions.moduleId, topicId: classroomQuestions.topicId, total: count(), solved: count(classroomQuestionProgress.id) })
            .from(classroomQuestions)
            .leftJoin(classroomQuestionProgress, solvedBy(requester.id))
            .where(activeIn(classroomId))
            .groupBy(classroomQuestions.moduleId, classroomQuestions.topicId),
        getTodaysPotdId(classroomId),
    ]);

    const countOf = (belongs: (group: (typeof groups)[number]) => boolean) => groups.filter(belongs)
        .reduce((sum, group) => ({ total: sum.total + group.total, solved: sum.solved + group.solved }), { total: 0, solved: 0 });

    const [potd = null] = potdId ? await selectQuestions(requester.id).where(eq(classroomQuestions.id, potdId)) : [];
    return {
        ...countOf(() => true),
        potd,
        modules: modules.map((module) => ({
            id: module.id,
            name: module.name,
            ...countOf((g) => g.moduleId === module.id),
            topics: module.topics.map((topic) => ({ ...topic, ...countOf((g) => g.topicId === topic.id) })),
            withoutTopic: countOf((g) => g.moduleId === module.id && !g.topicId),
        })),
        withoutModule: countOf((g) => !g.moduleId),
    };
};

// ── List (one page, Q1 first) ───────────────────────────────────────────────
// `number` looks up that one question instead, whatever the rest of the scope says.
const listQuestions = async (classroomId: string, requester: Requester, paging: PageParams, scope: QuestionScope) => {
    await assertCanViewClassroom(requester, classroomId);

    const inScope = scope.number !== undefined ? [eq(classroomQuestions.number, scope.number)] : [
        scope.moduleId && (scope.moduleId === "none" ? isNull(classroomQuestions.moduleId) : eq(classroomQuestions.moduleId, scope.moduleId)),
        scope.topicId && (scope.topicId === "none" ? isNull(classroomQuestions.topicId) : eq(classroomQuestions.topicId, scope.topicId)),
        scope.filter === "solved" && isNotNull(classroomQuestionProgress.id),
        scope.filter === "unsolved" && isNull(classroomQuestionProgress.id),
    ].filter((condition) => !!condition);
    const where = and(activeIn(classroomId), ...inScope);

    const [rows, [totals]] = await Promise.all([
        selectQuestions(requester.id).where(where).orderBy(asc(classroomQuestions.number)).limit(paging.limit).offset(paging.offset),
        db.select({ total: count() }).from(classroomQuestions)
            .leftJoin(classroomQuestionProgress, solvedBy(requester.id))
            .where(where),
    ]);
    return toPage(rows, totals?.total ?? 0, paging);
};

// ── Add / edit / delete (a teacher or manager who runs the classroom) ────────
// The module and topic to save, checked against the classroom's syllabus. Both are needed when there is something to choose from.
const placeInSyllabus = async (classroomId: string, data: SaveClassroomQuestionDto) => {
    const modules = await listClassroomModules(classroomId);
    if (modules.length === 0) return { moduleId: null, topicId: null };

    const module = modules.find((m) => m.id === data.moduleId);
    if (!module) throw ApiError.badRequest("Choose a module");
    const topic = module.topics.find((t) => t.id === data.topicId);
    if (!topic && module.topics.length > 0) throw ApiError.badRequest("Choose a topic");
    return { moduleId: module.id, topicId: topic?.id ?? null };
};

const createQuestion = async (classroomId: string, data: SaveClassroomQuestionDto, requester: Requester, image?: Express.Multer.File) => {
    await assertCanManageClassroom(requester, classroomId);
    if (!data.questionText && !image) throw ApiError.badRequest("Write the question or add a picture of it");

    const place = await placeInSyllabus(classroomId, data);
    const imageUrl = image ? (await uploadToCloudinary(image.buffer, "classroom-questions")).url : null;
    return db.transaction(async (tx) => {
        // Locks the classroom's row, so two teachers adding at the same moment take turns and get different numbers.
        await tx.select({ id: classrooms.id }).from(classrooms).where(eq(classrooms.id, classroomId)).for("no key update");
        // Deleted questions count too, so their numbers are never used again.
        const [last] = await tx.select({ number: max(classroomQuestions.number) }).from(classroomQuestions).where(eq(classroomQuestions.classroomId, classroomId));
        const [created] = await tx.insert(classroomQuestions)
            .values({ classroomId, createdBy: requester.id, number: (last?.number ?? 0) + 1, ...toColumns(data), ...place, imageUrl })
            .returning();
        return created;
    });
};

const updateQuestion = async (classroomId: string, questionId: string, data: SaveClassroomQuestionDto, requester: Requester, image?: Express.Multer.File) => {
    await assertCanManageClassroom(requester, classroomId);
    const existing = await findQuestion(classroomId, questionId);

    const keepsImage = !!existing.imageUrl && !data.removeImage;
    if (!data.questionText && !image && !keepsImage) throw ApiError.badRequest("Write the question or add a picture of it");

    const place = await placeInSyllabus(classroomId, data);
    const imageUrl = image ? (await uploadToCloudinary(image.buffer, "classroom-questions")).url : keepsImage ? existing.imageUrl : null;
    const [updated] = await db.update(classroomQuestions)
        .set({ ...toColumns(data), ...place, imageUrl, updatedAt: new Date() })
        .where(eq(classroomQuestions.id, questionId))
        .returning();

    if (existing.imageUrl && existing.imageUrl !== imageUrl) await deleteFromCloudinaryByUrl(existing.imageUrl);
    return updated;
};

// Hides the question but keeps its row (with its picture and the students' ticks), so its number is never given again.
const deleteQuestion = async (classroomId: string, questionId: string, requester: Requester) => {
    await assertCanManageClassroom(requester, classroomId);
    await findQuestion(classroomId, questionId);

    await db.transaction(async (tx) => {
        await tx.update(classroomQuestions).set({ deletedAt: new Date() }).where(eq(classroomQuestions.id, questionId));
        // If it was today's Problem of the Day, free the day so another one is picked.
        await tx.delete(classroomPotd).where(and(eq(classroomPotd.questionId, questionId), eq(classroomPotd.day, todayInIndia())));
    });
};

// ── The answer, only when someone taps "Show solution" ───────────────────────
const getSolution = async (classroomId: string, questionId: string, requester: Requester) => {
    await assertCanViewClassroom(requester, classroomId);
    const { correctOption, solution } = await findQuestion(classroomId, questionId);
    return { correctOption, solution };
};

// ── A student's own "solved" tick ────────────────────────────────────────────
const setSolved = async (classroomId: string, questionId: string, solved: boolean, requester: Requester) => {
    await assertCanViewClassroom(requester, classroomId);
    await findQuestion(classroomId, questionId);

    if (solved) {
        await db.insert(classroomQuestionProgress).values({ questionId, studentId: requester.id }).onConflictDoNothing();
    } else {
        await db.delete(classroomQuestionProgress).where(and(
            eq(classroomQuestionProgress.questionId, questionId),
            eq(classroomQuestionProgress.studentId, requester.id),
        ));
    }
    return { solved };
};

export {
    getOverview,
    listQuestions,
    createQuestion,
    updateQuestion,
    deleteQuestion,
    getSolution,
    setSolved,
};
