CREATE TYPE "public"."project_operational_state" AS ENUM('NORMAL', 'PAUSADO', 'PARALISADO');--> statement-breakpoint
CREATE TYPE "public"."project_operational_episode_kind" AS ENUM('PAUSA', 'PARALISACAO');--> statement-breakpoint
CREATE TYPE "public"."project_operational_episode_status" AS ENUM('SOLICITADA', 'ATIVA', 'AGUARDANDO_REVISAO', 'ENCERRADA', 'REJEITADA', 'CANCELADA');--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN "operational_state" "project_operational_state" DEFAULT 'NORMAL' NOT NULL;--> statement-breakpoint
UPDATE "projects" SET "operational_state" = 'PAUSADO' WHERE "status" = 'SUSPENSO';--> statement-breakpoint
CREATE TABLE "project_operational_episodes" (
	"id" text PRIMARY KEY NOT NULL,
	"project_id" text NOT NULL,
	"kind" "project_operational_episode_kind" NOT NULL,
	"status" "project_operational_episode_status" NOT NULL,
	"reason_code" text NOT NULL,
	"justification" text NOT NULL,
	"institutional_impact" text,
	"schedule_impact" text,
	"planned_start_at" timestamp,
	"actual_start_at" timestamp,
	"planned_resume_at" timestamp,
	"review_at" timestamp,
	"actual_end_at" timestamp,
	"frozen_delay_days_snapshot" integer,
	"frozen_duration_days" integer,
	"resolution_owner_id" text,
	"remedies" text,
	"dependencies" text,
	"resolution_note" text,
	"requested_by" text NOT NULL,
	"reviewed_by" text,
	"reviewed_at" timestamp,
	"decision_note" text,
	"escalated_to" text,
	"escalated_at" timestamp,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "project_operational_episodes" ADD CONSTRAINT "project_operational_episodes_project_id_projects_id_fk" FOREIGN KEY ("project_id") REFERENCES "public"."projects"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_operational_episodes" ADD CONSTRAINT "project_operational_episodes_resolution_owner_id_user_id_fk" FOREIGN KEY ("resolution_owner_id") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_operational_episodes" ADD CONSTRAINT "project_operational_episodes_requested_by_user_id_fk" FOREIGN KEY ("requested_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_operational_episodes" ADD CONSTRAINT "project_operational_episodes_reviewed_by_user_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "project_operational_episodes" ADD CONSTRAINT "project_operational_episodes_escalated_to_user_id_fk" FOREIGN KEY ("escalated_to") REFERENCES "public"."user"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "project_operational_episodes_project_idx" ON "project_operational_episodes" USING btree ("project_id");--> statement-breakpoint
CREATE INDEX "project_operational_episodes_status_idx" ON "project_operational_episodes" USING btree ("status");--> statement-breakpoint
CREATE INDEX "project_operational_episodes_review_idx" ON "project_operational_episodes" USING btree ("review_at");--> statement-breakpoint
CREATE UNIQUE INDEX "project_operational_episodes_one_open_per_project_uidx" ON "project_operational_episodes" USING btree ("project_id") WHERE "status" IN ('SOLICITADA', 'ATIVA', 'AGUARDANDO_REVISAO');--> statement-breakpoint
ALTER TABLE "project_operational_episodes" ADD CONSTRAINT "project_operational_episodes_pause_review_chk" CHECK ("kind" <> 'PAUSA' OR "status" IN ('REJEITADA', 'CANCELADA') OR ("planned_resume_at" IS NOT NULL AND "review_at" IS NOT NULL));--> statement-breakpoint
ALTER TABLE "project_operational_episodes" ADD CONSTRAINT "project_operational_episodes_justification_chk" CHECK (char_length(trim("justification")) >= 10);
