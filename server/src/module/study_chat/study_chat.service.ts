import { and, count, desc, eq, getTableColumns, inArray, lt } from "drizzle-orm";
import db from "../../common/db/index.js";
import { classrooms, classroomSyllabi, studyChatMessages, studyChats, submissions, type ChatCard, type StudyChat, type StudyChatMessage, type TestDraft } from "../../common/db/schema.js";
import { ApiError } from "../../common/utils/ApiError.js";
import type { Requester } from "../../common/permissions/index.js";
import { toPage, type PageParams } from "../../common/utils/pagination.js";
import type { StreamHooks } from "../../common/agent/stream.js";
import { runWithUsageContext } from "../../common/agent/usage_context.js";
import { assertCredits } from "../billing/usage.service.js";
import { assertCanViewClassroom } from "../classrooms/classroom.service.js";
import { getRunningExam } from "../submissions/submission.service.js";
import { studyChatTurn, summariseTitle, type StudyChatReply } from "./study_chat_agent.js";
import { countInScope, createPracticeTest, getTestOptions, MAX_TEST_QUESTIONS, scopeNames, type PracticeTest, type TestOptions, type TestScope } from "./practice_test.service.js";
import { findPracticeTests, loadChatTests, progressOf } from "./student_tests.service.js";
import type { CreateTestDto, SendMessageDto } from "./dto/study_chat.dto.js";

// How much of the chat the AI sees: the last few messages, and never more text than this (about 6,000 tokens).
const CONTEXT_MESSAGES = 10;
const CONTEXT_CHARS = 20_000;

const PAGE_SIZE = 30;

const TITLE_CHARS = 60;
// The AI names a chat with its first message, and again with the third, when what it is about is clearer than from a "hi".
const MESSAGES_BEFORE_RENAMING = 4;

const ofStudent = (classroomId: string, studentId: string) => and(eq(studyChats.classroomId, classroomId), eq(studyChats.studentId, studentId));

const getOwnChat = async (classroomId: string, chatId: string, studentId: string) => {
    const [chat] = await db.select().from(studyChats).where(and(eq(studyChats.id, chatId), ofStudent(classroomId, studentId)));
    if (!chat) throw ApiError.notFound("This chat was not found. It may have been deleted.");
    return chat;
};

// The title when the AI gave none: the start of the message.
const titleFrom = (message: string) => {
    const text = message.replace(/\s+/g, " ").trim();
    return text.length > TITLE_CHARS ? `${text.slice(0, TITLE_CHARS).trim()}...` : text;
};

const toChatView = ({ id, title }: StudyChat) => ({ id, title });

// The helper could answer the exam's questions, so the whole chat is closed while a teacher's exam is running.
const assertNoExamRunning = async (studentId: string) => {
    const exam = await getRunningExam(studentId);
    if (exam) throw ApiError.forbidden(`The study chat is closed while you are taking "${exam.title}". It opens again when you submit.`);
};

// ── Messages, as the page needs them ─────────────────────────────────────────
// A test's card also says how the test is going, so its button can read "Continue" or "See result".
const toView = async (messages: StudyChatMessage[], studentId: string) => {
    const submissionIds = messages.flatMap((m) => (m.card?.kind === "test" ? [m.card.submissionId] : []));
    const rows = submissionIds.length === 0 ? [] : await db
        .select({ id: submissions.id, status: submissions.status, startedAt: submissions.startedAt, score: submissions.score })
        .from(submissions).where(and(inArray(submissions.id, submissionIds), eq(submissions.userId, studentId)));
    const byId = new Map(rows.map((row) => [row.id, row]));

    return messages.map(({ id, seq, role, content, card, createdAt }) => {
        const message = { id, seq, role, content, createdAt };
        if (!card) return { ...message, card: null };
        const { args: _args, ...shown } = card;
        if (shown.kind === "test_form") return { ...message, card: shown };
        const attempt = byId.get(shown.submissionId);
        return { ...message, card: { ...shown, progress: attempt ? progressOf(attempt) : "done" as const, score: attempt?.score ?? null } };
    });
};

/** One page of the student's chats, the last used first. `lockedBy` names the exam being taken, during which there are none. */
export const listChats = async (classroomId: string, requester: Requester, page: PageParams) => {
    await assertCanViewClassroom(requester, classroomId);
    const running = await getRunningExam(requester.id);
    if (running) return { lockedBy: running.title, ...toPage([], 0, page) };

    const mine = ofStudent(classroomId, requester.id);
    const [rows, [all]] = await Promise.all([
        db.select().from(studyChats).where(mine).orderBy(desc(studyChats.updatedAt), desc(studyChats.id)).limit(page.limit).offset(page.offset),
        db.select({ total: count() }).from(studyChats).where(mine),
    ]);
    return { lockedBy: null, ...toPage(rows.map(toChatView), all!.total, page) };
};

/** Deletes a chat and its messages. Practice tests made in it stay in the student's results. */
export const deleteChat = async (classroomId: string, chatId: string, requester: Requester) => {
    await assertCanViewClassroom(requester, classroomId);
    const chat = await getOwnChat(classroomId, chatId, requester.id);
    await db.delete(studyChats).where(eq(studyChats.id, chat.id));
};

/** The latest messages of a chat, oldest first; with `before`, the ones above that message. */
export const listMessages = async (classroomId: string, chatId: string, requester: Requester, before?: number) => {
    await assertCanViewClassroom(requester, classroomId);
    await assertNoExamRunning(requester.id);
    const chat = await getOwnChat(classroomId, chatId, requester.id);

    const rows = await db.select().from(studyChatMessages)
        .where(and(eq(studyChatMessages.chatId, chat.id), before === undefined ? undefined : lt(studyChatMessages.seq, before)))
        .orderBy(desc(studyChatMessages.seq))
        .limit(PAGE_SIZE + 1);
    return { messages: await toView(rows.slice(0, PAGE_SIZE).reverse(), requester.id), hasMore: rows.length > PAGE_SIZE };
};

/** What a practice test can be made from: the choices of the form. */
export const testOptions = async (classroomId: string, requester: Requester) => {
    await assertCanViewClassroom(requester, classroomId);
    return getTestOptions(classroomId, requester.id);
};

// ── Practice tests ───────────────────────────────────────────────────────────
/** One page of the practice tests this student made for themselves in the classroom, the latest first. */
export const listPracticeTests = async (classroomId: string, requester: Requester, page: PageParams) => {
    await assertCanViewClassroom(requester, classroomId);
    const { tests, total } = await findPracticeTests(classroomId, requester.id, page.limit, page.offset);
    return toPage(tests, total, page);
};

const TYPE_NAMES = { mcq: "multiple choice questions", written: "written questions", both: "questions" };
const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;

const testReadyText = (test: PracticeTest, asked: { mcq: number; written: number }) => {
    const short = [
        test.mcqCount < asked.mcq && plural(test.mcqCount, "multiple choice question"),
        test.writtenCount < asked.written && plural(test.writtenCount, "written question"),
    ].filter(Boolean);
    return `Your practice test is ready. Only you can see it.${short.length > 0 ? ` It is shorter than you asked for, because this is all there is: ${short.join(" and ")}.` : ""}`;
};

const testCard = ({ mcqCount: _mcq, writtenCount: _written, ...test }: PracticeTest, args: string): ChatCard => ({ kind: "test", ...test, args });

// How many of each kind to ask for, once the student has said the type and a number. "Both" with one number is split in half;
// if one kind runs out, the other fills up the rest.
const countsFor = (draft: TestDraft & { totalCount: number | null }, available: { mcq: number; written: number }) => {
    const { type, mcqCount, writtenCount, totalCount } = draft;
    if (type === "mcq") return (mcqCount ?? totalCount) && { mcq: (mcqCount ?? totalCount)!, written: 0 };
    if (type === "written") return (writtenCount ?? totalCount) && { mcq: 0, written: (writtenCount ?? totalCount)! };
    if (type !== "both") return null;
    if (mcqCount && writtenCount) return { mcq: mcqCount, written: Math.min(writtenCount, MAX_TEST_QUESTIONS - mcqCount) };
    if (!totalCount) return null;
    if (mcqCount || writtenCount) return { mcq: mcqCount ?? Math.max(0, totalCount - writtenCount!), written: writtenCount ?? Math.max(0, totalCount - mcqCount!) };
    const mcq = Math.min(totalCount - Math.min(Math.floor(totalCount / 2), available.written), available.mcq);
    return { mcq, written: totalCount - mcq };
};

// The AI asked for a test: make it if everything is known, else show the form for the rest.
const answerTestRequest = async (classroomId: string, studentId: string, options: TestOptions, { draft: { totalCount, ...draft }, args }: NonNullable<StudyChatReply["test"]>): Promise<{ text: string; card?: ChatCard }> => {
    if (options.mcq + options.written === 0) return { text: "There are no questions in this classroom that a practice test can use yet. Your teacher can add some." };

    const form = (text: string, changes: Partial<TestDraft> = {}) => ({ text, card: { kind: "test_form" as const, draft: { ...draft, ...changes }, args } });

    if (draft.type && draft.type !== "both" && options[draft.type] === 0) return form(`There are no ${TYPE_NAMES[draft.type]} in this classroom yet that can be checked, so choose the other kind.`, { type: null, mcqCount: null, writtenCount: null });
    if (draft.scope) {
        const available = countInScope(draft.scope, options);
        const usable = draft.type === "mcq" ? available.mcq : draft.type === "written" ? available.written : available.mcq + available.written;
        if (usable === 0) {
            const names = scopeNames(draft.scope, options.modules).join(", ");
            return form(`There are no ${TYPE_NAMES[draft.type ?? "both"]} in ${names || "this classroom"} yet. Choose something else.`, { scope: null, moduleIds: [] });
        }
        const counts = countsFor({ ...draft, totalCount }, available);
        if (counts) {
            const test = await db.transaction((tx) => createPracticeTest(tx, classroomId, studentId, draft.scope!, counts));
            if (test) return { text: testReadyText(test, counts), card: testCard(test, args) };
        }
    }
    // One number for a test of a single kind belongs to that kind, so the form doesn't ask again.
    return form("Let's make your practice test.", {
        mcqCount: draft.mcqCount ?? (draft.type === "mcq" ? totalCount : null),
        writtenCount: draft.writtenCount ?? (draft.type === "written" ? totalCount : null),
    });
};

/** The student filled in the form: makes the test and turns the form's message into the test's. */
export const createTestFromForm = async (classroomId: string, requester: Requester, data: CreateTestDto) => {
    await assertCanViewClassroom(requester, classroomId);
    await assertNoExamRunning(requester.id);

    const message = await db.transaction(async (tx) => {
        // Locked, so a double tap makes one test: the second one finds it already made.
        const [form] = await tx.select(getTableColumns(studyChatMessages)).from(studyChatMessages)
            .innerJoin(studyChats, eq(studyChats.id, studyChatMessages.chatId))
            .where(and(eq(studyChatMessages.id, data.messageId), ofStudent(classroomId, requester.id))).for("update", { of: studyChatMessages });
        if (!form?.card) throw ApiError.notFound("This form is no longer available. Ask for a test again.");
        if (form.card.kind === "test") return form;

        const scope: TestScope = { moduleIds: data.moduleIds, topicIds: data.topicIds };
        const asked = { mcq: data.mcqCount, written: data.writtenCount };
        const test = await createPracticeTest(tx, classroomId, requester.id, scope, asked);
        if (!test) throw ApiError.badRequest("There are no questions like that any more. Choose something else.");
        const [updated] = await tx.update(studyChatMessages)
            .set({ content: testReadyText(test, asked), card: testCard(test, form.card.args) })
            .where(eq(studyChatMessages.id, form.id)).returning();
        // A chat that began with asking for this test is named after it: "Practice: Closures" says more than "Make a test".
        const [above] = await tx.select({ messages: count() }).from(studyChatMessages).where(and(eq(studyChatMessages.chatId, form.chatId), lt(studyChatMessages.seq, form.seq)));
        if (above!.messages === 1) await tx.update(studyChats).set({ title: test.title }).where(eq(studyChats.id, form.chatId));
        return updated!;
    });
    return (await toView([message], requester.id))[0];
};

// ── A message to the helper ──────────────────────────────────────────────────
// Students whose reply is still being written, so a second message can't mix into the first.
const replying = new Set<string>();

const recentMessages = async (chatId: string) => {
    const rows = await db.select().from(studyChatMessages).where(eq(studyChatMessages.chatId, chatId)).orderBy(desc(studyChatMessages.seq)).limit(CONTEXT_MESSAGES);
    let chars = 0;
    const kept = rows.filter((row) => (chars += row.content.length) <= CONTEXT_CHARS);
    return kept.reverse();
};

/**
 * Checks everything that can refuse the message, then returns the function that writes the reply. In two steps because once the
 * reply is being streamed, a refusal can't be sent as a normal error any more. The question and its reply are saved together at
 * the end, so a failed reply leaves nothing behind (no empty new chat either) and the student can simply send it again.
 */
export const startReply = async (classroomId: string, requester: Requester, { message: text, chatId }: SendMessageDto) => {
    await assertCanViewClassroom(requester, classroomId);
    await assertNoExamRunning(requester.id);
    const chat = chatId === undefined ? null : await getOwnChat(classroomId, chatId, requester.id);
    const [classroom] = await db.select({ name: classrooms.name, organisationId: classrooms.organisationId, courseName: classroomSyllabi.title })
        .from(classrooms).leftJoin(classroomSyllabi, eq(classroomSyllabi.classroomId, classrooms.id)).where(eq(classrooms.id, classroomId));
    if (!classroom) throw ApiError.notFound("Classroom not found");
    await assertCredits(classroom.organisationId);

    if (replying.has(requester.id)) throw ApiError.conflict("Your last message is still being answered. Wait a moment.");
    replying.add(requester.id);

    return async (hooks: StreamHooks) => {
        try {
            const [history, options, tests] = await Promise.all([
                chat ? recentMessages(chat.id) : [],
                getTestOptions(classroomId, requester.id),
                loadChatTests(classroomId, requester),
            ]);
            // The title is written alongside the reply, so the student doesn't wait for it.
            const [reply, summary] = await runWithUsageContext({ userId: requester.id, organisationId: classroom.organisationId }, () => Promise.all([
                studyChatTurn(
                    { classroomName: classroom.name, courseName: classroom.courseName ?? "", modules: options.modules, mcqCount: options.mcq, writtenCount: options.written, tests },
                    history, text, hooks,
                ),
                !chat || history.length === MESSAGES_BEFORE_RENAMING ? summariseTitle(history, text) : null,
            ]));
            const test = reply.test && await answerTestRequest(classroomId, requester.id, options, reply.test);
            const content = [reply.text, test?.text].filter(Boolean).join("\n\n");

            const saved = await db.transaction(async (tx) => {
                const [savedChat] = chat
                    ? await tx.update(studyChats).set({ updatedAt: new Date(), ...(summary && { title: summary }) }).where(eq(studyChats.id, chat.id)).returning()
                    : await tx.insert(studyChats).values({ classroomId, studentId: requester.id, title: test?.card?.kind === "test" ? test.card.title : summary ?? titleFrom(text) }).returning();
                if (!savedChat) throw ApiError.notFound("This chat was deleted.");
                const messages = await tx.insert(studyChatMessages).values([
                    { chatId: savedChat.id, role: "user", content: text },
                    { chatId: savedChat.id, role: "assistant", content, card: test?.card ?? null },
                ]).returning();
                return { chat: savedChat, messages: messages.sort((a, b) => a.seq - b.seq) };
            });
            return { chat: toChatView(saved.chat), messages: await toView(saved.messages, requester.id) };
        } finally {
            replying.delete(requester.id);
        }
    };
};
