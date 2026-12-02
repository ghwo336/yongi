ALTER TABLE "call_lines" ADD COLUMN "seq" integer NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "allowed_numbers_place_ref_uniq" ON "allowed_numbers" USING btree ("place_ref") WHERE "allowed_numbers"."place_ref" is not null;--> statement-breakpoint
CREATE UNIQUE INDEX "call_lines_call_seq_uniq" ON "call_lines" USING btree ("call_id","seq");