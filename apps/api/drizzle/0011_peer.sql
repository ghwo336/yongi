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
ALTER TABLE "peer_blocks" ADD CONSTRAINT "peer_blocks_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "peer_blocks" ADD CONSTRAINT "peer_blocks_blocked_user_id_users_id_fk" FOREIGN KEY ("blocked_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "peer_lines" ADD CONSTRAINT "peer_lines_thread_id_peer_threads_id_fk" FOREIGN KEY ("thread_id") REFERENCES "public"."peer_threads"("id") ON DELETE no action ON UPDATE no action;