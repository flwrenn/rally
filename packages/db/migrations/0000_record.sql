CREATE TABLE "logged_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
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
	CONSTRAINT "logged_sport_known" CHECK ("logged_sessions"."sport_kind" in ('trail-running', 'gym', 'bouldering', 'other')),
	CONSTRAINT "logged_sport_name_only_for_other" CHECK (("logged_sessions"."sport_kind" = 'other') = ("logged_sessions"."sport_name" is not null)),
	CONSTRAINT "logged_minutes_positive" CHECK ("logged_sessions"."minutes" > 0),
	CONSTRAINT "logged_effort_range" CHECK ("logged_sessions"."effort" between 0 and 10),
	CONSTRAINT "logged_breathing_range" CHECK ("logged_sessions"."breathing" between 0 and 10),
	CONSTRAINT "logged_legs_range" CHECK ("logged_sessions"."legs" between 0 and 10),
	CONSTRAINT "logged_upper_body_range" CHECK ("logged_sessions"."upper_body" between 0 and 10),
	CONSTRAINT "logged_fingers_range" CHECK ("logged_sessions"."fingers" between 0 and 10),
	CONSTRAINT "logged_fingers_only_for_climbing" CHECK ("logged_sessions"."fingers" is null or "logged_sessions"."sport_kind" = 'bouldering')
);
--> statement-breakpoint
CREATE TABLE "planned_sessions" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"plan_id" uuid NOT NULL,
	"date" date NOT NULL,
	"sport_kind" text NOT NULL,
	"sport_name" text,
	"session_type" text NOT NULL,
	"tier" text NOT NULL,
	"minutes" integer NOT NULL,
	CONSTRAINT "planned_sport_known" CHECK ("planned_sessions"."sport_kind" in ('trail-running', 'gym', 'bouldering', 'other')),
	CONSTRAINT "planned_sport_name_only_for_other" CHECK (("planned_sessions"."sport_kind" = 'other') = ("planned_sessions"."sport_name" is not null)),
	CONSTRAINT "planned_tier_known" CHECK ("planned_sessions"."tier" in ('key', 'supporting', 'optional')),
	CONSTRAINT "planned_minutes_positive" CHECK ("planned_sessions"."minutes" > 0)
);
--> statement-breakpoint
CREATE TABLE "plans" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text NOT NULL,
	"origin" text NOT NULL,
	"confirmed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "plans_origin_known" CHECK ("plans"."origin" in ('entered', 'extracted')),
	CONSTRAINT "plans_entered_has_no_confirmation" CHECK ("plans"."origin" = 'extracted' or "plans"."confirmed_at" is null)
);
--> statement-breakpoint
ALTER TABLE "logged_sessions" ADD CONSTRAINT "logged_sessions_planned_session_id_planned_sessions_id_fk" FOREIGN KEY ("planned_session_id") REFERENCES "public"."planned_sessions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "planned_sessions" ADD CONSTRAINT "planned_sessions_plan_id_plans_id_fk" FOREIGN KEY ("plan_id") REFERENCES "public"."plans"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "logged_user_date_idx" ON "logged_sessions" USING btree ("user_id","date");--> statement-breakpoint
CREATE INDEX "planned_plan_date_idx" ON "planned_sessions" USING btree ("plan_id","date");--> statement-breakpoint
CREATE INDEX "plans_user_idx" ON "plans" USING btree ("user_id");