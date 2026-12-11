CREATE TABLE "deal_offers" (
	"id" uuid PRIMARY KEY NOT NULL,
	"deal_id" uuid NOT NULL,
	"side" text NOT NULL,
	"kind" text NOT NULL,
	"price" numeric(78,0),
	"turn_key" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "deal_offers_side_chk" CHECK ("deal_offers"."side" in ('seller', 'buyer')),
	CONSTRAINT "deal_offers_kind_chk" CHECK ("deal_offers"."kind" in ('offer', 'accept', 'walk')),
	CONSTRAINT "deal_offers_price_chk" CHECK ("deal_offers"."kind" = 'walk' or ("deal_offers"."price" is not null and "deal_offers"."price" > 0))
);
--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "turn_owner" text;--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "turn_started_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "deals" ADD COLUMN "haggle_errors" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "deal_offers" ADD CONSTRAINT "deal_offers_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "deal_offers_turn_uniq" ON "deal_offers" USING btree ("deal_id","turn_key");--> statement-breakpoint
CREATE UNIQUE INDEX "deal_offers_end_uniq" ON "deal_offers" USING btree ("deal_id") WHERE kind <> 'offer';