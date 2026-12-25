ALTER TABLE "exams" ADD COLUMN IF NOT EXISTS "practice_student_id" text REFERENCES "users"("id") ON DELETE cascade;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "study_chat_messages" (
  "id" text PRIMARY KEY NOT NULL,
  "seq" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
  "classroom_id" text NOT NULL REFERENCES "classrooms"("id") ON DELETE cascade,
  "student_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "role" text NOT NULL,
  "content" text NOT NULL,
  "card" jsonb,
  "created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "study_chat_messages_chat_idx" ON "study_chat_messages" ("classroom_id", "student_id", "seq");
