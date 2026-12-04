-- Integridade dos catálogos (tarefa 136): snapshots de rótulo + CHECK de arquivamento sem lista fixa de códigos.

ALTER TABLE "project_operational_episodes" ADD COLUMN IF NOT EXISTS "reason_label" text;--> statement-breakpoint
ALTER TABLE "projects" ADD COLUMN IF NOT EXISTS "archive_reason_label" text;--> statement-breakpoint

-- Backfill de rótulos a partir do catálogo (ativos e inativos).
UPDATE "project_operational_episodes" AS e
SET "reason_label" = o."label"
FROM "configuration_options" AS o
INNER JOIN "configuration_groups" AS g ON g."id" = o."group_id"
WHERE e."reason_label" IS NULL
  AND e."reason_code" = o."code"
  AND (
    (e."kind" = 'PAUSA' AND g."code" = 'OPERATIONAL_PAUSE_REASON')
    OR (e."kind" = 'PARALISACAO' AND g."code" = 'OPERATIONAL_PARALYSIS_REASON')
  );--> statement-breakpoint

UPDATE "projects" AS p
SET "archive_reason_label" = o."label"
FROM "configuration_options" AS o
INNER JOIN "configuration_groups" AS g ON g."id" = o."group_id"
WHERE p."archive_reason_label" IS NULL
  AND p."archive_reason" IS NOT NULL
  AND p."archive_reason" = o."code"
  AND g."code" = 'PROJECT_ARCHIVE_REASON';--> statement-breakpoint

-- Membership de códigos passa a ser validada na API contra o catálogo; CHECK mantém só a forma (nulos / OUTRO).
ALTER TABLE "projects" DROP CONSTRAINT IF EXISTS "projects_archive_justification_chk";--> statement-breakpoint
ALTER TABLE "projects" ADD CONSTRAINT "projects_archive_justification_chk" CHECK ((
        ("projects"."archive_reason" IS NULL AND "projects"."archive_justification" IS NULL AND "projects"."archive_other_description" IS NULL)
        OR (
          "projects"."archive_reason" IS NOT NULL
          AND length(btrim("projects"."archive_reason")) > 0
          AND "projects"."archive_justification" IS NOT NULL
          AND (
            ("projects"."archive_reason" = 'OUTRO' AND "projects"."archive_other_description" IS NOT NULL)
            OR ("projects"."archive_reason" <> 'OUTRO' AND "projects"."archive_other_description" IS NULL)
          )
        )
      ));
