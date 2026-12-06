CREATE TABLE "logged_sessions" (
	"id" uuid PRIMARY KEY,
	"user_id" text NOT NULL,
	"date" date NOT NULL,
	"sport" text NOT NULL,
	"sport_name" text,
	"session_type" text NOT NULL,
	"minutes" integer NOT NULL,
	"effort" smallint NOT NULL,
	"breathing" smallint,
	"legs" smallint,
	"upper_body" smallint,
	"fingers" smallint,
	"planned_session_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "logged_sessions_sport_listed" CHECK ("sport" in ('trail-running', 'gym', 'bouldering', 'other')),
	CONSTRAINT "logged_sessions_sport_name_only_for_other" CHECK (("sport" = 'other') = ("sport_name" is not null)),
	CONSTRAINT "logged_sessions_minutes_at_least_one" CHECK ("minutes" >= 1),
	CONSTRAINT "logged_sessions_effort_0_to_10" CHECK ("effort" between 0 and 10),
	CONSTRAINT "logged_sessions_breathing_0_to_10" CHECK ("breathing" between 0 and 10),
	CONSTRAINT "logged_sessions_legs_0_to_10" CHECK ("legs" between 0 and 10),
	CONSTRAINT "logged_sessions_upper_body_0_to_10" CHECK ("upper_body" between 0 and 10),
	CONSTRAINT "logged_sessions_fingers_0_to_10" CHECK ("fingers" between 0 and 10),
	CONSTRAINT "logged_sessions_fingers_only_for_climbing" CHECK ("fingers" is null or "sport" in ('bouldering'))
);
--> statement-breakpoint
CREATE TABLE "planned_sessions" (
	"id" uuid PRIMARY KEY,
	"user_id" text NOT NULL,
	"date" date NOT NULL,
	"sport" text NOT NULL,
	"sport_name" text,
	"session_type" text NOT NULL,
	"minutes" integer NOT NULL,
	"tier" text NOT NULL,
	"confirmation" text NOT NULL,
	"confirmed_at" timestamp(3) with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "planned_sessions_id_user_id_unique" UNIQUE("id","user_id"),
	CONSTRAINT "planned_sessions_sport_listed" CHECK ("sport" in ('trail-running', 'gym', 'bouldering', 'other')),
	CONSTRAINT "planned_sessions_sport_name_only_for_other" CHECK (("sport" = 'other') = ("sport_name" is not null)),
	CONSTRAINT "planned_sessions_minutes_at_least_one" CHECK ("minutes" >= 1),
	CONSTRAINT "planned_sessions_tier_listed" CHECK ("tier" in ('key', 'supporting', 'optional')),
	CONSTRAINT "planned_sessions_confirmation_listed" CHECK ("confirmation" in ('entered', 'unconfirmed', 'confirmed')),
	CONSTRAINT "planned_sessions_confirmed_at_only_when_confirmed" CHECK (("confirmation" = 'confirmed') = ("confirmed_at" is not null))
);
--> statement-breakpoint
CREATE INDEX "logged_sessions_user_id_date_idx" ON "logged_sessions" ("user_id","date");--> statement-breakpoint
CREATE INDEX "planned_sessions_user_id_date_idx" ON "planned_sessions" ("user_id","date");--> statement-breakpoint
ALTER TABLE "logged_sessions" ADD CONSTRAINT "logged_sessions_planned_session_of_same_user_fkey" FOREIGN KEY ("planned_session_id","user_id") REFERENCES "planned_sessions"("id","user_id");