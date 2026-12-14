-- Classificação principal do projeto (Sistemas, Infraestrutura, Segurança, Governança).
-- Aditiva e compatível: nullable, sem backfill. Versões históricas e PROCESSOS permanecem intactos.

ALTER TABLE "projects" ADD COLUMN "classification" text;--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_classification_chk" CHECK (
  "classification" IS NULL OR "classification" IN ('SISTEMAS', 'INFRAESTRUTURA', 'SEGURANCA', 'GOVERNANCA')
);--> statement-breakpoint
ALTER TYPE "public"."eap_audit_action" ADD VALUE 'CLASSIFICATION_CHANGE';
