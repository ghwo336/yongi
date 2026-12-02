CREATE TABLE "deal_disputes" (
	"deal_id" uuid PRIMARY KEY NOT NULL,
	"reason" text NOT NULL,
	"note" text,
	"photo_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"opened_at" timestamp with time zone DEFAULT now() NOT NULL,
	"resolved_to" text,
	"resolved_by" text,
	"resolved_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "deals" (
	"id" uuid PRIMARY KEY NOT NULL,
	"listing_id" uuid NOT NULL,
	"want_id" uuid NOT NULL,
	"seller_errand_id" uuid NOT NULL,
	"buyer_errand_id" uuid NOT NULL,
	"status" text NOT NULL,
	"price" numeric(78,0),
	"meet_at" timestamp with time zone,
	"place" text,
	"ship_by" timestamp with time zone,
	"handed_at" timestamp with time zone,
	"received_at" timestamp with time zone,
	"hold_ends_at" timestamp with time zone,
	"not_received_at" timestamp with time zone,
	"no_show" boolean DEFAULT false NOT NULL,
	"escrow_tx" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "listings" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"errand_id" uuid NOT NULL,
	"title" text NOT NULL,
	"body" text DEFAULT '' NOT NULL,
	"photo_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"price_shown" numeric(78,0) NOT NULL,
	"floor_enc" text NOT NULL,
	"area" text DEFAULT '' NOT NULL,
	"slots_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"category" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "listings_errand_id_unique" UNIQUE("errand_id")
);
--> statement-breakpoint
CREATE TABLE "market_photos" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"object_key" text NOT NULL,
	"w" integer NOT NULL,
	"h" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "ratings" (
	"deal_id" uuid NOT NULL,
	"from_user_id" uuid NOT NULL,
	"to_user_id" uuid NOT NULL,
	"stars" integer NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ratings_deal_id_from_user_id_pk" PRIMARY KEY("deal_id","from_user_id")
);
--> statement-breakpoint
CREATE TABLE "wants" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"errand_id" uuid NOT NULL,
	"summary" text NOT NULL,
	"conditions_json" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"ceiling_enc" text NOT NULL,
	"area" text DEFAULT '' NOT NULL,
	"category" text DEFAULT '' NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "wants_errand_id_unique" UNIQUE("errand_id")
);
--> statement-breakpoint
CREATE TABLE "peer_blocks" (
	"user_id" uuid NOT NULL,
	"blocked_user_id" uuid NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "peer_blocks_user_id_blocked_user_id_pk" PRIMARY KEY("user_id","blocked_user_id")
);
--> statement-breakpoint
CREATE TABLE "peer_lines" (
	"id" uuid PRIMARY KEY NOT NULL,
	"thread_id" uuid NOT NULL,
	"from_errand_id" uuid,
	"role" text NOT NULL,
	"text" text NOT NULL,
	"filtered" boolean DEFAULT false NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "peer_threads" (
	"id" uuid PRIMARY KEY NOT NULL,
	"template" text NOT NULL,
	"ref_id" text NOT NULL,
	"errand_ids" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "peer_threads_template_ref_uniq" UNIQUE("template","ref_id")
);
--> statement-breakpoint
ALTER TABLE "deal_disputes" ADD CONSTRAINT "deal_disputes_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_listing_id_listings_id_fk" FOREIGN KEY ("listing_id") REFERENCES "public"."listings"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "deals" ADD CONSTRAINT "deals_want_id_wants_id_fk" FOREIGN KEY ("want_id") REFERENCES "public"."wants"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ratings" ADD CONSTRAINT "ratings_deal_id_deals_id_fk" FOREIGN KEY ("deal_id") REFERENCES "public"."deals"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "peer_blocks" ADD CONSTRAINT "peer_blocks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "peer_blocks" ADD CONSTRAINT "peer_blocks_blocked_user_id_users_id_fk" FOREIGN KEY ("blocked_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "peer_lines" ADD CONSTRAINT "peer_lines_thread_id_peer_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."peer_threads"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "deals_listing_open_uniq" ON "deals" USING btree ("listing_id") WHERE status not in ('failed', 'released', 'refunded');--> statement-breakpoint
CREATE UNIQUE INDEX "deals_want_open_uniq" ON "deals" USING btree ("want_id") WHERE status not in ('failed', 'released', 'refunded');--> statement-breakpoint
CREATE INDEX "deals_seller_errand_idx" ON "deals" USING btree ("seller_errand_id");--> statement-breakpoint
CREATE INDEX "deals_buyer_errand_idx" ON "deals" USING btree ("buyer_errand_id");--> statement-breakpoint
CREATE INDEX "listings_status_idx" ON "listings" USING btree ("status","created_at");--> statement-breakpoint
CREATE INDEX "wants_status_idx" ON "wants" USING btree ("status","created_at");