CREATE TABLE IF NOT EXISTS "study_chats" (
  "id" text PRIMARY KEY NOT NULL,
  "classroom_id" text NOT NULL REFERENCES "classrooms"("id") ON DELETE cascade,
  "student_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "title" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "study_chats_student_idx" ON "study_chats" ("classroom_id", "student_id", "updated_at");
--> statement-breakpoint
ALTER TABLE "study_chat_messages" ADD COLUMN IF NOT EXISTS "chat_id" text REFERENCES "study_chats"("id") ON DELETE cascade;
--> statement-breakpoint
INSERT INTO "study_chats" ("id", "classroom_id", "student_id", "title", "created_at", "updated_at")
SELECT gen_random_uuid()::text, "classroom_id", "student_id", left((array_agg("content" ORDER BY "seq"))[1], 60), min("created_at"), max("created_at")
FROM "study_chat_messages" WHERE "chat_id" IS NULL
GROUP BY "classroom_id", "student_id";
--> statement-breakpoint
UPDATE "study_chat_messages" m SET "chat_id" = c."id"
FROM "study_chats" c WHERE m."chat_id" IS NULL AND c."classroom_id" = m."classroom_id" AND c."student_id" = m."student_id";
--> statement-breakpoint
ALTER TABLE "study_chat_messages" ALTER COLUMN "chat_id" SET NOT NULL;
--> statement-breakpoint
ALTER TABLE "study_chat_messages" DROP COLUMN IF EXISTS "classroom_id", DROP COLUMN IF EXISTS "student_id";
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "study_chat_messages_chat_seq_idx" ON "study_chat_messages" ("chat_id", "seq");
