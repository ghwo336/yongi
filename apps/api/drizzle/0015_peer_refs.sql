CREATE TABLE "peer_refs" (
	"ref" text PRIMARY KEY NOT NULL,
	"viewer_user_id" uuid NOT NULL,
	"peer_user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "peer_refs" ADD CONSTRAINT "peer_refs_viewer_user_id_users_id_fk" FOREIGN KEY ("viewer_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "peer_refs" ADD CONSTRAINT "peer_refs_peer_user_id_users_id_fk" FOREIGN KEY ("peer_user_id") REFERENCES "public"."users"("id") ON DELETE no action ON UPDATE no action;