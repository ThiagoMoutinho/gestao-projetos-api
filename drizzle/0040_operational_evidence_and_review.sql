ALTER TABLE "eap_evidences" ADD COLUMN "operational_episode_id" text;--> statement-breakpoint
ALTER TABLE "eap_evidences" ADD CONSTRAINT "eap_evidences_operational_episode_id_project_operational_episodes_id_fk" FOREIGN KEY ("operational_episode_id") REFERENCES "public"."project_operational_episodes"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "eap_evidences_operational_episode_id_idx" ON "eap_evidences" USING btree ("operational_episode_id");--> statement-breakpoint
ALTER TABLE "eap_evidences" DROP CONSTRAINT "eap_evidences_exactly_one_parent_chk";--> statement-breakpoint
ALTER TABLE "eap_evidences" ADD CONSTRAINT "eap_evidences_exactly_one_parent_chk" CHECK ((
        (CASE WHEN "phase_id" IS NULL THEN 0 ELSE 1 END)
        + (CASE WHEN "task_id" IS NULL THEN 0 ELSE 1 END)
        + (CASE WHEN "milestone_id" IS NULL THEN 0 ELSE 1 END)
        + (CASE WHEN "schedule_request_id" IS NULL THEN 0 ELSE 1 END)
        + (CASE WHEN "project_id" IS NULL THEN 0 ELSE 1 END)
        + (CASE WHEN "project_result_id" IS NULL THEN 0 ELSE 1 END)
        + (CASE WHEN "operational_episode_id" IS NULL THEN 0 ELSE 1 END)
      ) = 1);--> statement-breakpoint
ALTER TABLE "executive_followup_notifications" DROP CONSTRAINT "executive_followup_notifications_kind_chk";--> statement-breakpoint
ALTER TABLE "executive_followup_notifications" ADD CONSTRAINT "executive_followup_notifications_kind_chk" CHECK ("kind" IN ('PREVENTIVE', 'OVERDUE', 'ESCALATION', 'OPERATIONAL'));--> statement-breakpoint
ALTER TABLE "notification_recipient_rules" DROP CONSTRAINT "notification_recipient_rules_kind_chk";--> statement-breakpoint
ALTER TABLE "notification_recipient_rules" ADD CONSTRAINT "notification_recipient_rules_kind_chk" CHECK ("kind" IN ('PREVENTIVE', 'OVERDUE', 'ESCALATION', 'OPERATIONAL'));
