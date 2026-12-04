import { HttpError } from "../../lib/http-error";
import { UniqueConstraintError } from "../../lib/postgres-errors";
import type { AuthUser } from "../../lib/session";
import {
  ADMIN_CAPABILITY_CODES,
  type AdminCapabilityCode,
} from "../../db/schema/platform-admin";
import type { ConfigurationOptionRow, PlatformAdminRepository } from "./platform-admin.repository";
import {
  CONFIGURATION_GROUP_CODES,
  type configurationGroupCodeSchema,
} from "./platform-admin.schema";
import type { z } from "zod";

type GroupCode = z.infer<typeof configurationGroupCodeSchema>;

/** Grupos em que criar novos códigos exige liberação estrutural (check constraint / enum no código). */
const STRUCTURAL_OPTION_GROUPS = new Set<GroupCode>([
  "EAP_EVIDENCE_KIND",
  "RESOLUTION_OWNER_KIND",
  "DELIVERY_EVIDENCE_KIND",
]);

/** Catálogo de capacidades nominais (rótulos para a UI; códigos estruturais no código). */
export const ADMIN_CAPABILITY_CATALOG: ReadonlyArray<{
  code: AdminCapabilityCode;
  label: string;
  description: string;
}> = [
  {
    code: "VIEW_ADMIN_AREA",
    label: "Acessar Administração",
    description: "Entra na área Administração da plataforma.",
  },
  {
    code: "MANAGE_USERS",
    label: "Gerenciar usuários",
    description: "Ativa/desativa usuários e concede/revoga capacidades nominais.",
  },
  {
    code: "MANAGE_CALENDAR",
    label: "Gerenciar calendário",
    description: "Altera e valida o calendário institucional de dias úteis.",
  },
  {
    code: "MANAGE_NOTIFICATIONS",
    label: "Gerenciar notificações",
    description: "Ativa envios, regras de destinatários e ocorrências.",
  },
  {
    code: "VIEW_CONFIGURATION",
    label: "Consultar catálogos",
    description: "Lista grupos e opções de configuração, inclusive inativas.",
  },
  {
    code: "MANAGE_CONFIGURATION",
    label: "Gerenciar catálogos",
    description: "Cria, edita, ativa e desativa opções administráveis.",
  },
  {
    code: "VIEW_CONFIGURATION_AUDIT",
    label: "Auditoria de catálogos",
    description: "Consulta o histórico de alterações das opções.",
  },
];

function isProtected(metadata: Record<string, unknown> | null | undefined) {
  return metadata?.protected === true;
}

function snapshot(row: ConfigurationOptionRow) {
  return {
    code: row.code,
    label: row.label,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
    metadata: row.metadata ?? {},
  };
}

function toOptionDto(groupCode: GroupCode, row: ConfigurationOptionRow) {
  return {
    id: row.id,
    groupCode,
    code: row.code,
    label: row.label,
    sortOrder: row.sortOrder,
    isActive: row.isActive,
    metadata: (row.metadata ?? {}) as Record<string, unknown>,
    protected: isProtected(row.metadata as Record<string, unknown>),
  };
}

const forbidden = (message = "Você não tem permissão para esta operação administrativa.") =>
  new HttpError(403, message, "PLATFORM_ADMIN_FORBIDDEN");

export function makePlatformAdminUseCases(repo: PlatformAdminRepository) {
  async function requireCapability(actor: AuthUser, capability: AdminCapabilityCode) {
    if (actor.role !== "ADMIN") throw forbidden("Somente o perfil ADMIN acessa a administração da plataforma.");
    const ok = await repo.hasCapability(actor.id, capability);
    if (!ok) throw forbidden(`Capacidade necessária: ${capability}.`);
  }

  async function loadGroup(groupCode: GroupCode) {
    const group = await repo.findGroupByCode(groupCode);
    if (!group) throw new HttpError(404, "Grupo de configuração não encontrado.", "CONFIGURATION_GROUP_NOT_FOUND");
    return group;
  }

  return {
    async myCapabilities(actor: AuthUser) {
      if (actor.role !== "ADMIN") {
        return { role: actor.role, capabilities: [] as AdminCapabilityCode[] };
      }
      const capabilities = await repo.listCapabilities(actor.id);
      const known = new Set<string>(ADMIN_CAPABILITY_CODES);
      return {
        role: actor.role,
        capabilities: capabilities.filter((cap): cap is AdminCapabilityCode => known.has(cap)),
      };
    },

    async hasCapability(actor: AuthUser, capability: AdminCapabilityCode) {
      if (actor.role !== "ADMIN") return false;
      return repo.hasCapability(actor.id, capability);
    },

    async listGroups(actor: AuthUser) {
      await requireCapability(actor, "VIEW_CONFIGURATION");
      const rows = await repo.listGroups();
      const known = new Set<string>(CONFIGURATION_GROUP_CODES);
      return {
        data: rows
          .filter((row) => known.has(row.code))
          .map((row) => ({
            id: row.id,
            code: row.code as GroupCode,
            label: row.label,
            description: row.description,
            isActive: row.isActive,
            optionCount: row.optionCount,
            activeOptionCount: row.activeOptionCount,
          })),
      };
    },

    async listOptions(actor: AuthUser, groupCode: GroupCode, includeInactive: boolean) {
      // Leitura ativa: qualquer autenticado (forms de negócio). Incluir inativas: só quem vê configuração.
      const group = await loadGroup(groupCode);
      if (includeInactive) {
        await requireCapability(actor, "VIEW_CONFIGURATION");
      }
      const rows = await repo.listOptions(group.id, includeInactive);
      return { data: rows.map((row) => toOptionDto(groupCode, row)) };
    },

    async createOption(
      actor: AuthUser,
      groupCode: GroupCode,
      body: { code: string; label: string; sortOrder?: number; metadata?: Record<string, unknown> },
    ) {
      await requireCapability(actor, "MANAGE_CONFIGURATION");
      if (STRUCTURAL_OPTION_GROUPS.has(groupCode)) {
        throw new HttpError(
          400,
          "Novos códigos deste grupo exigem alteração estrutural no código (regra C). Edite rótulo, ordem ou situação das opções existentes.",
          "CONFIGURATION_STRUCTURAL_GROUP",
        );
      }
      const group = await loadGroup(groupCode);
      const code = body.code.trim().toUpperCase();
      const existing = await repo.findOptionByGroupAndCode(group.id, code);
      if (existing) {
        throw new HttpError(409, "Já existe uma opção com este código neste grupo.", "CONFIGURATION_OPTION_DUPLICATE");
      }
      try {
        const row = await repo.createOption({
          id: crypto.randomUUID(),
          groupId: group.id,
          code,
          label: body.label.trim(),
          sortOrder: body.sortOrder ?? 100,
          metadata: body.metadata ?? {},
        });
        await repo.insertChange({
          id: crypto.randomUUID(),
          optionId: row.id,
          groupCode,
          optionCode: row.code,
          actorId: actor.id,
          action: "CREATE",
          before: null,
          after: snapshot(row),
        });
        return toOptionDto(groupCode, row);
      } catch (error) {
        if (error instanceof UniqueConstraintError) {
          throw new HttpError(409, "Já existe uma opção com este código neste grupo.", "CONFIGURATION_OPTION_DUPLICATE");
        }
        throw error;
      }
    },

    async updateOption(
      actor: AuthUser,
      groupCode: GroupCode,
      optionId: string,
      body: { label?: string; sortOrder?: number; isActive?: boolean; metadata?: Record<string, unknown> },
    ) {
      await requireCapability(actor, "MANAGE_CONFIGURATION");
      const group = await loadGroup(groupCode);
      const current = await repo.findOptionById(optionId);
      if (!current || current.groupId !== group.id) {
        throw new HttpError(404, "Opção de configuração não encontrada.", "CONFIGURATION_OPTION_NOT_FOUND");
      }
      const meta = (current.metadata ?? {}) as Record<string, unknown>;
      if (isProtected(meta) && body.isActive === false) {
        throw new HttpError(
          400,
          "Esta opção é protegida e não pode ser desativada (regra estrutural).",
          "CONFIGURATION_OPTION_PROTECTED",
        );
      }
      if (STRUCTURAL_OPTION_GROUPS.has(groupCode) && body.metadata !== undefined) {
        throw new HttpError(
          400,
          "Metadados deste grupo são estruturais e não podem ser alterados pela administração.",
          "CONFIGURATION_METADATA_LOCKED",
        );
      }

      const before = snapshot(current);
      const patch: Partial<ConfigurationOptionRow> = { updatedAt: new Date() };
      if (body.label !== undefined) patch.label = body.label.trim();
      if (body.sortOrder !== undefined) patch.sortOrder = body.sortOrder;
      if (body.isActive !== undefined) patch.isActive = body.isActive;
      if (body.metadata !== undefined) patch.metadata = body.metadata;

      const updated = await repo.updateOption(optionId, patch);
      let action: "UPDATE" | "ACTIVATE" | "DEACTIVATE" = "UPDATE";
      if (body.isActive === true && !current.isActive) action = "ACTIVATE";
      if (body.isActive === false && current.isActive) action = "DEACTIVATE";

      await repo.insertChange({
        id: crypto.randomUUID(),
        optionId: updated.id,
        groupCode,
        optionCode: updated.code,
        actorId: actor.id,
        action,
        before,
        after: snapshot(updated),
      });
      return toOptionDto(groupCode, updated);
    },

    async listChanges(actor: AuthUser, groupCode: GroupCode) {
      await requireCapability(actor, "VIEW_CONFIGURATION_AUDIT");
      await loadGroup(groupCode);
      const rows = await repo.listChanges(groupCode, 100);
      return {
        data: rows.map((row) => ({
          id: row.id,
          optionId: row.optionId,
          groupCode: row.groupCode,
          optionCode: row.optionCode,
          actorId: row.actorId,
          action: row.action as "CREATE" | "UPDATE" | "ACTIVATE" | "DEACTIVATE",
          before: (row.before as Record<string, unknown> | null) ?? null,
          after: (row.after as Record<string, unknown> | null) ?? null,
          createdAt: row.createdAt.toISOString(),
        })),
      };
    },

    async listCapabilityCatalog(actor: AuthUser) {
      await requireCapability(actor, "MANAGE_USERS");
      return { data: [...ADMIN_CAPABILITY_CATALOG] };
    },

    async listGrants(actor: AuthUser) {
      await requireCapability(actor, "MANAGE_USERS");
      const rows = await repo.listGrants();
      return {
        data: rows.map((row) => ({
          id: row.id,
          userId: row.userId,
          userName: row.userName,
          userEmail: row.userEmail,
          userRole: row.userRole,
          userIsActive: row.userIsActive,
          capability: row.capability as AdminCapabilityCode,
          grantedBy: row.grantedBy,
          grantedAt: row.grantedAt.toISOString(),
        })),
      };
    },

    async grantCapability(
      actor: AuthUser,
      body: { userId: string; capability: AdminCapabilityCode; reason: string },
    ) {
      await requireCapability(actor, "MANAGE_USERS");
      if (actor.id === body.userId) {
        throw new HttpError(409, "Você não pode conceder capacidades a si mesmo.", "ADMIN_GRANT_SELF");
      }
      const target = await repo.findAdminUser(body.userId);
      if (!target) throw new HttpError(404, "Usuário não encontrado.", "USER_NOT_FOUND");
      if (target.role !== "ADMIN") {
        throw new HttpError(
          400,
          "Capacidades nominais só podem ser atribuídas a usuários com perfil ADMIN.",
          "ADMIN_GRANT_NOT_ADMIN",
        );
      }
      if (!target.isActive) {
        throw new HttpError(409, "Usuário inativo não pode receber capacidades.", "ADMIN_GRANT_INACTIVE");
      }
      const existing = await repo.findGrant(body.userId, body.capability);
      if (existing) {
        throw new HttpError(409, "O usuário já possui esta capacidade.", "ADMIN_GRANT_EXISTS");
      }
      const row = await repo.insertGrant({
        id: crypto.randomUUID(),
        userId: body.userId,
        capability: body.capability,
        grantedBy: actor.id,
      });
      const after = {
        userId: row.userId,
        capability: row.capability,
        grantedBy: row.grantedBy,
        grantedAt: row.grantedAt.toISOString(),
      };
      await repo.insertGrantChange({
        id: crypto.randomUUID(),
        userId: body.userId,
        capability: body.capability,
        actorId: actor.id,
        action: "GRANT",
        reason: body.reason.trim(),
        before: null,
        after,
      });
      return {
        id: row.id,
        userId: row.userId,
        userName: target.name,
        userEmail: target.email,
        userRole: target.role,
        userIsActive: target.isActive,
        capability: body.capability,
        grantedBy: row.grantedBy,
        grantedAt: row.grantedAt.toISOString(),
      };
    },

    async revokeCapability(
      actor: AuthUser,
      body: { userId: string; capability: AdminCapabilityCode; reason: string },
    ) {
      await requireCapability(actor, "MANAGE_USERS");
      if (actor.id === body.userId) {
        throw new HttpError(409, "Você não pode revogar as próprias capacidades.", "ADMIN_GRANT_SELF");
      }
      const existing = await repo.findGrant(body.userId, body.capability);
      if (!existing) {
        throw new HttpError(404, "Capacidade não encontrada para este usuário.", "ADMIN_GRANT_NOT_FOUND");
      }
      const before = {
        userId: existing.userId,
        capability: existing.capability,
        grantedBy: existing.grantedBy,
        grantedAt: existing.grantedAt.toISOString(),
      };
      await repo.deleteGrant(existing.id);
      await repo.insertGrantChange({
        id: crypto.randomUUID(),
        userId: body.userId,
        capability: body.capability,
        actorId: actor.id,
        action: "REVOKE",
        reason: body.reason.trim(),
        before,
        after: null,
      });
      return { ok: true as const };
    },

    async listGrantChanges(actor: AuthUser) {
      await requireCapability(actor, "MANAGE_USERS");
      const rows = await repo.listGrantChanges(100);
      return {
        data: rows.map((row) => ({
          id: row.id,
          userId: row.userId,
          capability: row.capability as AdminCapabilityCode,
          actorId: row.actorId,
          action: row.action as "GRANT" | "REVOKE",
          reason: row.reason,
          before: (row.before as Record<string, unknown> | null) ?? null,
          after: (row.after as Record<string, unknown> | null) ?? null,
          createdAt: row.createdAt.toISOString(),
        })),
      };
    },
  };
}

export type PlatformAdminUseCases = ReturnType<typeof makePlatformAdminUseCases>;
