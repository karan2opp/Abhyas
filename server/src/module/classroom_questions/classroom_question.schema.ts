import { pgTable, text, integer, jsonb, date, timestamp, unique, uniqueIndex, index } from "drizzle-orm/pg-core";
import { createId } from "@paralleldrive/cuid2";
import { users } from "../auth/user.schema.js";
import { classrooms } from "../classrooms/classroom.schema.js";
import { syllabusModules, syllabusTopics } from "../classroom_syllabus/classroom_syllabus.schema.js";

// Practice questions a classroom's teachers add for its students. The answer (correctOption, solution) is only
// sent when someone asks for it, so a student can't read it from the list.
export const classroomQuestions = pgTable("classroom_questions", {
    id: text("id").primaryKey().$defaultFn(() => createId()),
    classroomId: text("classroom_id").references(() => classrooms.id, { onDelete: "cascade" }).notNull(),
    createdBy: text("created_by").references(() => users.id).notNull(),
    // What people call it by ("Q5"): 1, 2, 3... within the classroom, in the order added. Never changes and is never
    // given to another question, even after this one is deleted.
    number: integer("number").notNull(),
    // Where it belongs in the classroom's syllabus. Empty when the classroom has no syllabus, the question is older than it, or
    // the module or topic was removed.
    moduleId: text("module_id").references(() => syllabusModules.id, { onDelete: "set null" }),
    topicId: text("topic_id").references(() => syllabusTopics.id, { onDelete: "set null" }),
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
    // null = active, timestamp = deleted. A deleted question stays here, hidden everywhere, so its number stays taken.
    deletedAt: timestamp("deleted_at"),
}, (table) => [
    index("classroom_questions_classroom_created_idx").on(table.classroomId, table.createdAt),
    uniqueIndex("classroom_questions_number_unique").on(table.classroomId, table.number),
    index("classroom_questions_module_idx").on(table.moduleId),
    index("classroom_questions_topic_idx").on(table.topicId),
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
