-- Prioridade permanece em tarefas e fases; marcos voltam a não ter o campo.

ALTER TABLE "eap_milestones" DROP COLUMN IF EXISTS "priority";
