import { z } from "zod";

import { projectOperationalStateSchema } from "../schemas/projects.schema";

export const episodeKindSchema = z.enum(["PAUSA", "PARALISACAO"]);
export const episodeStatusSchema = z.enum([
  "SOLICITADA",
  "ATIVA",
  "AGUARDANDO_REVISAO",
  "ENCERRADA",
  "REJEITADA",
  "CANCELADA",
]);

const justificationSchema = z.string().trim().min(10, "Informe a justificativa (mínimo 10 caracteres).");

export const requestPauseBodySchema = z.object({
  reasonCode: z.string().trim().min(2).max(80),
  justification: justificationSchema,
  plannedStartAt: z.string().datetime().optional(),
  plannedResumeAt: z.string().datetime(),
  reviewAt: z.string().datetime(),
  institutionalImpact: z.string().trim().max(4000).optional(),
  scheduleImpact: z.string().trim().max(4000).optional(),
});

export const decidePauseBodySchema = z.object({
  decision: z.enum(["APPROVE", "REJECT"]),
  decisionNote: z.string().trim().min(3).max(4000).optional(),
  /** Na aprovação, pode ajustar a data efetiva de início. */
  actualStartAt: z.string().datetime().optional(),
});

export const extendPauseBodySchema = z.object({
  plannedResumeAt: z.string().datetime(),
  reviewAt: z.string().datetime(),
  justification: justificationSchema,
});

export const resumePauseBodySchema = z.object({
  justification: justificationSchema,
  actualEndAt: z.string().datetime().optional(),
  continuityNotes: z.string().trim().max(4000).optional(),
});

export const escalatePauseBodySchema = z.object({
  justification: justificationSchema,
  escalatedToUserId: z.string().min(1).optional(),
});

export const resolutionOwnerKindSchema = z.enum([
  "FORNECEDOR",
  "SETOR_IGEPPS",
  "INSTITUICAO_EXTERNA",
  "UNIDADE_EXTERNA",
]);

export const registerParalysisBodySchema = z
  .object({
    reasonCode: z.string().trim().min(2).max(80),
    justification: justificationSchema,
    plannedStartAt: z.string().datetime().optional(),
    plannedResumeAt: z.string().datetime().optional(),
    resolutionOwnerKind: resolutionOwnerKindSchema,
    resolutionOwnerId: z.string().min(1).optional(),
    resolutionOwnerLabel: z.string().trim().min(2).max(200).optional(),
    remedies: z.string().trim().max(4000).optional(),
    dependencies: z.string().trim().max(4000).optional(),
    institutionalImpact: z.string().trim().max(4000).optional(),
  })
  .superRefine((data, ctx) => {
    if (!data.resolutionOwnerId && !data.resolutionOwnerLabel) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Informe o responsável pela resolução (cadastro ou texto).",
        path: ["resolutionOwnerLabel"],
      });
    }
  });

export const resolveParalysisBodySchema = z.object({
  resolutionNote: justificationSchema,
  actualEndAt: z.string().datetime().optional(),
});

export const operationalEpisodeSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  kind: episodeKindSchema,
  status: episodeStatusSchema,
  reasonCode: z.string(),
  /** Snapshot do rótulo no registro; null em episódios legados sem backfill. */
  reasonLabel: z.string().nullable(),
  justification: z.string(),
  institutionalImpact: z.string().nullable(),
  scheduleImpact: z.string().nullable(),
  plannedStartAt: z.string().nullable(),
  actualStartAt: z.string().nullable(),
  plannedResumeAt: z.string().nullable(),
  reviewAt: z.string().nullable(),
  actualEndAt: z.string().nullable(),
  frozenDelayDaysSnapshot: z.number().int().nullable(),
  frozenDurationDays: z.number().int().nullable(),
  resolutionOwnerId: z.string().nullable(),
  resolutionOwnerKind: resolutionOwnerKindSchema.nullable(),
  resolutionOwnerLabel: z.string().nullable(),
  remedies: z.string().nullable(),
  dependencies: z.string().nullable(),
  resolutionNote: z.string().nullable(),
  requestedBy: z.string(),
  reviewedBy: z.string().nullable(),
  reviewedAt: z.string().nullable(),
  decisionNote: z.string().nullable(),
  escalatedTo: z.string().nullable(),
  escalatedAt: z.string().nullable(),
  reviewDue: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const operationalEpisodeListSchema = z.object({
  data: z.array(operationalEpisodeSchema),
  operationalState: projectOperationalStateSchema,
  /**
   * true quando o projeto está PAUSADO/PARALISADO sem episódio aberto
   * (ex.: legado migrado de SUSPENSO) — a UI oferece retomada/restauração.
   */
  orphanOperationalState: z.boolean(),
});

/** Restaura NORMAL quando não há episódio aberto (legado / inconsistência). */
export const restoreOrphanOperationalBodySchema = z.object({
  justification: justificationSchema,
});

export type RequestPauseBody = z.infer<typeof requestPauseBodySchema>;
export type DecidePauseBody = z.infer<typeof decidePauseBodySchema>;
export type ExtendPauseBody = z.infer<typeof extendPauseBodySchema>;
export type ResumePauseBody = z.infer<typeof resumePauseBodySchema>;
export type EscalatePauseBody = z.infer<typeof escalatePauseBodySchema>;
export type RegisterParalysisBody = z.infer<typeof registerParalysisBodySchema>;
export type ResolveParalysisBody = z.infer<typeof resolveParalysisBodySchema>;
export type RestoreOrphanOperationalBody = z.infer<typeof restoreOrphanOperationalBodySchema>;
export type OperationalEpisodeDto = z.infer<typeof operationalEpisodeSchema>;
