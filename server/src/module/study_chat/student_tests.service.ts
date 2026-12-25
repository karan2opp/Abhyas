import { and, count, desc, eq, isNotNull, isNull, sql, type SQL } from "drizzle-orm";
import db from "../../common/db/index.js";
import { exams, submissions } from "../../common/db/schema.js";
import type { Requester } from "../../common/permissions/index.js";
import type { QuestionContentBlock, TableCell } from "../questions/question.schema.js";
import { getExamForSubmission, getSubmissionById } from "../submissions/submission.service.js";

// A student's own tests in a classroom, for the "Practice tests" page and for the study chat.
//
// What the chat's AI may learn about tests is decided here and nowhere else. It only ever gets the tests of the student who is
// logged in, in this classroom, and only what that student's own result page shows. Other students' work, ranks, averages,
// marking guides and a teacher's model answers are never sent to it.

const testColumns = {
    id: submissions.id,
    title: exams.title,
    status: submissions.status,
    score: submissions.score,
    totalMarks: exams.totalMarks,
    startedAt: submissions.startedAt,
    submittedAt: submissions.submittedAt,
    createdAt: submissions.createdAt,
    isPractice: sql<boolean>`${exams.practiceStudentId} is not null`,
};

/** How far a test is, for the button that opens it. */
export const progressOf = ({ status, startedAt }: { status: string; startedAt: Date | null }) =>
    status === "evaluating" ? "checking" as const : status !== "inprogress" ? "done" as const : startedAt ? "started" as const : "new" as const;

const ownTests = (classroomId: string, studentId: string, extra?: SQL) =>
    and(eq(submissions.userId, studentId), eq(exams.classroomId, classroomId), isNull(submissions.deletedAt), extra);

const findTests = async (where: SQL | undefined, limit: number, offset = 0) => {
    const rows = await db.select(testColumns).from(submissions).innerJoin(exams, eq(exams.id, submissions.examId))
        .where(where)
        .orderBy(desc(sql`coalesce(${submissions.submittedAt}, ${submissions.createdAt})`), desc(submissions.id))
        .limit(limit).offset(offset);
    return rows.map((row) => ({ ...row, progress: progressOf(row) }));
};

type StudentTest = Awaited<ReturnType<typeof findTests>>[number];

/** One page of the practice tests this student made, the latest first. No permission check: the caller does it. */
export const findPracticeTests = async (classroomId: string, studentId: string, limit: number, offset: number) => {
    const where = ownTests(classroomId, studentId, isNotNull(exams.practiceStudentId));
    const [rows, [all]] = await Promise.all([
        findTests(where, limit, offset),
        db.select({ total: count() }).from(submissions).innerJoin(exams, eq(exams.id, submissions.examId)).where(where),
    ]);
    const tests = rows.map(({ id, title, score, totalMarks, submittedAt, createdAt, progress }) => ({ id, title, score, totalMarks, submittedAt, createdAt, progress }));
    return { tests, total: all!.total };
};

// ── For the study chat ───────────────────────────────────────────────────────
// How many tests the AI is told about.
const LISTED_TESTS = 20;
// The most text of one test it reads at a time (about 6,000 tokens), and of a single part such as one answer.
const TEST_CHARS = 20_000;
const PART_CHARS = 1500;

export interface ChatTests {
    // The student's tests, one per line, for the system prompt. Empty if there are none.
    text: string;
    /** What the AI gets when it opens a test by its code. `questionNumbers` empty = the whole test. */
    open: (code: string, questionNumbers: number[]) => Promise<string>;
}

const day = (date: Date) => date.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });
const oneLine = (text: string) => text.replace(/\s+/g, " ").trim();
const clip = (text: string) => (text.length > PART_CHARS ? `${text.slice(0, PART_CHARS)}... (cut)` : text);

const describe = (test: StudentTest) => {
    const minutes = test.startedAt && test.submittedAt ? Math.max(1, Math.round((test.submittedAt.getTime() - test.startedAt.getTime()) / 60_000)) : null;
    return [
        `"${oneLine(test.title)}"`,
        test.isPractice ? "practice test" : "exam by a teacher",
        test.progress === "done" ? `submitted ${day(test.submittedAt ?? test.createdAt)}, ${test.score ?? 0}/${test.totalMarks} marks${minutes ? `, took ${minutes} min` : ""}`
            : test.progress === "checking" ? "submitted, still being checked: it can't be opened yet"
            : "not submitted yet: it can't be opened",
    ].join(", ");
};

const cellText = (cell: TableCell) => (typeof cell === "string" ? cell : cell.text);
const blockText = (block: QuestionContentBlock): string => {
    if (block.type === "code") return `\`\`\`${block.language}\n${block.code}\n\`\`\``;
    if (block.type === "table") return [block.headers, ...block.rows].map((row) => row.map(cellText).join(" | ")).join("\n");
    if (block.type === "list") return block.text ?? (block.items ?? []).map((item) => `- ${item}`).join("\n");
    return "(a picture you can't see)";
};

// Every field sent to the AI is named here one by one, so a column added to questions or answers later is not sent by itself.
const readTest = async (test: StudentTest, requester: Requester, questionNumbers: number[]) => {
    // Both check again that the submission belongs to this student.
    const [exam, submission] = await Promise.all([getExamForSubmission(test.id, requester), getSubmissionById(test.id, requester)]);
    const answerOf = new Map(submission.answers.map((answer) => [answer.questionId, answer]));

    let number = 0;
    const all = exam.sections.flatMap((section) => section.questions.map((question, i) => {
        const answer = answerOf.get(question.id);
        const answered = question.type === "mcq" ? !!answer?.options?.length : !!answer?.textAnswer?.trim();
        const marks = answer?.marksAwarded ?? null;
        const result = !answered ? "not answered" : marks === null ? "not marked yet" : marks >= question.marks ? "right" : marks > 0 ? "partly right" : "wrong";
        const textOf = (ids: string[]) => question.options.filter((option) => ids.includes(option.id)).map((option) => clip(option.value));
        const hasPicture = !!question.images?.length;
        return {
            line: { number: ++number, section: section.title, number_in_section: i + 1, result, marks: `${marks ?? (answered ? "-" : 0)}/${question.marks}` },
            detail: {
                number,
                question: clip([question.description, ...question.contentBlocks.map(blockText), hasPicture && "(has a picture you can't see)"].filter(Boolean).join("\n\n")),
                ...(question.type === "mcq"
                    ? {
                        options: question.options.map((option) => clip(option.value)),
                        student_chose: textOf(answer?.options ?? []),
                        correct: question.options.flatMap((option) => ("isCorrect" in option && option.isCorrect ? [clip(option.value)] : [])),
                    }
                    : { student_wrote: clip(answer?.textAnswer?.trim() ?? "") }),
                ...(answer?.feedback && { feedback: clip(answer.feedback) }),
                // The result page shows solutions only for the student's own practice tests, so the AI gets no others.
                ...(test.isPractice && "modelAnswer" in question && question.modelAnswer && { solution: clip(question.modelAnswer) }),
            },
        };
    }));

    const wanted = questionNumbers.length > 0 ? all.filter((q) => questionNumbers.includes(q.line.number)) : all;
    let chars = 0;
    const shown = wanted.filter((q) => (chars += JSON.stringify(q.detail).length) <= TEST_CHARS);
    const left = wanted.filter((q) => !shown.includes(q)).map((q) => q.line.number);
    return JSON.stringify({
        test: describe(test),
        results: all.map((q) => q.line),
        questions: shown.map((q) => q.detail),
        ...(left.length > 0 && { not_shown: `Too long to show at once. Open the test again with these question numbers to read them: ${left.join(", ")}` }),
    });
};

/**
 * The tests the AI may talk about with this student. It gets a short code for each finished one (E1 is the latest) and opens them
 * by that code. Codes are looked up only in the list made here for this student, so whatever the AI or a message in the chat asks
 * for, nothing outside the list can be reached. Tests that aren't finished get no code: their answers must stay hidden.
 */
export const loadChatTests = async (classroomId: string, requester: Requester): Promise<ChatTests> => {
    const tests = await findTests(ownTests(classroomId, requester.id), LISTED_TESTS);
    const byCode = new Map(tests.filter((test) => test.progress === "done").map((test, i) => [`E${i + 1}`, test]));
    const lines = [
        ...[...byCode].map(([code, test]) => `${code} ${describe(test)}`),
        ...tests.filter((test) => test.progress !== "done").map((test) => `- ${describe(test)}`),
    ];
    return {
        text: lines.join("\n"),
        open: async (code, questionNumbers) => {
            const test = byCode.get(code.trim().toUpperCase());
            return test ? readTest(test, requester, questionNumbers) : "There is no such test. Use only the codes in the list of the student's tests.";
        },
    };
};
