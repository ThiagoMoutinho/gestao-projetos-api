ALTER TABLE "projects" ADD COLUMN "archive_reason" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "archive_justification" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "archive_other_description" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "last_restored_by" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "last_restored_at" timestamp;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_last_restored_by_user_id_fk" FOREIGN KEY ("last_restored_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_archive_justification_chk" CHECK ((
        ("projects"."archive_reason" IS NULL AND "projects"."archive_justification" IS NULL AND "projects"."archive_other_description" IS NULL)
        OR (
          "projects"."archive_reason" IS NOT NULL
          AND "projects"."archive_justification" IS NOT NULL
          AND "projects"."archive_reason" IN (
            'CONCLUIDO_ADMINISTRATIVAMENTE',
            'CANCELADO_DECISAO_INSTITUCIONAL',
            'DESCONTINUADO',
            'SUBSTITUIDO_POR_OUTRA_INICIATIVA',
            'OUTRO'
          )
          AND (
            ("projects"."archive_reason" = 'OUTRO' AND "projects"."archive_other_description" IS NOT NULL)
            OR ("projects"."archive_reason" <> 'OUTRO' AND "projects"."archive_other_description" IS NULL)
          )
        )
      ));--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_last_restored_complete_chk" CHECK (("projects"."last_restored_by" IS NULL) = ("projects"."last_restored_at" IS NULL));
