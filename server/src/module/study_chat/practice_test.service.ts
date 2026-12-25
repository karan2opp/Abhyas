import { and, eq, inArray, isNull, sql } from "drizzle-orm";
import { createId } from "@paralleldrive/cuid2";
import db from "../../common/db/index.js";
import { classroomQuestionProgress, classroomQuestions, exams, options, questions, sections, submissions } from "../../common/db/schema.js";
import { listClassroomModules } from "../classroom_syllabus/classroom_syllabus.service.js";

type Tx = Parameters<Parameters<typeof db.transaction>[0]>[0];

export const MAX_TEST_QUESTIONS = 50;

// Practice questions carry no marks of their own, so every test uses these.
const MARKS = { mcq: 1, written: 5 };

// Stands for the questions that aren't in any module.
export const NO_MODULE = "none";

// Which questions a test may use: those of the listed topics, and every question of a listed module that has none of its
// topics listed. Both lists empty means the whole classroom.
export interface TestScope {
    moduleIds: string[];
    topicIds: string[];
}

export interface Available {
    mcq: number;
    written: number;
}

export interface TestModule extends Available {
    id: string;
    name: string;
    topics: (Available & { id: string; name: string })[];
}

export type TestOptions = Available & { modules: TestModule[] };

// The classroom's questions that a test can use, with whether this student has ticked them solved. Left out: an MCQ without a
// correct option and a written question without a saved solution, because their answers couldn't be checked.
const loadUsableQuestions = async (classroomId: string, studentId: string) => {
    const rows = await db.select({
        id: classroomQuestions.id,
        moduleId: classroomQuestions.moduleId,
        topicId: classroomQuestions.topicId,
        type: classroomQuestions.type,
        solved: sql<boolean>`${classroomQuestionProgress.id} is not null`,
    })
        .from(classroomQuestions)
        .leftJoin(classroomQuestionProgress, and(eq(classroomQuestionProgress.questionId, classroomQuestions.id), eq(classroomQuestionProgress.studentId, studentId)))
        .where(and(
            eq(classroomQuestions.classroomId, classroomId),
            isNull(classroomQuestions.deletedAt),
            sql`case when ${classroomQuestions.type} = 'mcq' then ${classroomQuestions.correctOption} is not null else trim(${classroomQuestions.solution}) <> '' end`,
        ));
    return rows.map((row) => ({ ...row, moduleId: row.moduleId ?? NO_MODULE }));
};

type UsableQuestion = Awaited<ReturnType<typeof loadUsableQuestions>>[number];

const countByType = (list: UsableQuestion[]): Available => ({
    mcq: list.filter((q) => q.type === "mcq").length,
    written: list.filter((q) => q.type === "descriptive").length,
});

const loadOptions = async (classroomId: string, studentId: string): Promise<{ options: TestOptions; usable: UsableQuestion[] }> => {
    const [modules, usable] = await Promise.all([listClassroomModules(classroomId), loadUsableQuestions(classroomId, studentId)]);
    const withCounts: TestModule[] = modules.map((module) => ({
        ...module,
        ...countByType(usable.filter((q) => q.moduleId === module.id)),
        topics: module.topics.map((topic) => ({ ...topic, ...countByType(usable.filter((q) => q.topicId === topic.id)) })),
    }));
    const loose = usable.filter((q) => q.moduleId === NO_MODULE);
    if (modules.length > 0 && loose.length > 0) withCounts.push({ id: NO_MODULE, name: "Other questions", ...countByType(loose), topics: [] });
    return { options: { ...countByType(usable), modules: withCounts }, usable };
};

/** The modules and topics a test can be made from, with how many questions each has. No permission check: the callers do it. */
export const getTestOptions = async (classroomId: string, studentId: string): Promise<TestOptions> => (await loadOptions(classroomId, studentId)).options;

const isInScope = (scope: TestScope, modules: TestModule[]) => {
    if (scope.moduleIds.length === 0 && scope.topicIds.length === 0) return () => true;
    const topicIds = new Set(scope.topicIds);
    const wholeModules = new Set(modules
        .filter((module) => scope.moduleIds.includes(module.id) && !module.topics.some((topic) => topicIds.has(topic.id)))
        .map((module) => module.id));
    return (question: UsableQuestion) => wholeModules.has(question.moduleId) || (!!question.topicId && topicIds.has(question.topicId));
};

/** The names of what a scope covers, e.g. ["Loops", "Heat"]. Empty for the whole classroom. */
export const scopeNames = (scope: TestScope, modules: TestModule[]): string[] => {
    const topicIds = new Set(scope.topicIds);
    return modules.flatMap((module) => {
        const topics = module.topics.filter((topic) => topicIds.has(topic.id));
        if (topics.length > 0) return topics.map((topic) => topic.name);
        return scope.moduleIds.includes(module.id) ? [module.name] : [];
    });
};

const shuffled = <T>(list: T[]): T[] => {
    const copy = [...list];
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [copy[i], copy[j]] = [copy[j]!, copy[i]!];
    }
    return copy;
};

// Random questions, the ones the student hasn't solved yet first.
const pick = (from: UsableQuestion[], wanted: number) =>
    [...shuffled(from.filter((q) => !q.solved)), ...shuffled(from.filter((q) => q.solved))].slice(0, wanted);

const testTitle = (names: string[]) => {
    const title = names.length === 0 ? "mixed questions" : names.length <= 2 ? names.join(", ") : `${names.slice(0, 2).join(", ")} and ${names.length - 2} more`;
    return `Practice: ${title}`;
};

export interface PracticeTest {
    submissionId: string;
    title: string;
    questionCount: number;
    totalMarks: number;
    mcqCount: number;
    writtenCount: number;
}

/**
 * Makes a practice test for one student from the classroom's own questions, with no time limit, and opens their attempt. It is an
 * ordinary exam marked with `practiceStudentId`, so the test screen, checking and result page are the same as for a teacher's
 * exam. MCQs and written questions go in separate sections. If there are fewer questions than asked for
 * it uses all of them; null when there are none.
 */
export const createPracticeTest = async (tx: Tx, classroomId: string, studentId: string, scope: TestScope, counts: { mcq: number; written: number }): Promise<PracticeTest | null> => {
    const { options: { modules }, usable } = await loadOptions(classroomId, studentId);
    const inScope = usable.filter(isInScope(scope, modules));
    const mcqs = pick(inScope.filter((q) => q.type === "mcq"), counts.mcq);
    const written = pick(inScope.filter((q) => q.type === "descriptive"), counts.written);
    const picked = [...mcqs, ...written];
    if (picked.length === 0) return null;

    const rows = await tx.select().from(classroomQuestions).where(inArray(classroomQuestions.id, picked.map((q) => q.id)));
    const rowById = new Map(rows.map((row) => [row.id, row]));

    const totalMarks = mcqs.length * MARKS.mcq + written.length * MARKS.written;
    const title = testTitle(scopeNames(scope, modules));
    const id = createId();
    const [exam] = await tx.insert(exams).values({
        id,
        title,
        type: "ON_DEMAND",
        duration: 0, // no time limit
        createdBy: studentId,
        classroomId,
        practiceStudentId: studentId,
        // Every exam needs a join code. Nobody is given this one, and joining by it is refused.
        joinCode: `practice-${id}`,
        totalMarks,
        status: "PUBLISHED",
    }).returning({ id: exams.id });

    for (const [title, list, marks] of [["Multiple choice", mcqs, MARKS.mcq], ["Written answers", written, MARKS.written]] as const) {
        if (list.length === 0) continue;
        const [section] = await tx.insert(sections).values({ title, examId: exam!.id }).returning({ id: sections.id });
        const copies = list.map((q, position) => ({ id: createId(), position, source: rowById.get(q.id)! }));
        await tx.insert(questions).values(copies.map(({ id, position, source }) => ({
            id,
            sectionId: section!.id,
            type: source.type,
            description: source.questionText,
            position,
            images: source.imageUrl ? [{ url: source.imageUrl, publicId: "" }] : null,
            marks,
            // Shown with the result, and what a written answer is checked against.
            modelAnswer: source.solution || null,
        })));
        const optionRows = copies.flatMap(({ id, source }) => source.options.map((value, i) => ({ questionId: id, value, isCorrect: i === source.correctOption })));
        if (optionRows.length > 0) await tx.insert(options).values(optionRows);
    }

    const [submission] = await tx.insert(submissions).values({ examId: exam!.id, userId: studentId, status: "inprogress" }).returning({ id: submissions.id });
    return { submissionId: submission!.id, title, questionCount: picked.length, totalMarks, mcqCount: mcqs.length, writtenCount: written.length };
};

/** How many questions a scope has, worked out from the counts in the test options. */
export const countInScope = (scope: TestScope, options: TestOptions): Available => {
    if (scope.moduleIds.length === 0 && scope.topicIds.length === 0) return { mcq: options.mcq, written: options.written };
    const parts = options.modules.flatMap((module): Available[] => {
        const topics = module.topics.filter((topic) => scope.topicIds.includes(topic.id));
        if (topics.length > 0) return topics;
        return scope.moduleIds.includes(module.id) ? [module] : [];
    });
    return { mcq: parts.reduce((sum, p) => sum + p.mcq, 0), written: parts.reduce((sum, p) => sum + p.written, 0) };
};
