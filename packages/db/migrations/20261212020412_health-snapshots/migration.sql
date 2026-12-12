CREATE TABLE "health_reads" (
	"user_id" text,
	"type" text,
	"read_at" timestamp(3) with time zone NOT NULL,
	"received_at" timestamp(3) with time zone NOT NULL,
	"file" text NOT NULL,
	CONSTRAINT "health_reads_pkey" PRIMARY KEY("user_id","type")
);
--> statement-breakpoint
CREATE TABLE "health_samples" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "health_samples_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"user_id" text NOT NULL,
	"type" text NOT NULL,
	"started_at" timestamp(3) with time zone NOT NULL,
	"start" text NOT NULL,
	"end" text NOT NULL,
	"source" text NOT NULL,
	"value" text NOT NULL,
	"unit" text NOT NULL,
	"duration" text NOT NULL,
	"name" text NOT NULL
);
--> statement-breakpoint
CREATE INDEX "health_samples_user_type_start_idx" ON "health_samples" ("user_id","type","started_at");