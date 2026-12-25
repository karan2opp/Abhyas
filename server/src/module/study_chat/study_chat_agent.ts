import { z } from "zod";
import { zodFunction } from "openai/helpers/zod";
import { env } from "../../env.js";
import { getClientForModel, toolCallParams } from "../../common/agent/openai.client.js";
import { streamChatCompletion, type StreamHooks } from "../../common/agent/stream.js";
import { getStudyChatSystemPrompt, STUDY_CHAT_TITLE_PROMPT, type StudyChatPromptInput } from "../../prompts/study_chat.prompt.js";
import { MAX_TEST_QUESTIONS, NO_MODULE, type TestModule } from "./practice_test.service.js";
import type { ChatTests } from "./student_tests.service.js";
import type { StudyChatMessage, TestDraft } from "./study_chat.schema.js";

const TOOL_NAME = "practice_test";
const VIEW_TOOL_NAME = "view_test";
const MAX_REPLY_TOKENS = 2000;
// How many times the AI may open tests before it has to answer.
const MAX_VIEW_ROUNDS = 3;

const PracticeTestArgsSchema = z.object({
    modules: z.array(z.string()).describe('Codes of the modules the student named, e.g. ["M1", "M3"]. Empty if they named none.'),
    topics: z.array(z.string()).describe('Codes of the topics the student named, e.g. ["T4"]. Empty if they named none.'),
    all_topics: z.boolean().describe('True only if the student used words like "all topics", "everything" or "whole syllabus". Naming a module alone ("test from Motion", "10 MCQ from Heat") is false: the app then asks which of its topics.'),
    type: z.enum(["mcq", "written", "both"]).nullable().describe("The kind of questions the student asked for (written = descriptive, subjective, long or short answers). null if they didn't say."),
    total_count: z.number().int().nullable().describe("How many questions in all, if the student said."),
    mcq_count: z.number().int().nullable().describe("How many MCQs, only if the student gave a separate number for them."),
    written_count: z.number().int().nullable().describe("How many written questions, only if the student gave a separate number for them."),
});

const ViewTestArgsSchema = z.object({
    test: z.string().describe('Code of the test from the list of the student\'s tests, e.g. "E1".'),
    questions: z.array(z.number().int()).describe("Numbers of the questions to read. Empty for the whole test."),
});

const TOOLS = [zodFunction({
    name: TOOL_NAME,
    parameters: PracticeTestArgsSchema,
    description: "Makes a practice test for the student, or shows a form asking for whatever is missing. Send only what the student actually said.",
}), zodFunction({
    name: VIEW_TOOL_NAME,
    parameters: ViewTestArgsSchema,
    description: "Opens one of this student's own finished tests: its questions, the student's answers, the correct answers, marks and feedback. The student doesn't see that it was opened.",
})];

// The codes the AI uses for modules and topics. Short ones, so it can't mistype a long id.
const codesOf = (modules: TestModule[]) => {
    const byCode = new Map<string, { kind: "module" | "topic"; id: string }>();
    let topicNumber = 0;
    const lines = modules.map((module, i) => {
        const code = module.id === NO_MODULE ? "M0" : `M${i + 1}`;
        byCode.set(code, { kind: "module", id: module.id });
        const topics = module.topics.map((topic) => {
            const topicCode = `T${++topicNumber}`;
            byCode.set(topicCode, { kind: "topic", id: topic.id });
            return `  ${topicCode} ${topic.name} (${topic.mcq}/${topic.written})`;
        });
        return [`${code} ${module.name}${module.id === NO_MODULE ? " (not placed in a module yet)" : ""} (${module.mcq}/${module.written})`, ...topics].join("\n");
    });
    return { byCode, text: lines.join("\n") };
};

const positive = (value: number | null) => (value !== null && value > 0 ? Math.min(value, MAX_TEST_QUESTIONS) : null);

// What the AI sent, as a draft of the test. Codes that don't exist are ignored, and anything unreadable counts as not said, so
// the worst a bad call can do is show the student a longer form.
const toDraft = (args: string, modules: TestModule[], byCode: ReturnType<typeof codesOf>["byCode"]): TestDraft & { totalCount: number | null } => {
    let sent: z.infer<typeof PracticeTestArgsSchema> = { modules: [], topics: [], all_topics: false, type: null, total_count: null, mcq_count: null, written_count: null };
    try {
        sent = PracticeTestArgsSchema.parse(JSON.parse(args));
    } catch (err) {
        console.warn("[study-chat] unreadable practice_test call:", err instanceof Error ? err.message.slice(0, 200) : err);
    }
    const idsOf = (kind: "module" | "topic") => [...new Set([...sent.modules, ...sent.topics].flatMap((code) => {
        const found = byCode.get(code.trim().toUpperCase());
        return found?.kind === kind ? [found.id] : [];
    }))];
    const moduleIds = idsOf("module");
    const topicIds = idsOf("topic");
    const hasTopics = (id: string) => modules.some((module) => module.id === id && module.topics.length > 0);
    const scopeIsKnown = modules.length === 0 || topicIds.length > 0 || sent.all_topics || (moduleIds.length > 0 && !moduleIds.some(hasTopics));

    const mcqCount = positive(sent.mcq_count);
    const writtenCount = positive(sent.written_count);
    const type = sent.type ?? (mcqCount && writtenCount ? "both" : mcqCount ? "mcq" : writtenCount ? "written" : null);
    return { scope: scopeIsKnown ? { moduleIds, topicIds } : null, moduleIds, type, mcqCount, writtenCount, totalCount: positive(sent.total_count) };
};

// Earlier messages as the AI should see them. A reply with a card was a tool call, and is shown as one: written as plain text it
// would teach the AI to say "your test is ready" without making it.
const toHistory = (messages: StudyChatMessage[]) => messages.flatMap((message): object[] => {
    if (!message.card) return [{ role: message.role, content: message.content }];
    const note = message.card.kind === "test_form" ? " (The form is on the student's screen, asking for whatever is missing.)" : ` (Test: ${message.card.title})`;
    return [
        { role: "assistant", content: null, tool_calls: [{ id: message.id, type: "function", function: { name: TOOL_NAME, arguments: message.card.args } }] },
        { role: "tool", tool_call_id: message.id, content: message.content + note },
    ];
});

const TITLE_MESSAGE_CHARS = 500;

/** A few words that sum up a chat, for its title. null if the AI didn't give a usable one; a title is never worth failing over. */
export async function summariseTitle(history: StudyChatMessage[], message: string): Promise<string | null> {
    try {
        const client = await getClientForModel(env.STUDY_CHAT_MODEL, "study_chat_title");
        const lines = [...history, { role: "user", content: message }].map(({ role, content }) => `${role === "user" ? "Student" : "Helper"}: ${content.slice(0, TITLE_MESSAGE_CHARS)}`);
        const reply = await client.chat.completions.create({
            model: env.STUDY_CHAT_MODEL,
            messages: [{ role: "system", content: STUDY_CHAT_TITLE_PROMPT }, { role: "user", content: lines.join("\n\n") }],
            max_completion_tokens: 40,
            ...toolCallParams(env.STUDY_CHAT_MODEL),
        }, { timeout: 8000, maxRetries: 0 });
        const title = String(reply.choices?.[0]?.message?.content ?? "").replace(/[*_`#"\u201c\u201d]/g, "").replace(/\s+/g, " ").trim().replace(/\.$/, "");
        return title && title.length <= 60 ? title : null;
    } catch (err) {
        console.warn("[study-chat] no title:", err instanceof Error ? err.message.slice(0, 200) : err);
        return null;
    }
}

// The test the AI asked to open, as text for it. It gets a plain message for a call that can't be read or a code it doesn't have.
const openTest = async (tests: ChatTests, args: string): Promise<string> => {
    try {
        const { test, questions } = ViewTestArgsSchema.parse(JSON.parse(args));
        return await tests.open(test, questions);
    } catch (err) {
        console.warn("[study-chat] could not open a test:", err instanceof Error ? err.message.slice(0, 200) : err);
        return "This test could not be opened just now.";
    }
};

export interface StudyChatReply {
    text: string;
    // Set when the student wants a test.
    test?: { draft: ReturnType<typeof toDraft>; args: string };
}

/** One turn of the chat: answers in text (streamed through `hooks`), opening the student's tests first if it needs them, or asks for a practice test. */
export async function studyChatTurn(input: Omit<StudyChatPromptInput, "syllabus" | "tests"> & { modules: TestModule[]; tests: ChatTests }, history: StudyChatMessage[], message: string, hooks: StreamHooks): Promise<StudyChatReply> {
    const { modules, tests, ...prompt } = input;
    const codes = codesOf(modules);
    const client = await getClientForModel(env.STUDY_CHAT_MODEL, "study_chat");
    const messages: object[] = [
        { role: "system", content: getStudyChatSystemPrompt({ ...prompt, syllabus: codes.text, tests: tests.text }) },
        ...toHistory(history),
        { role: "user", content: message },
    ];

    for (let round = 0; ; round++) {
        const { content, toolCalls } = await streamChatCompletion(client, {
            model: env.STUDY_CHAT_MODEL,
            messages,
            tools: TOOLS,
            // After the last round it has to answer with what it has read.
            ...(round === MAX_VIEW_ROUNDS && { tool_choice: "none" }),
            max_completion_tokens: MAX_REPLY_TOKENS,
            ...toolCallParams(env.STUDY_CHAT_MODEL),
        }, hooks);

        const text = content.trim();
        const call = toolCalls.find((c) => c.function.name === TOOL_NAME);
        if (call) return { text, test: { draft: toDraft(call.function.arguments, modules, codes.byCode), args: call.function.arguments } };
        if (toolCalls.length === 0 || round === MAX_VIEW_ROUNDS) {
            if (!text) throw new Error("The AI sent an empty reply");
            return { text };
        }
        const opened = await Promise.all(toolCalls.map(async (c, i) => ({
            role: "tool",
            tool_call_id: c.id,
            content: i < MAX_VIEW_ROUNDS ? await openTest(tests, c.function.arguments) : "Only three tests can be opened at once.",
        })));
        messages.push({ role: "assistant", content: null, tool_calls: toolCalls }, ...opened);
    }
}
