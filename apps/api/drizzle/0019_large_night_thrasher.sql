ALTER TABLE "consents" ALTER COLUMN "errand_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "consents" ADD COLUMN "write_id" uuid;--> statement-breakpoint
ALTER TABLE "consents" ADD CONSTRAINT "consents_one_target" CHECK (("consents"."errand_id" IS NOT NULL) <> ("consents"."write_id" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "consents" ADD CONSTRAINT "consents_write_action" CHECK (("consents"."action" = 'write') = ("consents"."write_id" IS NOT NULL));