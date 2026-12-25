import { z } from "zod";

const YOUTUBE_HOSTS = ["youtube.com", "www.youtube.com", "m.youtube.com", "youtu.be"];

// A YouTube video link: youtu.be/ID, youtube.com/watch?v=ID, /shorts/ID, /embed/ID or /live/ID.
export const isYoutubeVideoUrl = (value: string) => {
    let url: URL;
    try { url = new URL(value); } catch { return false; }
    if (!["http:", "https:"].includes(url.protocol) || !YOUTUBE_HOSTS.includes(url.hostname)) return false;
    if (url.hostname === "youtu.be") return url.pathname.length > 1;
    if (url.pathname === "/watch") return !!url.searchParams.get("v");
    return /^\/(shorts|embed|live)\/[\w-]+/.test(url.pathname);
};

// The form is sent as multipart (it can carry an image), so lists and numbers arrive as strings.
const parseJson = (val: unknown) => {
    if (typeof val !== "string") return val;
    try { return JSON.parse(val); } catch { return val; }
};

const optionalId = z.preprocess((val) => (val === "" ? undefined : val), z.string().optional());

export const saveClassroomQuestionSchema = z.object({
    // Needed when the classroom has a syllabus (checked in the service, which knows its modules).
    moduleId: optionalId,
    topicId: optionalId,
    type: z.enum(["mcq", "descriptive"], { message: "Question type must be mcq or descriptive" }),
    questionText: z.string().trim().max(10000, "Question is too long").default(""),
    options: z.preprocess(parseJson, z.array(z.string().trim().min(1, "Options cannot be empty")).max(6, "At most 6 options")).default([]),
    correctOption: z.preprocess((val) => (val === "" || val == null ? undefined : val), z.coerce.number().int().min(0).optional()),
    solution: z.string().trim().max(20000, "Solution is too long").default(""),
    videoUrl: z.string({ message: "YouTube link is required" }).trim().refine(isYoutubeVideoUrl, "Enter a YouTube video link"),
    // Edit only: drop the current picture without adding another.
    removeImage: z.preprocess((val) => val === true || val === "true", z.boolean()).default(false),
}).superRefine((data, ctx) => {
    if (data.type === "mcq") {
        if (data.options.length < 2) ctx.addIssue({ code: "custom", message: "An MCQ needs at least 2 options" });
        else if (data.correctOption === undefined || data.correctOption >= data.options.length) {
            ctx.addIssue({ code: "custom", message: "Pick the correct option" });
        }
    } else if (data.options.length > 0) {
        ctx.addIssue({ code: "custom", message: "A written question cannot have options" });
    }
});

export const markSolvedSchema = z.object({
    solved: z.boolean({ message: "solved must be true or false" }),
});

export type SaveClassroomQuestionDto = z.infer<typeof saveClassroomQuestionSchema>;
