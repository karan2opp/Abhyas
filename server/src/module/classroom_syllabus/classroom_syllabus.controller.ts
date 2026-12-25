import type { Request, Response } from "express";
import { ApiResponse } from "../../common/utils/ApiResponse.js";
import { toRequester } from "../classrooms/classroom.controller.js";
import * as syllabusService from "./classroom_syllabus.service.js";

export const getSyllabus = async (req: Request, res: Response) => {
    const result = await syllabusService.getSyllabus(req.params.id as string, toRequester(req));
    return ApiResponse.ok(res, "Classroom syllabus", result);
};

export const readSyllabus = async (req: Request, res: Response) => {
    const result = await syllabusService.readSyllabus(req.params.id as string, req.body.text, toRequester(req), req.file);
    return ApiResponse.ok(res, "Syllabus read. Check it before saving.", result);
};

export const saveSyllabus = async (req: Request, res: Response) => {
    const result = await syllabusService.saveSyllabus(req.params.id as string, req.body, toRequester(req));
    return ApiResponse.ok(res, "Syllabus saved", result);
};

export const deleteSyllabus = async (req: Request, res: Response) => {
    await syllabusService.deleteSyllabus(req.params.id as string, toRequester(req));
    return ApiResponse.ok(res, "Syllabus deleted", null);
};
