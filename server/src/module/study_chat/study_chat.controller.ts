import type { Request, Response } from "express";
import { ApiResponse } from "../../common/utils/ApiResponse.js";
import { openEventStream, sendStreamError } from "../../common/http/sse.js";
import { parsePageParams } from "../../common/utils/pagination.js";
import { toRequester } from "../classrooms/classroom.controller.js";
import * as chatService from "./study_chat.service.js";

export const listChats = async (req: Request, res: Response) => {
    const result = await chatService.listChats(req.params.id as string, toRequester(req), parsePageParams(req.query, 20));
    return ApiResponse.ok(res, "Study chats", result);
};

export const deleteChat = async (req: Request, res: Response) => {
    await chatService.deleteChat(req.params.id as string, req.params.chatId as string, toRequester(req));
    return ApiResponse.ok(res, "Chat deleted");
};

export const listMessages = async (req: Request, res: Response) => {
    const before = Number(req.query.before);
    const result = await chatService.listMessages(req.params.id as string, req.params.chatId as string, toRequester(req), Number.isInteger(before) && before > 0 ? before : undefined);
    return ApiResponse.ok(res, "Study chat", result);
};

// Replies as a stream of events (see common/http/sse.ts), so the student reads the answer while it is being written.
export const sendMessage = async (req: Request, res: Response) => {
    const writeReply = await chatService.startReply(req.params.id as string, toRequester(req), req.body);
    const stream = openEventStream(res);
    try {
        const saved = await writeReply({
            onText: (text) => stream.send({ type: "delta", text }),
            onReset: () => stream.send({ type: "reset" }),
        });
        stream.send({ type: "result", data: saved });
    } catch (err) {
        sendStreamError(stream, err);
    }
    stream.end();
};

export const getTestOptions = async (req: Request, res: Response) => {
    const result = await chatService.testOptions(req.params.id as string, toRequester(req));
    return ApiResponse.ok(res, "Practice test options", result);
};

export const listTests = async (req: Request, res: Response) => {
    const result = await chatService.listPracticeTests(req.params.id as string, toRequester(req), parsePageParams(req.query));
    return ApiResponse.ok(res, "Practice tests", result);
};

export const createTest = async (req: Request, res: Response) => {
    const result = await chatService.createTestFromForm(req.params.id as string, toRequester(req), req.body);
    return ApiResponse.ok(res, "Practice test ready", result);
};
