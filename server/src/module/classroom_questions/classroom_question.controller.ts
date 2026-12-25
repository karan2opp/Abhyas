import type { Request, Response } from "express";
import { ApiError } from "../../common/utils/ApiError.js";
import { ApiResponse } from "../../common/utils/ApiResponse.js";
import { parsePageParams } from "../../common/utils/pagination.js";
import { toRequester } from "../classrooms/classroom.controller.js";
import * as questionService from "./classroom_question.service.js";
import type { SolvedFilter } from "./classroom_question.service.js";

const idParam = (value: unknown) => (typeof value === "string" && value ? value : undefined);

const FILTERS: SolvedFilter[] = ["all", "solved", "unsolved"];

export const getOverview = async (req: Request, res: Response) => {
    const result = await questionService.getOverview(req.params.id as string, toRequester(req));
    return ApiResponse.ok(res, "Classroom questions overview", result);
};

export const listQuestions = async (req: Request, res: Response) => {
    const filter = FILTERS.includes(req.query.filter as SolvedFilter) ? req.query.filter as SolvedFilter : "all";
    const search = req.query.number;
    if (search !== undefined && !/^\d{1,9}$/.test(String(search))) throw ApiError.badRequest("Search by question number, e.g. 5");
    const number = search === undefined ? undefined : Number(search);
    const result = await questionService.listQuestions(req.params.id as string, toRequester(req), parsePageParams(req.query), {
        filter,
        number,
        moduleId: idParam(req.query.moduleId),
        topicId: idParam(req.query.topicId),
    });
    return ApiResponse.ok(res, "Classroom questions", result);
};

export const createQuestion = async (req: Request, res: Response) => {
    const result = await questionService.createQuestion(req.params.id as string, req.body, toRequester(req), req.file);
    return ApiResponse.created(res, "Question added", result);
};

export const updateQuestion = async (req: Request, res: Response) => {
    const result = await questionService.updateQuestion(req.params.id as string, req.params.questionId as string, req.body, toRequester(req), req.file);
    return ApiResponse.ok(res, "Question updated", result);
};

export const deleteQuestion = async (req: Request, res: Response) => {
    await questionService.deleteQuestion(req.params.id as string, req.params.questionId as string, toRequester(req));
    return ApiResponse.ok(res, "Question deleted", null);
};

export const getSolution = async (req: Request, res: Response) => {
    const result = await questionService.getSolution(req.params.id as string, req.params.questionId as string, toRequester(req));
    return ApiResponse.ok(res, "Solution", result);
};

export const setSolved = async (req: Request, res: Response) => {
    const result = await questionService.setSolved(req.params.id as string, req.params.questionId as string, req.body.solved, toRequester(req));
    return ApiResponse.ok(res, result.solved ? "Marked as solved" : "Marked as not solved", result);
};
