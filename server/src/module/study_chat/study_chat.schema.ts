import { pgTable, text, bigint, jsonb, timestamp, index } from "drizzle-orm/pg-core";
import { createId } from "@paralleldrive/cuid2";
import { users } from "../auth/user.schema.js";
import { classrooms } from "../classrooms/classroom.schema.js";

// What a student has chosen so far for a practice test. null = not said yet. See practice_test.service.ts for what a scope means.
export interface TestDraft {
    scope: { moduleIds: string[]; topicIds: string[] } | null;
    // Modules already chosen while the topics are still open.
    moduleIds: string[];
    type: "mcq" | "written" | "both" | null;
    mcqCount: number | null;
    writtenCount: number | null;
}

// Something shown under a reply: the form that asks for the rest of a practice test, or the test once it is made.
// `args` is what the AI sent when it asked for the test, kept so later turns can be shown that it used its tool.
export type ChatCard =
    | { kind: "test_form"; draft: TestDraft; args: string }
    | { kind: "test"; submissionId: string; title: string; questionCount: number; totalMarks: number; args: string };

// A student's chats with the study helper of a classroom. Only that student can read them.
export const studyChats = pgTable("study_chats", {
    id: text("id").primaryKey().$defaultFn(() => createId()),
    classroomId: text("classroom_id").references(() => classrooms.id, { onDelete: "cascade" }).notNull(),
    studentId: text("student_id").references(() => users.id, { onDelete: "cascade" }).notNull(),
    // A few words by the AI that sum up the chat, or the practice test it began with.
    title: text("title").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    // The time of the last message; the list shows the newest first.
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [
    index("study_chats_student_idx").on(table.classroomId, table.studentId, table.updatedAt),
]);

export const studyChatMessages = pgTable("study_chat_messages", {
    id: text("id").primaryKey().$defaultFn(() => createId()),
    // The order of the messages. A question and its reply are saved together, so their times can be the same.
    seq: bigint("seq", { mode: "number" }).generatedAlwaysAsIdentity().notNull(),
    chatId: text("chat_id").references(() => studyChats.id, { onDelete: "cascade" }).notNull(),
    role: text("role").$type<"user" | "assistant">().notNull(),
    content: text("content").notNull(),
    card: jsonb("card").$type<ChatCard>(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
    index("study_chat_messages_chat_seq_idx").on(table.chatId, table.seq),
]);

export type StudyChat = typeof studyChats.$inferSelect;
export type StudyChatMessage = typeof studyChatMessages.$inferSelect;
