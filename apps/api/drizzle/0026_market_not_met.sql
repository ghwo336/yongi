ALTER TABLE "deals" ADD COLUMN "not_met_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "reschedule_count" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "rescheduled_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "seller_cancel_at" timestamp with time zone;