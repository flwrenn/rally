CREATE TABLE "deleted_logged_sessions" (
	"user_id" text,
	"id" uuid,
	CONSTRAINT "deleted_logged_sessions_pkey" PRIMARY KEY("user_id","id")
);
--> statement-breakpoint
ALTER TABLE "logged_sessions" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "planned_sessions" ADD COLUMN "revision" integer DEFAULT 1 NOT NULL;