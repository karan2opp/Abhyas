import { pgTable, text, integer, jsonb, date, timestamp, unique, index } from "drizzle-orm/pg-core";
import { createId } from "@paralleldrive/cuid2";
import { users } from "../auth/user.schema.js";
import { classrooms } from "../classrooms/classroom.schema.js";

// Practice questions a classroom's teachers add for its students. The answer (correctOption, solution) is only
// sent when someone asks for it, so a student can't read it from the list.
export const classroomQuestions = pgTable("classroom_questions", {
    id: text("id").primaryKey().$defaultFn(() => createId()),
    classroomId: text("classroom_id").references(() => classrooms.id, { onDelete: "cascade" }).notNull(),
    createdBy: text("created_by").references(() => users.id).notNull(),
    type: text("type").$type<"mcq" | "descriptive">().notNull(),
    questionText: text("question_text").default("").notNull(),
    imageUrl: text("image_url"),
    options: jsonb("options").$type<string[]>().default([]).notNull(),
    // Index into options, for MCQs only.
    correctOption: integer("correct_option"),
    solution: text("solution").default("").notNull(),
    videoUrl: text("video_url").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [
    index("classroom_questions_classroom_created_idx").on(table.classroomId, table.createdAt),
]);

// Which question was the Problem of the Day, one row per classroom per day (India date). Also tells the picker which
// questions have had their turn.
export const classroomPotd = pgTable("classroom_potd", {
    id: text("id").primaryKey().$defaultFn(() => createId()),
    classroomId: text("classroom_id").references(() => classrooms.id, { onDelete: "cascade" }).notNull(),
    questionId: text("question_id").references(() => classroomQuestions.id, { onDelete: "cascade" }).notNull(),
    day: date("day").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
}, (table) => [
    unique("classroom_potd_day_unique").on(table.classroomId, table.day),
    index("classroom_potd_question_idx").on(table.questionId),
]);

// A student's own "solved" tick on a question.
export const classroomQuestionProgress = pgTable("classroom_question_progress", {
    id: text("id").primaryKey().$defaultFn(() => createId()),
    questionId: text("question_id").references(() => classroomQuestions.id, { onDelete: "cascade" }).notNull(),
    studentId: text("student_id").references(() => users.id, { onDelete: "cascade" }).notNull(),
    solvedAt: timestamp("solved_at").defaultNow().notNull(),
}, (table) => [
    unique("classroom_question_progress_unique").on(table.questionId, table.studentId),
]);

export type ClassroomQuestion = typeof classroomQuestions.$inferSelect;
