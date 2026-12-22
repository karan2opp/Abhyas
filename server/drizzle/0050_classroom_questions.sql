CREATE TABLE IF NOT EXISTS "classroom_questions" (
  "id" text PRIMARY KEY NOT NULL,
  "classroom_id" text NOT NULL REFERENCES "classrooms"("id") ON DELETE cascade,
  "created_by" text NOT NULL REFERENCES "users"("id"),
  "type" text NOT NULL,
  "question_text" text DEFAULT '' NOT NULL,
  "image_url" text,
  "options" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "correct_option" integer,
  "solution" text DEFAULT '' NOT NULL,
  "video_url" text NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "classroom_questions_classroom_created_idx" ON "classroom_questions" ("classroom_id","created_at");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "classroom_potd" (
  "id" text PRIMARY KEY NOT NULL,
  "classroom_id" text NOT NULL REFERENCES "classrooms"("id") ON DELETE cascade,
  "question_id" text NOT NULL REFERENCES "classroom_questions"("id") ON DELETE cascade,
  "day" date NOT NULL,
  "created_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "classroom_potd_day_unique" UNIQUE("classroom_id","day")
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "classroom_potd_question_idx" ON "classroom_potd" ("question_id");
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "classroom_question_progress" (
  "id" text PRIMARY KEY NOT NULL,
  "question_id" text NOT NULL REFERENCES "classroom_questions"("id") ON DELETE cascade,
  "student_id" text NOT NULL REFERENCES "users"("id") ON DELETE cascade,
  "solved_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "classroom_question_progress_unique" UNIQUE("question_id","student_id")
);
