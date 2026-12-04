import { z } from "zod";

import { ADMIN_CAPABILITY_CODES } from "../../db/schema/platform-admin";
import { errorResponseSchema } from "../../lib/http-error";

export const CONFIGURATION_GROUP_CODES = [
  "OPERATIONAL_PAUSE_REASON",
  "OPERATIONAL_PARALYSIS_REASON",
  "PROJECT_ARCHIVE_REASON",
  "EAP_EVIDENCE_KIND",
  "RESOLUTION_OWNER_KIND",
  "DELIVERY_EVIDENCE_KIND",
] as const;

export const adminCapabilityCodeSchema = z.enum(ADMIN_CAPABILITY_CODES);
export const configurationGroupCodeSchema = z.enum(CONFIGURATION_GROUP_CODES);
export type ConfigurationGroupCode = z.infer<typeof configurationGroupCodeSchema>;

export const myCapabilitiesResponseSchema = z.object({
  role: z.string(),
  capabilities: z.array(adminCapabilityCodeSchema),
});

export const configurationOptionSchema = z.object({
  id: z.string(),
  groupCode: configurationGroupCodeSchema,
  code: z.string(),
  label: z.string(),
  sortOrder: z.number().int(),
  isActive: z.boolean(),
  metadata: z.record(z.string(), z.unknown()),
  protected: z.boolean(),
});

export const configurationOptionListSchema = z.object({
  data: z.array(configurationOptionSchema),
});

export const configurationGroupSchema = z.object({
  id: z.string(),
  code: configurationGroupCodeSchema,
  label: z.string(),
  description: z.string().nullable(),
  isActive: z.boolean(),
  optionCount: z.number().int(),
  activeOptionCount: z.number().int(),
});

export const configurationGroupListSchema = z.object({
  data: z.array(configurationGroupSchema),
});

export const listOptionsQuerySchema = z.object({
  includeInactive: z.enum(["true", "false"]).optional(),
});

export const groupCodeParamsSchema = z.object({
  groupCode: configurationGroupCodeSchema,
});

export const optionParamsSchema = z.object({
  groupCode: configurationGroupCodeSchema,
  optionId: z.string().min(1),
});

export const createOptionBodySchema = z
  .object({
    code: z
      .string()
      .trim()
      .min(2, "Informe o código.")
      .max(80)
      .regex(/^[A-Z][A-Z0-9_]*$/, "Use código em MAIÚSCULAS com underscore (ex.: MOTIVO_X)."),
    label: z.string().trim().min(2, "Informe o rótulo.").max(120),
    sortOrder: z.number().int().min(0).max(9999).optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();

export const updateOptionBodySchema = z
  .object({
    label: z.string().trim().min(2).max(120).optional(),
    sortOrder: z.number().int().min(0).max(9999).optional(),
    isActive: z.boolean().optional(),
    metadata: z.record(z.string(), z.unknown()).optional(),
  })
  .strict()
  .refine((body) => Object.keys(body).length > 0, { message: "Informe ao menos um campo." });

export const configurationChangeSchema = z.object({
  id: z.string(),
  optionId: z.string(),
  groupCode: z.string(),
  optionCode: z.string(),
  actorId: z.string(),
  action: z.enum(["CREATE", "UPDATE", "ACTIVATE", "DEACTIVATE"]),
  before: z.record(z.string(), z.unknown()).nullable(),
  after: z.record(z.string(), z.unknown()).nullable(),
  createdAt: z.string(),
});

export const configurationChangeListSchema = z.object({
  data: z.array(configurationChangeSchema),
});

export const adminCapabilityCatalogSchema = z.object({
  data: z.array(
    z.object({
      code: adminCapabilityCodeSchema,
      label: z.string(),
      description: z.string(),
    }),
  ),
});

export const adminGrantSchema = z.object({
  id: z.string(),
  userId: z.string(),
  userName: z.string(),
  userEmail: z.string(),
  userRole: z.string(),
  userIsActive: z.boolean(),
  capability: adminCapabilityCodeSchema,
  grantedBy: z.string(),
  grantedAt: z.string(),
});

export const adminGrantListSchema = z.object({
  data: z.array(adminGrantSchema),
});

export const grantCapabilityBodySchema = z
  .object({
    userId: z.string().min(1),
    capability: adminCapabilityCodeSchema,
    reason: z.string().trim().min(5, "Informe a justificativa.").max(1000),
  })
  .strict();

export const revokeCapabilityBodySchema = z
  .object({
    userId: z.string().min(1),
    capability: adminCapabilityCodeSchema,
    reason: z.string().trim().min(5, "Informe a justificativa.").max(1000),
  })
  .strict();

export const adminGrantChangeSchema = z.object({
  id: z.string(),
  userId: z.string(),
  capability: adminCapabilityCodeSchema,
  actorId: z.string(),
  action: z.enum(["GRANT", "REVOKE"]),
  reason: z.string(),
  before: z.record(z.string(), z.unknown()).nullable(),
  after: z.record(z.string(), z.unknown()).nullable(),
  createdAt: z.string(),
});

export const adminGrantChangeListSchema = z.object({
  data: z.array(adminGrantChangeSchema),
});

export const platformAdminErrors = {
  400: errorResponseSchema,
  401: errorResponseSchema,
  403: errorResponseSchema,
  404: errorResponseSchema,
  409: errorResponseSchema,
};
