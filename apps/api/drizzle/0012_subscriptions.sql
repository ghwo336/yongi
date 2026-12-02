CREATE TABLE "subscription_rounds" (
	"subscription_id" uuid NOT NULL,
	"round_no" integer NOT NULL,
	"errand_id" uuid,
	"state" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "subscription_rounds_subscription_id_round_no_pk" PRIMARY KEY("subscription_id","round_no")
);
--> statement-breakpoint
CREATE TABLE "subscriptions" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"service_id" text NOT NULL,
	"plan_json" jsonb NOT NULL,
	"period_sec" integer NOT NULL,
	"next_at" timestamp with time zone,
	"remaining" integer,
	"rounds_made" integer DEFAULT 0 NOT NULL,
	"status" text NOT NULL,
	"start_errand_id" uuid,
	"reminded_round" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone,
	CONSTRAINT "subscriptions_start_errand_uniq" UNIQUE("start_errand_id")
);
--> statement-breakpoint
ALTER TABLE "subscription_rounds" ADD CONSTRAINT "subscription_rounds_subscription_id_subscriptions_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "public"."subscriptions"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscription_rounds" ADD CONSTRAINT "subscription_rounds_errand_id_errands_id_fk" FOREIGN KEY ("errand_id") REFERENCES "public"."errands"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "subscriptions" ADD CONSTRAINT "subscriptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;