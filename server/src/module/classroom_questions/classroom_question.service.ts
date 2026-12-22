import { and, eq, desc, sql, count, isNull, isNotNull } from "drizzle-orm";
import db from "../../common/db/index.js";
import { classroomQuestions, classroomPotd, classroomQuestionProgress } from "../../common/db/schema.js";
import { ApiError } from "../../common/utils/ApiError.js";
import { toPage, type PageParams } from "../../common/utils/pagination.js";
import type { Requester } from "../../common/permissions/index.js";
import { uploadToCloudinary, deleteFromCloudinaryByUrl } from "../../common/config/cloudinary.js";
import { assertCanManageClassroom, assertCanViewClassroom } from "../classrooms/classroom.service.js";
import type { SaveClassroomQuestionDto } from "./dto/classroom_question.dto.js";

export type SolvedFilter = "all" | "solved" | "unsolved";

// Today's date in India as YYYY-MM-DD: the Problem of the Day changes at Indian midnight.
const todayInIndia = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

// What a list shows for a question: everything except the answer (correct option and written solution), and whether this
// user ticked it solved. The video link is shown openly, as its own button.
const listColumns = {
    id: classroomQuestions.id,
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

const findQuestion = async (classroomId: string, questionId: string) => {
    const [question] = await db.select().from(classroomQuestions)
        .where(and(eq(classroomQuestions.id, questionId), eq(classroomQuestions.classroomId, classroomId)));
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
        .where(eq(classroomQuestions.classroomId, classroomId))
        .groupBy(classroomQuestions.id)
        .orderBy(count(classroomPotd.id), sql`random()`)
        .limit(1);
    if (!pick) return null;

    // Two people opening the page at the same moment both try to save a pick: one row per classroom per day keeps the first.
    await db.insert(classroomPotd).values({ classroomId, questionId: pick.id, day }).onConflictDoNothing();
    return findToday();
};

// ── List (one page, newest first) with today's POTD and the solved counts ───
const listQuestions = async (classroomId: string, requester: Requester, paging: PageParams, filter: SolvedFilter) => {
    await assertCanViewClassroom(requester, classroomId);

    const inClassroom = eq(classroomQuestions.classroomId, classroomId);
    const where = filter === "solved" ? and(inClassroom, isNotNull(classroomQuestionProgress.id))
        : filter === "unsolved" ? and(inClassroom, isNull(classroomQuestionProgress.id))
        : inClassroom;

    const [rows, [totals], potdId] = await Promise.all([
        db.select(listColumns).from(classroomQuestions)
            .leftJoin(classroomQuestionProgress, solvedBy(requester.id))
            .where(where)
            .orderBy(desc(classroomQuestions.createdAt), desc(classroomQuestions.id))
            .limit(paging.limit)
            .offset(paging.offset),
        db.select({ all: count(), solved: count(classroomQuestionProgress.id) }).from(classroomQuestions)
            .leftJoin(classroomQuestionProgress, solvedBy(requester.id))
            .where(inClassroom),
        getTodaysPotdId(classroomId),
    ]);

    let potd = potdId ? rows.find((r) => r.id === potdId) ?? null : null;
    if (potdId && !potd) {
        [potd = null] = await db.select(listColumns).from(classroomQuestions)
            .leftJoin(classroomQuestionProgress, solvedBy(requester.id))
            .where(eq(classroomQuestions.id, potdId));
    }

    const counts = { all: totals?.all ?? 0, solved: totals?.solved ?? 0, unsolved: (totals?.all ?? 0) - (totals?.solved ?? 0) };
    return { ...toPage(rows, counts[filter], paging), potd, counts };
};

// ── Add / edit / delete (a teacher or manager who runs the classroom) ────────
const createQuestion = async (classroomId: string, data: SaveClassroomQuestionDto, requester: Requester, image?: Express.Multer.File) => {
    await assertCanManageClassroom(requester, classroomId);
    if (!data.questionText && !image) throw ApiError.badRequest("Write the question or add a picture of it");

    const imageUrl = image ? (await uploadToCloudinary(image.buffer, "classroom-questions")).url : null;
    const [created] = await db.insert(classroomQuestions)
        .values({ classroomId, createdBy: requester.id, ...toColumns(data), imageUrl })
        .returning();
    return created;
};

const updateQuestion = async (classroomId: string, questionId: string, data: SaveClassroomQuestionDto, requester: Requester, image?: Express.Multer.File) => {
    await assertCanManageClassroom(requester, classroomId);
    const existing = await findQuestion(classroomId, questionId);

    const keepsImage = !!existing.imageUrl && !data.removeImage;
    if (!data.questionText && !image && !keepsImage) throw ApiError.badRequest("Write the question or add a picture of it");

    const imageUrl = image ? (await uploadToCloudinary(image.buffer, "classroom-questions")).url : keepsImage ? existing.imageUrl : null;
    const [updated] = await db.update(classroomQuestions)
        .set({ ...toColumns(data), imageUrl, updatedAt: new Date() })
        .where(eq(classroomQuestions.id, questionId))
        .returning();

    if (existing.imageUrl && existing.imageUrl !== imageUrl) await deleteFromCloudinaryByUrl(existing.imageUrl);
    return updated;
};

const deleteQuestion = async (classroomId: string, questionId: string, requester: Requester) => {
    await assertCanManageClassroom(requester, classroomId);
    const existing = await findQuestion(classroomId, questionId);

    await db.delete(classroomQuestions).where(eq(classroomQuestions.id, questionId));
    if (existing.imageUrl) await deleteFromCloudinaryByUrl(existing.imageUrl);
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
    listQuestions,
    createQuestion,
    updateQuestion,
    deleteQuestion,
    getSolution,
    setSolved,
};
