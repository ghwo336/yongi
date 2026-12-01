CREATE TABLE "pouchi_accounts" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"wallet_id" text NOT NULL,
	"wallet_address" text NOT NULL,
	"tenant_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "pouchi_accounts_wallet_address_unique" UNIQUE("wallet_address")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY NOT NULL,
	"display_name" text NOT NULL,
	"yongi_name" text,
	"species" text,
	"phone_e164_enc" text,
	"server_paused" boolean DEFAULT false NOT NULL,
	"verify_deferred" boolean DEFAULT false NOT NULL,
	"wake_deferred" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "pouchi_accounts" ADD CONSTRAINT "pouchi_accounts_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;