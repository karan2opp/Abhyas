import { Router } from "express";
import multer from "multer";
import * as controller from "./classroom_syllabus.controller.js";
import validate from "../../common/middleware/validate.middleware.js";
import { authenticate, authorize } from "../../common/middleware/auth.middleware.js";
import { ApiError } from "../../common/utils/ApiError.js";
import { readSyllabusSchema, saveSyllabusSchema } from "./dto/classroom_syllabus.dto.js";

const pdfUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: 10 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
        if (file.mimetype === "application/pdf") cb(null, true);
        else cb(ApiError.badRequest("Only PDF files are allowed"));
    },
});

// Mounted at /api/classrooms/:id/syllabus.
const router = Router({ mergeParams: true });

router.get("/", authenticate, authorize("teacher", "manager", "student"), controller.getSyllabus);
router.post("/read", authenticate, authorize("teacher", "manager"), pdfUpload.single("file"), validate(readSyllabusSchema), controller.readSyllabus);
router.put("/", authenticate, authorize("teacher", "manager"), validate(saveSyllabusSchema), controller.saveSyllabus);
router.delete("/", authenticate, authorize("teacher", "manager"), controller.deleteSyllabus);

export default router;
