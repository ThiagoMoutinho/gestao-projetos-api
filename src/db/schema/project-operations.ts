import { relations, sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import { user } from "./auth-schema";
import { projects } from "./projects";

export const projectOperationalEpisodeKindEnum = pgEnum("project_operational_episode_kind", [
  "PAUSA",
  "PARALISACAO",
]);

/**
 * Ciclo de vida do episódio.
 * SOLICITADA: pausa aguardando autorização (não altera prazos).
 * ATIVA: efetivada (pausa congela; paralisação mantém prazo correndo).
 * AGUARDANDO_REVISAO: data de revisão da pausa venceu — exige prorrogar, retomar ou escalar.
 * ENCERRADA / REJEITADA / CANCELADA: histórico imutável.
 */
export const projectOperationalEpisodeStatusEnum = pgEnum("project_operational_episode_status", [
  "SOLICITADA",
  "ATIVA",
  "AGUARDANDO_REVISAO",
  "ENCERRADA",
  "REJEITADA",
  "CANCELADA",
]);

/**
 * Episódios de pausa ou paralisação. Múltiplos por projeto; histórico nunca sobrescrito.
 * Pausa exige previsão de retomada e data de revisão — nenhum projeto fica pausado sem revisão.
 */
export const projectOperationalEpisodes = pgTable(
  "project_operational_episodes",
  {
    id: text("id").primaryKey(),
    projectId: text("project_id")
      .notNull()
      .references(() => projects.id, { onDelete: "cascade" }),
    kind: projectOperationalEpisodeKindEnum("kind").notNull(),
    status: projectOperationalEpisodeStatusEnum("status").notNull(),
    reasonCode: text("reason_code").notNull(),
    /** Snapshot do rótulo no momento do registro (histórico independente de alteração no catálogo). */
    reasonLabel: text("reason_label"),
    justification: text("justification").notNull(),
    institutionalImpact: text("institutional_impact"),
    scheduleImpact: text("schedule_impact"),
    /** Início pretendido (solicitação) ou efetivo quando ATIVA. */
    plannedStartAt: timestamp("planned_start_at"),
    actualStartAt: timestamp("actual_start_at"),
    /** Obrigatório em PAUSA: previsão de retomada. */
    plannedResumeAt: timestamp("planned_resume_at"),
    /** Obrigatório em PAUSA: data em que o PMO deve revisar a suspensão. */
    reviewAt: timestamp("review_at"),
    actualEndAt: timestamp("actual_end_at"),
    /** Atraso acumulado (dias) no instante em que a pausa foi efetivada — preservado. */
    frozenDelayDaysSnapshot: integer("frozen_delay_days_snapshot"),
    /** Dias congelados neste episódio de pausa (preenchido na retomada). */
    frozenDurationDays: integer("frozen_duration_days"),
    resolutionOwnerId: text("resolution_owner_id").references(() => user.id),
    /**
     * Tipo institucional do responsável pela resolução (paralisação/impedimento).
     * Nullable em episódios legados anteriores à tarefa 132.
     */
    resolutionOwnerKind: text("resolution_owner_kind"),
    /** Nome livre quando o responsável não está no cadastro do projeto. */
    resolutionOwnerLabel: text("resolution_owner_label"),
    remedies: text("remedies"),
    dependencies: text("dependencies"),
    resolutionNote: text("resolution_note"),
    requestedBy: text("requested_by")
      .notNull()
      .references(() => user.id),
    reviewedBy: text("reviewed_by").references(() => user.id),
    reviewedAt: timestamp("reviewed_at"),
    decisionNote: text("decision_note"),
    escalatedTo: text("escalated_to").references(() => user.id),
    escalatedAt: timestamp("escalated_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at")
      .defaultNow()
      .$onUpdate(() => new Date())
      .notNull(),
  },
  (table) => [
    index("project_operational_episodes_project_idx").on(table.projectId),
    index("project_operational_episodes_status_idx").on(table.status),
    index("project_operational_episodes_review_idx").on(table.reviewAt),
    uniqueIndex("project_operational_episodes_one_open_per_project_uidx")
      .on(table.projectId)
      .where(sql`${table.status} IN ('SOLICITADA', 'ATIVA', 'AGUARDANDO_REVISAO')`),
    check(
      "project_operational_episodes_pause_review_chk",
      sql`${table.kind} <> 'PAUSA' OR ${table.status} IN ('REJEITADA', 'CANCELADA') OR (${table.plannedResumeAt} IS NOT NULL AND ${table.reviewAt} IS NOT NULL)`,
    ),
    check(
      "project_operational_episodes_justification_chk",
      sql`char_length(trim(${table.justification})) >= 10`,
    ),
  ],
);

export const projectOperationalEpisodesRelations = relations(projectOperationalEpisodes, ({ one }) => ({
  project: one(projects, {
    fields: [projectOperationalEpisodes.projectId],
    references: [projects.id],
  }),
  requester: one(user, {
    fields: [projectOperationalEpisodes.requestedBy],
    references: [user.id],
  }),
}));
