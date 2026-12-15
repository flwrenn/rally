CREATE TABLE "daily_totals" (
	"user_id" text,
	"type" text,
	"day" date,
	"source" text NOT NULL,
	"value" numeric NOT NULL,
	"unit" text NOT NULL,
	"samples" integer NOT NULL,
	CONSTRAINT "daily_totals_pkey" PRIMARY KEY("user_id","type","day"),
	CONSTRAINT "daily_totals_value_not_negative" CHECK ("value" >= 0),
	CONSTRAINT "daily_totals_samples_at_least_one" CHECK ("samples" >= 1)
);
