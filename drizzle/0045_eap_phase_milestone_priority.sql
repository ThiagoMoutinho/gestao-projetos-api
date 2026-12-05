-- Prioridade compartilhada (enum eap_task_priority) em fases e marcos da EAP.
-- Registros existentes recebem NORMAL pelo DEFAULT.

ALTER TABLE "eap_phases" ADD COLUMN "priority" "eap_task_priority" DEFAULT 'NORMAL' NOT NULL;
--> statement-breakpoint
ALTER TABLE "eap_milestones" ADD COLUMN "priority" "eap_task_priority" DEFAULT 'NORMAL' NOT NULL;
