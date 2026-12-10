-- Naturezas Segurança e Governança para a Conformidade de Entrega. Migração aditiva: nenhuma linha é alterada ou removida.
-- PROCESSOS permanece aceita pelo banco como legado (histórico de modelos e entregas), mas deixa de ser oferecida para novas entregas
-- e edição de modelo (a API recusa na escrita). Os modelos de Segurança e Governança nascem sem revisão: o PMO monta e publica.

ALTER TABLE "delivery_checklist_templates" DROP CONSTRAINT IF EXISTS "delivery_checklist_templates_nature_chk";--> statement-breakpoint
ALTER TABLE "delivery_checklist_templates" ADD CONSTRAINT "delivery_checklist_templates_nature_chk" CHECK ("delivery_checklist_templates"."nature" IN ('SISTEMAS', 'INFRAESTRUTURA', 'SEGURANCA', 'GOVERNANCA', 'PROCESSOS'));--> statement-breakpoint
ALTER TABLE "project_delivery_versions" DROP CONSTRAINT IF EXISTS "project_delivery_versions_nature_chk";--> statement-breakpoint
ALTER TABLE "project_delivery_versions" ADD CONSTRAINT "project_delivery_versions_nature_chk" CHECK ("project_delivery_versions"."nature" IN ('SISTEMAS', 'INFRAESTRUTURA', 'SEGURANCA', 'GOVERNANCA', 'PROCESSOS'));--> statement-breakpoint
INSERT INTO "delivery_checklist_templates" ("id", "nature", "name") VALUES
  ('tpl-seguranca', 'SEGURANCA', 'Segurança'),
  ('tpl-governanca', 'GOVERNANCA', 'Governança');
