-- Capacidades nominais de plataforma + catálogo genérico de configuração (tarefa 134).

CREATE TABLE IF NOT EXISTS "admin_capability_grants" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"capability" text NOT NULL,
	"granted_by" text NOT NULL,
	"granted_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "configuration_groups" (
	"id" text PRIMARY KEY NOT NULL,
	"code" text NOT NULL,
	"label" text NOT NULL,
	"description" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "configuration_options" (
	"id" text PRIMARY KEY NOT NULL,
	"group_id" text NOT NULL,
	"code" text NOT NULL,
	"label" text NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"metadata" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"updated_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "configuration_option_changes" (
	"id" text PRIMARY KEY NOT NULL,
	"option_id" text NOT NULL,
	"group_code" text NOT NULL,
	"option_code" text NOT NULL,
	"actor_id" text NOT NULL,
	"action" text NOT NULL,
	"before" jsonb,
	"after" jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "admin_capability_grants" ADD CONSTRAINT "admin_capability_grants_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "admin_capability_grants" ADD CONSTRAINT "admin_capability_grants_granted_by_user_id_fk" FOREIGN KEY ("granted_by") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "configuration_options" ADD CONSTRAINT "configuration_options_group_id_configuration_groups_id_fk" FOREIGN KEY ("group_id") REFERENCES "public"."configuration_groups"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "configuration_option_changes" ADD CONSTRAINT "configuration_option_changes_actor_id_user_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."user"("id") ON DELETE restrict ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "admin_capability_grants_user_cap_uidx" ON "admin_capability_grants" USING btree ("user_id","capability");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "admin_capability_grants_user_idx" ON "admin_capability_grants" USING btree ("user_id");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "configuration_groups_code_uidx" ON "configuration_groups" USING btree ("code");
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "configuration_options_group_code_uidx" ON "configuration_options" USING btree ("group_id","code");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "configuration_options_group_active_idx" ON "configuration_options" USING btree ("group_id","is_active","sort_order");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "configuration_option_changes_option_idx" ON "configuration_option_changes" USING btree ("option_id","created_at");
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "configuration_option_changes_group_idx" ON "configuration_option_changes" USING btree ("group_code","created_at");
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "admin_capability_grants" ADD CONSTRAINT "admin_capability_grants_capability_chk" CHECK ("capability" IN (
  'VIEW_ADMIN_AREA','MANAGE_USERS','MANAGE_CALENDAR','MANAGE_NOTIFICATIONS',
  'VIEW_CONFIGURATION','MANAGE_CONFIGURATION','VIEW_CONFIGURATION_AUDIT'
 ));
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "configuration_groups" ADD CONSTRAINT "configuration_groups_code_chk" CHECK (length(btrim("code")) > 0);
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "configuration_groups" ADD CONSTRAINT "configuration_groups_label_chk" CHECK (length(btrim("label")) > 0);
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "configuration_options" ADD CONSTRAINT "configuration_options_code_chk" CHECK (length(btrim("code")) > 0);
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "configuration_options" ADD CONSTRAINT "configuration_options_label_chk" CHECK (length(btrim("label")) > 0);
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "configuration_option_changes" ADD CONSTRAINT "configuration_option_changes_action_chk" CHECK ("action" IN ('CREATE','UPDATE','ACTIVATE','DEACTIVATE'));
EXCEPTION WHEN duplicate_object THEN null; END $$;
--> statement-breakpoint

-- Bootstrap: concede o pacote de plataforma a todos os ADMIN existentes (auditável; granted_by = próprio usuário).
INSERT INTO "admin_capability_grants" ("id", "user_id", "capability", "granted_by", "granted_at")
SELECT
  md5(u.id || ':' || c.capability),
  u.id,
  c.capability,
  u.id,
  now()
FROM "user" u
CROSS JOIN (VALUES
  ('VIEW_ADMIN_AREA'),
  ('MANAGE_USERS'),
  ('MANAGE_CALENDAR'),
  ('MANAGE_NOTIFICATIONS'),
  ('VIEW_CONFIGURATION'),
  ('MANAGE_CONFIGURATION'),
  ('VIEW_CONFIGURATION_AUDIT')
) AS c(capability)
WHERE u.role = 'ADMIN'
ON CONFLICT DO NOTHING;
--> statement-breakpoint

-- Seed dos grupos de catálogo.
INSERT INTO "configuration_groups" ("id", "code", "label", "description", "is_active") VALUES
  ('cfggrp_pause', 'OPERATIONAL_PAUSE_REASON', 'Motivos de pausa', 'Motivos exibidos ao registrar pausa operacional do projeto.', true),
  ('cfggrp_paralysis', 'OPERATIONAL_PARALYSIS_REASON', 'Motivos de paralisação', 'Motivos exibidos ao registrar paralisação/impedimento.', true),
  ('cfggrp_archive', 'PROJECT_ARCHIVE_REASON', 'Motivos de arquivamento', 'Motivos padronizados ao arquivar projeto.', true),
  ('cfggrp_eap_evidence', 'EAP_EVIDENCE_KIND', 'Tipos de evidência (EAP)', 'Classificação de evidências da EAP. GLPI_TICKET é protegido no código.', true),
  ('cfggrp_owner_kind', 'RESOLUTION_OWNER_KIND', 'Tipos de responsável pela resolução', 'Rótulos administráveis; elegibilidade permanece regra estrutural no código.', true)
ON CONFLICT DO NOTHING;
--> statement-breakpoint

INSERT INTO "configuration_options" ("id", "group_id", "code", "label", "sort_order", "is_active", "metadata") VALUES
  -- Pausa
  ('cfgopt_pause_01', 'cfggrp_pause', 'DEPENDENCIA_EXTERNA', 'Dependência externa', 10, true, '{}'),
  ('cfgopt_pause_02', 'cfggrp_pause', 'AGUARDANDO_ENTREGA_FORNECEDOR', 'Aguardando entrega do fornecedor', 20, true, '{}'),
  ('cfgopt_pause_03', 'cfggrp_pause', 'AGUARDANDO_VALIDACAO_AREA', 'Aguardando validação da área responsável', 30, true, '{}'),
  ('cfgopt_pause_04', 'cfggrp_pause', 'AGUARDANDO_DECISAO_INSTITUCIONAL', 'Aguardando decisão institucional', 40, true, '{}'),
  ('cfgopt_pause_05', 'cfggrp_pause', 'INDISPONIBILIDADE_INFRAESTRUTURA', 'Indisponibilidade de infraestrutura', 50, true, '{}'),
  ('cfgopt_pause_06', 'cfggrp_pause', 'AJUSTE_PLANEJAMENTO', 'Ajuste de planejamento', 60, true, '{}'),
  ('cfgopt_pause_07', 'cfggrp_pause', 'OUTRO', 'Outro', 90, true, '{"isOther":true}'),
  -- Paralisação
  ('cfgopt_para_01', 'cfggrp_paralysis', 'DEPENDENCIA_EXTERNA', 'Dependência externa', 10, true, '{}'),
  ('cfgopt_para_02', 'cfggrp_paralysis', 'AGUARDANDO_ENTREGA_FORNECEDOR', 'Aguardando entrega do fornecedor', 20, true, '{}'),
  ('cfgopt_para_03', 'cfggrp_paralysis', 'AGUARDANDO_INTEGRACAO_API', 'Aguardando integração/API', 25, true, '{}'),
  ('cfgopt_para_04', 'cfggrp_paralysis', 'AGUARDANDO_VALIDACAO_AREA', 'Aguardando validação da área responsável', 30, true, '{}'),
  ('cfgopt_para_05', 'cfggrp_paralysis', 'AGUARDANDO_DECISAO_INSTITUCIONAL', 'Aguardando decisão institucional', 40, true, '{}'),
  ('cfgopt_para_06', 'cfggrp_paralysis', 'INDISPONIBILIDADE_INFRAESTRUTURA', 'Indisponibilidade de infraestrutura', 50, true, '{}'),
  ('cfgopt_para_07', 'cfggrp_paralysis', 'IMPEDIMENTO_TECNICO', 'Impedimento técnico', 60, true, '{}'),
  ('cfgopt_para_08', 'cfggrp_paralysis', 'OUTRO', 'Outro', 90, true, '{"isOther":true}'),
  -- Arquivamento
  ('cfgopt_arch_01', 'cfggrp_archive', 'CONCLUIDO_ADMINISTRATIVAMENTE', 'Concluído administrativamente', 10, true, '{}'),
  ('cfgopt_arch_02', 'cfggrp_archive', 'CANCELADO_DECISAO_INSTITUCIONAL', 'Cancelado por decisão institucional', 20, true, '{}'),
  ('cfgopt_arch_03', 'cfggrp_archive', 'DESCONTINUADO', 'Descontinuado', 30, true, '{}'),
  ('cfgopt_arch_04', 'cfggrp_archive', 'SUBSTITUIDO_POR_OUTRA_INICIATIVA', 'Substituído por outra iniciativa', 40, true, '{}'),
  ('cfgopt_arch_05', 'cfggrp_archive', 'OUTRO', 'Outro motivo', 90, true, '{"isOther":true}'),
  -- Evidências EAP (GLPI protegido)
  ('cfgopt_evid_01', 'cfggrp_eap_evidence', 'DOCUMENT', 'Documento', 10, true, '{}'),
  ('cfgopt_evid_02', 'cfggrp_eap_evidence', 'MINUTES', 'Ata', 20, true, '{}'),
  ('cfgopt_evid_03', 'cfggrp_eap_evidence', 'REPORT', 'Relatório', 30, true, '{}'),
  ('cfgopt_evid_04', 'cfggrp_eap_evidence', 'GLPI_TICKET', 'Chamado GLPI', 40, true, '{"protected":true,"requiresGlpiTicket":true}'),
  ('cfgopt_evid_05', 'cfggrp_eap_evidence', 'OTHER', 'Outros', 90, true, '{"isOther":true}'),
  -- Tipos de responsável (elegibilidade = regra C no código)
  ('cfgopt_own_01', 'cfggrp_owner_kind', 'FORNECEDOR', 'Fornecedor', 10, true, '{"eligibilityRule":"projectRole_FORNECEDOR_and_globalRole_FORNECEDOR"}'),
  ('cfgopt_own_02', 'cfggrp_owner_kind', 'SETOR_IGEPPS', 'Setor interno do IGEPPS', 20, true, '{"eligibilityRule":"internal_project_and_global_roles"}'),
  ('cfgopt_own_03', 'cfggrp_owner_kind', 'INSTITUICAO_EXTERNA', 'Instituição externa', 30, true, '{"eligibilityRule":"free_text"}'),
  ('cfgopt_own_04', 'cfggrp_owner_kind', 'UNIDADE_EXTERNA', 'Unidade externa', 40, true, '{"eligibilityRule":"free_text"}')
ON CONFLICT DO NOTHING;
