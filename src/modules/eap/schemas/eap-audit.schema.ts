import { z } from "zod";

import { eapAuditActionEnum } from "../../../db/schema";
import { errorResponseSchema } from "../../../lib/http-error";

export const eapAuditEntityTypeSchema = z.enum([
  "PHASE",
  "TASK",
  "MILESTONE",
  "PROJECT",
  "PROJECT_MEMBER",
  "PROJECT_PROFILE",
  "PROJECT_RESULT",
  "PROJECT_HIGHLIGHT",
  "PROJECT_EXECUTIVE_SUMMARY",
  "DELIVERY_VERSION",
  "DELIVERY_ITEM",
]);

export type EapAuditEntityType = z.infer<typeof eapAuditEntityTypeSchema>;

export const listAuditQuerySchema = z
  .object({
    entityType: eapAuditEntityTypeSchema,
    entityId: z.string().min(1),
    limit: z.coerce.number().int().min(1).max(100).optional(),
  })
  .strict();

export const eapAuditEventKindSchema = z.enum([
  "CANCELLATION",
  "REACTIVATION",
  "AUTOMATIC_STATUS",
  "STATUS",
  "PROGRESS",
  "COMPLETION",
  "REOPENING",
  "ACTUAL_DATES",
  "IMPEDIMENT_OPENED",
  "IMPEDIMENT_UPDATED",
  "IMPEDIMENT_RESOLVED",
  "IMPEDIMENT_FLAGGED",
  "IMPEDIMENT_UNFLAGGED",
  "DELIVERY",
  "ACCEPTANCE",
  "ADJUSTMENTS_REQUESTED",
  "REJECTION",
  "RESUBMISSION_AUTHORIZED",
  "RESCHEDULE",
  "PLANNING_DEFINED",
  "CREATION",
  "UPDATE",
  "DELETION",
  "REORDER",
  "EVIDENCE",
  "MEMBER_ADDED",
  "MEMBER_ROLE_CHANGED",
  "MEMBER_REMOVED",
  "OWNER_TRANSFERRED",
  "OTHER",
]);

export type EapAuditEventKind = z.infer<typeof eapAuditEventKindSchema>;

export const eapAuditFieldChangeSchema = z.object({
  /** Código estável do campo (ex.: name, title, priority). */
  field: z.string().min(1),
  /** Rótulo de apresentação em português. */
  label: z.string().min(1),
  previous: z.string(),
  next: z.string(),
});

export const eapAuditDetailsSchema = z.object({
  kind: eapAuditEventKindSchema,
  automatic: z.boolean(),
  fromStatus: z.string().nullable(),
  toStatus: z.string().nullable(),
  justification: z.string().nullable(),
  note: z.string().nullable(),
  nonconformities: z.string().nullable(),
  adjustments: z.string().nullable(),
  round: z.number().nullable(),
  cause: z.string().nullable(),
  fromPercent: z.number().nullable(),
  toPercent: z.number().nullable(),
  reason: z.string().nullable(),
  previousReason: z.string().nullable(),
  resolutionNote: z.string().nullable(),
  openMinutes: z.number().nullable(),
  memberName: z.string().nullable(),
  fromRole: z.string().nullable(),
  toRole: z.string().nullable(),
  fromOwnerName: z.string().nullable(),
  toOwnerName: z.string().nullable(),
  actualDates: z.array(
    z.object({
      field: z.enum(["START", "END"]),
      previous: z.string().nullable(),
      next: z.string().nullable(),
    }),
  ),
  /** Alterações estruturais (edição de fase/tarefa/marco); vazio em eventos legados. */
  fieldChanges: z.array(eapAuditFieldChangeSchema),
  correction: z.boolean(),
});

export const eapAuditEntrySchema = z.object({
  id: z.string(),
  entityType: z.string(),
  entityId: z.string(),
  action: z.enum(eapAuditActionEnum.enumValues),
  summary: z.string(),
  actorId: z.string(),
  actorName: z.string().nullable(),
  createdAt: z.string(),
  details: eapAuditDetailsSchema,
});

export const eapAuditListResponseSchema = z.object({
  data: z.array(eapAuditEntrySchema),
});

export const auditErrorResponses = {
  400: errorResponseSchema,
  401: errorResponseSchema,
  403: errorResponseSchema,
  404: errorResponseSchema,
};
