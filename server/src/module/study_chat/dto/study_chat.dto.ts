import { z } from "zod";
import { MAX_TEST_QUESTIONS } from "../practice_test.service.js";

export const sendMessageSchema = z.object({
    message: z.string({ message: "Write a message" }).trim().min(1, "Write a message").max(4000, "This message is too long. Send it in smaller parts."),
    // Left out for a new chat, which is made with its first reply.
    chatId: z.string().optional(),
});

export type SendMessageDto = z.infer<typeof sendMessageSchema>;

const count = z.number({ message: "Choose how many questions" }).int().min(0);

export const createTestSchema = z.object({
    // The chat message whose form was filled in.
    messageId: z.string({ message: "messageId is required" }),
    moduleIds: z.array(z.string()).max(500).default([]),
    topicIds: z.array(z.string()).max(500).default([]),
    mcqCount: count,
    writtenCount: count,
}).superRefine((data, ctx) => {
    const total = data.mcqCount + data.writtenCount;
    if (total < 1) ctx.addIssue({ code: "custom", message: "Choose at least 1 question" });
    if (total > MAX_TEST_QUESTIONS) ctx.addIssue({ code: "custom", message: `A practice test can have at most ${MAX_TEST_QUESTIONS} questions` });
});

export type CreateTestDto = z.infer<typeof createTestSchema>;
