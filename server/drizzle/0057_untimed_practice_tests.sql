-- Practice tests a student makes for themselves have no time limit (0).
UPDATE "exams" SET "duration" = 0 WHERE "practice_student_id" IS NOT NULL;
