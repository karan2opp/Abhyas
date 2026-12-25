CREATE TABLE IF NOT EXISTS "classroom_syllabi" (
  "id" text PRIMARY KEY NOT NULL,
  "classroom_id" text NOT NULL REFERENCES "classrooms"("id") ON DELETE cascade,
  "title" text DEFAULT '' NOT NULL,
  "units" jsonb DEFAULT '[]'::jsonb NOT NULL,
  "updated_by" text NOT NULL REFERENCES "users"("id"),
  "created_at" timestamp DEFAULT now() NOT NULL,
  "updated_at" timestamp DEFAULT now() NOT NULL,
  CONSTRAINT "classroom_syllabi_classroom_unique" UNIQUE("classroom_id")
);
