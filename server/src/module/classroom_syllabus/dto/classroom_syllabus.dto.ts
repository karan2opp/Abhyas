import { z } from "zod";
import { topicKey } from "../../question_bank/question_bank_topic_tree.js";

// A syllabus is a few pages. This also keeps the reading cheap and the saved list small enough to send with every chat message.
export const MAX_SYLLABUS_CHARS = 40000;

// The text box version of a syllabus. A PDF comes in as the file instead, with no text.
export const readSyllabusSchema = z.object({
    text: z.string().trim().max(MAX_SYLLABUS_CHARS, "This text is too long. Paste only the syllabus.").default(""),
});

// Two with the same name couldn't be told apart when choosing one for a question.
const repeatedName = (items: { name: string }[]) => {
    const keys = items.map((item) => topicKey(item.name));
    return items.find((_, i) => keys.indexOf(keys[i]!) !== i)?.name;
};

// `id` is sent for a module or topic that is already saved, so a new name is a rename. Without it, one with the same name is
// taken to be the same (a replaced syllabus), and anything else is new.
export const saveSyllabusSchema = z.object({
    title: z.string().trim().max(150, "The course name is too long").default(""),
    modules: z.array(z.object({
        id: z.string().optional(),
        name: z.string({ message: "Every module needs a name" }).trim().min(1, "Every module needs a name").max(200, "A module name is too long"),
        topics: z.array(z.object({
            id: z.string().optional(),
            name: z.string().trim().min(1, "A topic cannot be empty").max(300, "A topic is too long"),
        })).max(60, "At most 60 topics in a module").default([]),
    })).min(1, "Add at least one module").max(40, "At most 40 modules"),
    // Sent after the teacher agreed to remove modules or topics that have questions.
    confirmRemoval: z.boolean().default(false),
}).superRefine(({ modules }, ctx) => {
    if (modules.reduce((total, module) => total + module.topics.length, 0) > 400) ctx.addIssue({ code: "custom", message: "At most 400 topics in a syllabus" });
    const module = repeatedName(modules);
    if (module) ctx.addIssue({ code: "custom", message: `There are two modules called "${module}"` });
    for (const { name, topics } of modules) {
        const topic = repeatedName(topics);
        if (topic) ctx.addIssue({ code: "custom", message: `"${topic}" is listed twice in ${name}` });
    }
});

export type SaveSyllabusDto = z.infer<typeof saveSyllabusSchema>;
