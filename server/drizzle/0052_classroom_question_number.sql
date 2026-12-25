ALTER TABLE "classroom_questions" ADD COLUMN IF NOT EXISTS "number" integer;
--> statement-breakpoint
UPDATE "classroom_questions" q SET "number" = n."rank"
FROM (SELECT "id", row_number() OVER (PARTITION BY "classroom_id" ORDER BY "created_at", "id") AS "rank" FROM "classroom_questions") n
WHERE n."id" = q."id" AND q."number" IS NULL;
--> statement-breakpoint
ALTER TABLE "classroom_questions" ALTER COLUMN "number" SET NOT NULL;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "classroom_questions_number_unique" ON "classroom_questions" ("classroom_id","number");
