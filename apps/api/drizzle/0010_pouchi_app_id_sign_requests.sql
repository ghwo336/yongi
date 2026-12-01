ALTER TABLE "errands" ADD COLUMN "sign_request_ids" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "errands" ADD COLUMN "last_card_json" jsonb;--> statement-breakpoint
ALTER TABLE "pouchi_accounts" ADD COLUMN "app_id" text;