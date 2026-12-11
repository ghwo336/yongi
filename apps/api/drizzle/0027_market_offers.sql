CREATE TABLE "deal_offers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"deal_id" uuid NOT NULL,
	"side" text NOT NULL,
	"kind" text NOT NULL,
	"price" numeric(78,0),
	"turn_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "deal_offers" ADD CONSTRAINT "deal_offers_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "deal_offers_turn_uniq" ON "deal_offers" USING btree ("deal_id","turn_key");--> statement-breakpoint
CREATE UNIQUE INDEX "deal_offers_end_uniq" ON "deal_offers" USING btree ("deal_id") WHERE kind <> 'offer';