ALTER TABLE "projects" ADD COLUMN "archived_by" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "archived_at" timestamp;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_archived_by_user_id_fk" FOREIGN KEY ("archived_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "projects_archived_at_idx" ON "projects" USING btree ("archived_at");--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_archived_complete_chk" CHECK (("projects"."archived_by" IS NULL) = ("projects"."archived_at" IS NULL));