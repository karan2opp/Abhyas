import { Router } from "express";
import * as controller from "./classroom_question.controller.js";
import validate from "../../common/middleware/validate.middleware.js";
import { authenticate, authorize } from "../../common/middleware/auth.middleware.js";
import { upload } from "../../common/middleware/multer.middleware.js";
import { saveClassroomQuestionSchema, markSolvedSchema } from "./dto/classroom_question.dto.js";

// Mounted at /api/classrooms/:id/questions.
const router = Router({ mergeParams: true });

router.get("/overview", authenticate, authorize("teacher", "manager", "student"), controller.getOverview);
router.get("/", authenticate, authorize("teacher", "manager", "student"), controller.listQuestions);
router.post("/", authenticate, authorize("teacher", "manager"), upload.single("image"), validate(saveClassroomQuestionSchema), controller.createQuestion);
router.patch("/:questionId", authenticate, authorize("teacher", "manager"), upload.single("image"), validate(saveClassroomQuestionSchema), controller.updateQuestion);
router.delete("/:questionId", authenticate, authorize("teacher", "manager"), controller.deleteQuestion);

router.get("/:questionId/solution", authenticate, authorize("teacher", "manager", "student"), controller.getSolution);
router.put("/:questionId/solved", authenticate, authorize("student"), validate(markSolvedSchema), controller.setSolved);

export default router;
