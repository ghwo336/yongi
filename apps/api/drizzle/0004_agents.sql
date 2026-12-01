CREATE TABLE "agents" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"wallet_address" text NOT NULL,
	"agent_ids" text[] DEFAULT '{}'::text[] NOT NULL,
	"bound_router" boolean DEFAULT false NOT NULL,
	"limit_set" boolean DEFAULT false NOT NULL,
	"paused" boolean DEFAULT false NOT NULL,
	"species" text
);
--> statement-breakpoint
ALTER TABLE "agents" ADD CONSTRAINT "agents_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;