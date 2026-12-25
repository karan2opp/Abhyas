import { pgTable, text, integer, timestamp, unique, index } from "drizzle-orm/pg-core";
import { createId } from "@paralleldrive/cuid2";
import { users } from "../auth/user.schema.js";
import { classrooms } from "../classrooms/classroom.schema.js";

// What a classroom has to study. One per classroom; only what a teacher or manager checked and saved is here, never the AI's draft.
export const classroomSyllabi = pgTable("classroom_syllabi", {
    id: text("id").primaryKey().$defaultFn(() => createId()),
    classroomId: text("classroom_id").references(() => classrooms.id, { onDelete: "cascade" }).notNull(),
    // The course's name, e.g. "Class 10 Maths".
    title: text("title").default("").notNull(),
    updatedBy: text("updated_by").references(() => users.id).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
}, (table) => [
    unique("classroom_syllabi_classroom_unique").on(table.classroomId),
]);

// A unit of the syllabus. Questions point at its id, so renaming it keeps them. It can have no topics (e.g. "Project").
export const syllabusModules = pgTable("syllabus_modules", {
    id: text("id").primaryKey().$defaultFn(() => createId()),
    syllabusId: text("syllabus_id").references(() => classroomSyllabi.id, { onDelete: "cascade" }).notNull(),
    name: text("name").notNull(),
    position: integer("position").notNull(),
}, (table) => [
    index("syllabus_modules_syllabus_idx").on(table.syllabusId),
]);

export const syllabusTopics = pgTable("syllabus_topics", {
    id: text("id").primaryKey().$defaultFn(() => createId()),
    moduleId: text("module_id").references(() => syllabusModules.id, { onDelete: "cascade" }).notNull(),
    name: text("name").notNull(),
    position: integer("position").notNull(),
}, (table) => [
    index("syllabus_topics_module_idx").on(table.moduleId),
]);
