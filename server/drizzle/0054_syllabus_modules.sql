CREATE TABLE IF NOT EXISTS "syllabus_modules" (
  "id" text PRIMARY KEY NOT NULL,
  "syllabus_id" text NOT NULL REFERENCES "classroom_syllabi"("id") ON DELETE cascade,
  "name" text NOT NULL,
  "position" integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "syllabus_modules_syllabus_idx" ON "syllabus_modules" ("syllabus_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "syllabus_topics" (
  "id" text PRIMARY KEY NOT NULL,
  "module_id" text NOT NULL REFERENCES "syllabus_modules"("id") ON DELETE cascade,
  "name" text NOT NULL,
  "position" integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "syllabus_topics_module_idx" ON "syllabus_topics" ("module_id");
--> statement-breakpoint
INSERT INTO "syllabus_modules" ("id", "syllabus_id", "name", "position")
SELECT gen_random_uuid()::text, s."id", u."value"->>'name', u."ordinality" - 1
FROM "classroom_syllabi" s CROSS JOIN LATERAL jsonb_array_elements(s."units") WITH ORDINALITY u;
--> statement-breakpoint
INSERT INTO "syllabus_topics" ("id", "module_id", "name", "position")
SELECT gen_random_uuid()::text, m."id", t."value", t."ordinality" - 1
FROM "syllabus_modules" m
JOIN "classroom_syllabi" s ON s."id" = m."syllabus_id"
CROSS JOIN LATERAL jsonb_array_elements_text(s."units"->m."position"->'topics') WITH ORDINALITY t;
--> statement-breakpoint
ALTER TABLE "classroom_syllabi" DROP COLUMN IF EXISTS "units";
--> statement-breakpoint
ALTER TABLE "classroom_questions" ADD COLUMN IF NOT EXISTS "module_id" text REFERENCES "syllabus_modules"("id") ON DELETE set null;
--> statement-breakpoint
ALTER TABLE "classroom_questions" ADD COLUMN IF NOT EXISTS "topic_id" text REFERENCES "syllabus_topics"("id") ON DELETE set null;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "classroom_questions_module_idx" ON "classroom_questions" ("module_id");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "classroom_questions_topic_idx" ON "classroom_questions" ("topic_id");
