import { z } from "zod";

import { errorResponseSchema } from "../../../lib/http-error";

export const projectStatusSchema = z.enum([
  "NAO_INICIADO",
  "EM_EXECUCAO",
  "EM_ATENCAO",
  "CRITICO",
  "EM_VALIDACAO",
  "CONCLUIDO",
  "SUSPENSO",
]);

/**
 * Classificação principal do projeto (modelo de checklist). Distinta de área solicitante e setores beneficiados.
 * PROCESSOS não entra aqui: permanece só no histórico de versões/modelos.
 */
export const projectClassificationSchema = z.enum(["SISTEMAS", "INFRAESTRUTURA", "SEGURANCA", "GOVERNANCA"]);
export type ProjectClassification = z.infer<typeof projectClassificationSchema>;

export const projectOperationalStateSchema = z.enum(["NORMAL", "PAUSADO", "PARALISADO"]);
export type ProjectOperationalState = z.infer<typeof projectOperationalStateSchema>;

export const projectMemberRoleSchema = z.enum([
  "DONO_PROJETO",
  "GESTOR",
  "PATROCINADOR",
  "PO",
  "DESENVOLVEDOR",
  "RESPONSAVEL_TECNICO",
  "FORNECEDOR",
  "OBSERVADOR",
]);

export type ProjectStatus = z.infer<typeof projectStatusSchema>;
export type ProjectMemberRole = z.infer<typeof projectMemberRoleSchema>;

export const projectIdParamsSchema = z.object({
  id: z.string().min(1),
});

export const projectMemberParamsSchema = z.object({
  id: z.string().min(1),
  memberId: z.string().min(1),
});

export const createProjectBodySchema = z.object({
  name: z.string().trim().min(1).max(255),
  description: z.string().trim().max(4000).nullable().optional(),
  glpiTicketId: z.string().trim().max(50).nullable().optional(),
  classification: projectClassificationSchema.nullable().optional().describe("Classificação do projeto (modelo de checklist)."),
  ownerId: z.string().min(1).optional(),
  status: projectStatusSchema.optional(),
});

export const updateProjectBodySchema = z
  .object({
    name: z.string().trim().min(1).max(255).optional(),
    description: z.string().trim().max(4000).nullable().optional(),
    glpiTicketId: z.string().trim().max(50).nullable().optional(),
    pmoGlpiTicketId: z.string().trim().max(50).nullable().optional(),
    classification: projectClassificationSchema
      .nullable()
      .optional()
      .describe("Classificação do projeto. Somente ADMIN e PMO podem alterar."),
    ownerId: z.string().min(1).optional(),
    status: projectStatusSchema.optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: "Informe ao menos um campo para atualizar.",
  });

export const addProjectMemberBodySchema = z.object({
  userId: z.string().min(1),
  role: projectMemberRoleSchema,
  functionId: z.string().min(1).nullable().optional().describe("Função do catálogo (só com o acesso de Observador)."),
});

export const updateProjectMemberBodySchema = z.object({
  role: projectMemberRoleSchema,
  functionId: z.string().min(1).nullable().optional().describe("Função do catálogo; omitida, mantém a atual quando o acesso continua Observador."),
});

/**
 * Código estável do motivo de arquivamento (catálogo PROJECT_ARCHIVE_REASON).
 * Membership e atividade são validados no use case — não há mais enum fechado aqui.
 */
export const projectArchiveReasonSchema = z.string().trim().min(2).max(80);

export type ProjectArchiveReason = z.infer<typeof projectArchiveReasonSchema>;

/**
 * Body do arquivamento: motivo e justificativa detalhada obrigatórios.
 * Com código OUTRO (estrutural), a descrição específica também é obrigatória no schema;
 * demais regras de catálogo ficam no use case.
 */
export const archiveProjectBodySchema = z
  .object({
    reason: projectArchiveReasonSchema,
    justification: z
      .string()
      .trim()
      .min(10, "Informe a justificativa detalhada (mínimo 10 caracteres).")
      .max(2000),
    otherDescription: z.string().trim().min(3).max(500).optional(),
  })
  .superRefine((value, ctx) => {
    if (value.reason === "OUTRO") {
      if (!value.otherDescription || value.otherDescription.length < 3) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "Descreva o motivo específico quando selecionar Outro motivo.",
          path: ["otherDescription"],
        });
      }
      return;
    }
    if (value.otherDescription) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "A descrição específica só se aplica a Outro motivo.",
        path: ["otherDescription"],
      });
    }
  });

export type ArchiveProjectBody = z.infer<typeof archiveProjectBodySchema>;

export const userSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  email: z.string(),
  role: z.string(),
});

export const projectSchema = z.object({
  id: z.string(),
  name: z.string(),
  description: z.string().nullable(),
  glpiTicketId: z.string().nullable(),
  pmoGlpiTicketId: z.string().nullable(),
  classification: projectClassificationSchema
    .nullable()
    .describe("Classificação do projeto para o modelo de checklist; null se ainda não definida."),
  ownerId: z.string(),
  status: projectStatusSchema,
  operationalState: projectOperationalStateSchema.describe(
    "Estado operacional (NORMAL / PAUSADO / PARALISADO), independente da saúde/prazo.",
  ),
  baselineStartAt: z.string().nullable().describe("Início do planejamento original."),
  baselineEndAt: z.string().nullable().describe("Término do planejamento original."),
  plannedStartAt: z.string().nullable().describe("Início planejado vigente."),
  plannedEndAt: z.string().nullable().describe("Término planejado vigente."),
  archivedAt: z.string().nullable().describe("Quando o projeto foi arquivado; null se está na lista ativa."),
  archivedBy: z.string().nullable().describe("Id do usuário que arquivou; null se não arquivado."),
  archivedByUser: userSummarySchema
    .nullable()
    .describe("Dados do usuário de archived_by; null se não arquivado ou usuário inexistente."),
  archiveReason: projectArchiveReasonSchema
    .nullable()
    .describe("Código do motivo (catálogo); null em arquivamentos anteriores à obrigatoriedade."),
  archiveReasonLabel: z
    .string()
    .nullable()
    .describe("Snapshot do rótulo no arquivamento; null no legado sem backfill."),
  archiveJustification: z
    .string()
    .nullable()
    .describe("Justificativa detalhada; null no legado sem inventar texto."),
  archiveOtherDescription: z
    .string()
    .nullable()
    .describe("Descrição específica quando o motivo é Outro; null nos demais casos e no legado."),
  lastRestoredAt: z.string().nullable().describe("Quando o projeto foi restaurado pela última vez."),
  lastRestoredBy: z.string().nullable().describe("Usuário que restaurou pela última vez."),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const projectArchiveResponseSchema = z.object({
  projectId: z.string(),
  archivedAt: z.string(),
  archivedBy: z.string(),
  archiveReason: projectArchiveReasonSchema,
  archiveReasonLabel: z.string(),
  archiveJustification: z.string(),
  archiveOtherDescription: z.string().nullable(),
});

export const projectListItemSchema = projectSchema.extend({
  isOwner: z.boolean(),
  roles: z.array(projectMemberRoleSchema),
});

export const projectDetailSchema = projectSchema.extend({
  owner: userSummarySchema,
  isOwner: z.boolean(),
  roles: z.array(projectMemberRoleSchema),
});

export const projectMemberSchema = z.object({
  id: z.string(),
  projectId: z.string(),
  userId: z.string(),
  role: projectMemberRoleSchema,
  function: z.object({ id: z.string(), name: z.string() }).nullable(),
  createdAt: z.string(),
  user: userSummarySchema,
});

export const projectListResponseSchema = z.object({
  data: z.array(projectListItemSchema),
});

export const projectDetailResponseSchema = projectDetailSchema;

export const projectMemberListResponseSchema = z.object({
  data: z.array(projectMemberSchema),
});

/** Usuário ativo que pode ser vinculado à equipe (sem dados sensíveis). */
export const memberCandidateListResponseSchema = z.object({
  data: z.array(
    z.object({
      id: z.string(),
      name: z.string(),
      email: z.string(),
      role: z.string(),
    }),
  ),
});

export const errorResponses = {
  400: errorResponseSchema,
  401: errorResponseSchema,
  403: errorResponseSchema,
  404: errorResponseSchema,
  409: errorResponseSchema,
};
