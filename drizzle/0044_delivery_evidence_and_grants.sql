-- Tarefa 137: catálogo DELIVERY_EVIDENCE_KIND + auditoria de grants nominais.

INSERT INTO "configuration_groups" ("id", "code", "label", "description", "is_active") VALUES
  (
    'cfggrp_delivery_evidence',
    'DELIVERY_EVIDENCE_KIND',
    'Tipos de evidência (conformidade de entrega)',
    'Classificação de evidências da conformidade de entrega. Validadores HTTPS/GitLab permanecem no código.',
    true
  )
ON CONFLICT DO NOTHING;
--> statement-breakpoint

-- Metadados documentam o validador técnico (imutável pela UI estrutural); códigos novos exigem alteração no código.
INSERT INTO "configuration_options" ("id", "group_id", "code", "label", "sort_order", "is_active", "metadata") VALUES
  ('cfgopt_deliv_01', 'cfggrp_delivery_evidence', 'SHAREPOINT', 'Link do SharePoint', 10, true, '{"validator":"https_url"}'),
  ('cfgopt_deliv_02', 'cfggrp_delivery_evidence', 'GITLAB_TAG', 'Tag do GitLab', 20, true, '{"validator":"gitlab_ref_or_https"}'),
  ('cfgopt_deliv_03', 'cfggrp_delivery_evidence', 'GITLAB_RELEASE', 'Release do GitLab', 30, true, '{"validator":"gitlab_ref_or_https"}'),
  ('cfgopt_deliv_04', 'cfggrp_delivery_evidence', 'OUTRO', 'Outro link', 90, true, '{"validator":"http_url","isOther":true}')
ON CONFLICT DO NOTHING;
--> statement-breakpoint

CREATE TABLE IF NOT EXISTS "admin_capability_grant_changes" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"capability" text NOT NULL,
	"actor_id" text NOT NULL,
	"action" text NOT NULL,
	"reason" text NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "admin_capability_grant_changes" ADD CONSTRAINT "admin_capability_grant_changes_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "admin_capability_grant_changes" ADD CONSTRAINT "admin_capability_grant_changes_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "admin_capability_grant_changes_user_idx" ON "admin_capability_grant_changes" USING btree ("user_id","created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "admin_capability_grant_changes_actor_idx" ON "admin_capability_grant_changes" USING btree ("actor_id","created_at");
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "admin_capability_grant_changes" ADD CONSTRAINT "admin_capability_grant_changes_action_chk" CHECK ("action" IN ('GRANT','REVOKE'));
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "admin_capability_grant_changes" ADD CONSTRAINT "admin_capability_grant_changes_capability_chk" CHECK ("capability" IN (
  'VIEW_ADMIN_AREA','MANAGE_USERS','MANAGE_CALENDAR','MANAGE_NOTIFICATIONS',
  'VIEW_CONFIGURATION','MANAGE_CONFIGURATION','VIEW_CONFIGURATION_AUDIT'
 ));
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "admin_capability_grant_changes" ADD CONSTRAINT "admin_capability_grant_changes_reason_chk" CHECK (length(btrim("reason")) > 0);
EXCEPTION WHEN duplicate_object THEN null; END $$;
