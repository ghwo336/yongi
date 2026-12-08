CREATE TABLE "chat_photos" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" uuid NOT NULL,
	"object_key" text NOT NULL,
	"w" integer NOT NULL,
	"h" integer NOT NULL,
	"message_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE INDEX "chat_photos_user_created_idx" ON "chat_photos" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE INDEX "chat_photos_expires_idx" ON "chat_photos" USING btree ("expires_at");--> statement-breakpoint
CREATE INDEX "chat_photos_message_idx" ON "chat_photos" USING btree ("message_id");