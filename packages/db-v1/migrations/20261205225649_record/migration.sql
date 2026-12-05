CREATE TABLE "logged_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"user_id" text NOT NULL,
	"date" date NOT NULL,
	"sport_kind" text NOT NULL,
	"sport_name" text,
	"session_type" text NOT NULL,
	"minutes" integer NOT NULL,
	"effort" smallint NOT NULL,
	"breathing" smallint,
	"legs" smallint,
	"upper_body" smallint,
	"fingers" smallint,
	"planned_session_id" uuid,
	"logged_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "logged_sport_known" CHECK ("sport_kind" in ('trail-running', 'gym', 'bouldering', 'other')),
	CONSTRAINT "logged_sport_name_only_for_other" CHECK (("sport_kind" = 'other') = ("sport_name" is not null)),
	CONSTRAINT "logged_minutes_positive" CHECK ("minutes" > 0),
	CONSTRAINT "logged_effort_range" CHECK ("effort" between 0 and 10),
	CONSTRAINT "logged_breathing_range" CHECK ("breathing" between 0 and 10),
	CONSTRAINT "logged_legs_range" CHECK ("legs" between 0 and 10),
	CONSTRAINT "logged_upper_body_range" CHECK ("upper_body" between 0 and 10),
	CONSTRAINT "logged_fingers_range" CHECK ("fingers" between 0 and 10),
	CONSTRAINT "logged_fingers_only_for_climbing" CHECK ("fingers" is null or "sport_kind" = 'bouldering')
);
--> statement-breakpoint
CREATE TABLE "planned_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"plan_id" uuid NOT NULL,
	"date" date NOT NULL,
	"sport_kind" text NOT NULL,
	"sport_name" text,
	"session_type" text NOT NULL,
	"tier" text NOT NULL,
	"minutes" integer NOT NULL,
	CONSTRAINT "planned_sport_known" CHECK ("sport_kind" in ('trail-running', 'gym', 'bouldering', 'other')),
	CONSTRAINT "planned_sport_name_only_for_other" CHECK (("sport_kind" = 'other') = ("sport_name" is not null)),
	CONSTRAINT "planned_tier_known" CHECK ("tier" in ('key', 'supporting', 'optional')),
	CONSTRAINT "planned_minutes_positive" CHECK ("minutes" > 0)
);
--> statement-breakpoint
CREATE TABLE "plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"user_id" text NOT NULL,
	"origin" text NOT NULL,
	"confirmed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plans_origin_known" CHECK ("origin" in ('entered', 'extracted')),
	CONSTRAINT "plans_entered_has_no_confirmation" CHECK ("origin" = 'extracted' or "confirmed_at" is null)
);
--> statement-breakpoint
CREATE INDEX "logged_user_date_idx" ON "logged_sessions" ("user_id","date");--> statement-breakpoint
CREATE INDEX "planned_plan_date_idx" ON "planned_sessions" ("plan_id","date");--> statement-breakpoint
CREATE INDEX "plans_user_idx" ON "plans" ("user_id");--> statement-breakpoint
ALTER TABLE "logged_sessions" ADD CONSTRAINT "logged_sessions_planned_session_id_planned_sessions_id_fkey" FOREIGN KEY ("planned_session_id") REFERENCES "planned_sessions"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "planned_sessions" ADD CONSTRAINT "planned_sessions_plan_id_plans_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "plans"("id") ON DELETE CASCADE;