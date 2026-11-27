-- Papel institucional de patrocinador do projeto (responsável principal no cartão Equipe / preenchimento do Planejamento).
ALTER TYPE "public"."project_member_role" ADD VALUE IF NOT EXISTS 'PATROCINADOR';--> statement-breakpoint
-- Funções do catálogo com o mesmo nome passam a conflitar com o papel fixo: desativa as ativas (vínculos OBSERVADOR existentes mantêm o rótulo legado).
UPDATE "project_member_functions"
SET "is_active" = false
WHERE "name_key" = 'patrocinador' AND "is_active" = true;
