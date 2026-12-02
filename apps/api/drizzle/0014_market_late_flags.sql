ALTER TABLE "deals" ADD COLUMN "open_unknown_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "late_payment_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "ship_refund_attempted_at" timestamp with time zone;