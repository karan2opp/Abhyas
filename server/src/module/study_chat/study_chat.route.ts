import { Router } from "express";
import * as controller from "./study_chat.controller.js";
import validate from "../../common/middleware/validate.middleware.js";
import { authenticate, authorize } from "../../common/middleware/auth.middleware.js";
import { createTestSchema, sendMessageSchema } from "./dto/study_chat.dto.js";

// Mounted at /api/classrooms/:id/chat. Students only: nobody else can read a student's chats.
const router = Router({ mergeParams: true });

router.use(authenticate, authorize("student"));
router.get("/", controller.listChats);
router.post("/", validate(sendMessageSchema), controller.sendMessage);
router.get("/test-options", controller.getTestOptions);
router.get("/tests", controller.listTests);
router.post("/tests", validate(createTestSchema), controller.createTest);
router.get("/:chatId", controller.listMessages);
router.delete("/:chatId", controller.deleteChat);

export default router;
