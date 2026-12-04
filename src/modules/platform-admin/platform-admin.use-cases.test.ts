import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { AuthUser } from "../../lib/session";
import type { AdminCapabilityCode } from "../../db/schema/platform-admin";
import type {
  ConfigurationChangeRow,
  ConfigurationGroupRow,
  ConfigurationOptionRow,
  PlatformAdminRepository,
} from "./platform-admin.repository";
import { makePlatformAdminUseCases } from "./platform-admin.use-cases";

const admin: AuthUser = {
  id: "admin-1",
  name: "Admin",
  email: "admin@test",
  role: "ADMIN",
};

const gestor: AuthUser = {
  id: "gestor-1",
  name: "Gestor",
  email: "gestor@test",
  role: "GESTOR",
};

function makeRepo(overrides: Partial<PlatformAdminRepository> = {}): PlatformAdminRepository {
  const caps = new Set<AdminCapabilityCode>([
    "VIEW_ADMIN_AREA",
    "MANAGE_USERS",
    "VIEW_CONFIGURATION",
    "MANAGE_CONFIGURATION",
    "VIEW_CONFIGURATION_AUDIT",
  ]);
  const group: ConfigurationGroupRow = {
    id: "g1",
    code: "OPERATIONAL_PAUSE_REASON",
    label: "Motivos de pausa",
    description: null,
    isActive: true,
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  const option: ConfigurationOptionRow = {
    id: "o1",
    groupId: "g1",
    code: "OUTRO",
    label: "Outro",
    sortOrder: 90,
    isActive: true,
    metadata: { isOther: true },
    createdAt: new Date(),
    updatedAt: new Date(),
  };
  return {
    listCapabilities: async () => [...caps],
    hasCapability: async (_userId, capability) => caps.has(capability),
    listGrants: async () => [],
    findGrant: async () => null,
    findAdminUser: async (userId) =>
      userId === "admin-2"
        ? { id: "admin-2", name: "Admin 2", email: "a2@test", role: "ADMIN", isActive: true }
        : userId === "gestor-1"
          ? { id: "gestor-1", name: "Gestor", email: "g@test", role: "GESTOR", isActive: true }
          : null,
    insertGrant: async (input) => ({
      id: input.id,
      userId: input.userId,
      capability: input.capability,
      grantedBy: input.grantedBy,
      grantedAt: new Date(),
    }),
    deleteGrant: async () => undefined,
    insertGrantChange: async () => undefined,
    listGrantChanges: async () => [],
    listGroups: async () => [{ ...group, optionCount: 1, activeOptionCount: 1 }],
    findGroupByCode: async (code) =>
      code === group.code ||
      code === "EAP_EVIDENCE_KIND" ||
      code === "RESOLUTION_OWNER_KIND" ||
      code === "DELIVERY_EVIDENCE_KIND"
        ? { ...group, code }
        : null,
    listOptions: async () => [option],
    findOptionById: async (id) => (id === option.id ? option : null),
    findOptionByGroupAndCode: async () => null,
    findOptionByGroupCodeAndOptionCode: async () => null,
    createOption: async (input) => ({
      ...option,
      id: input.id,
      code: input.code,
      label: input.label,
      sortOrder: input.sortOrder,
      metadata: input.metadata,
    }),
    updateOption: async (id, patch) => ({ ...option, id, ...patch, updatedAt: new Date() }),
    insertChange: async () => undefined,
    listChanges: async () => [] as ConfigurationChangeRow[],
    ...overrides,
  };
}

describe("platform-admin use-cases", () => {
  it("não retorna capacidades para não-ADMIN", async () => {
    const uc = makePlatformAdminUseCases(makeRepo());
    const result = await uc.myCapabilities(gestor);
    assert.deepEqual(result.capabilities, []);
  });

  it("bloqueia listagem de grupos sem VIEW_CONFIGURATION", async () => {
    const uc = makePlatformAdminUseCases(
      makeRepo({
        hasCapability: async (_id, cap) => cap !== "VIEW_CONFIGURATION" && cap !== "MANAGE_CONFIGURATION",
      }),
    );
    await assert.rejects(() => uc.listGroups(admin), (err: { statusCode?: number }) => err.statusCode === 403);
  });

  it("lista opções ativas para qualquer autenticado", async () => {
    const uc = makePlatformAdminUseCases(makeRepo());
    const result = await uc.listOptions(gestor, "OPERATIONAL_PAUSE_REASON", false);
    assert.equal(result.data.length, 1);
    assert.equal(result.data[0].code, "OUTRO");
  });

  it("impede criar opção em grupo estrutural (evidência / owner kind)", async () => {
    const uc = makePlatformAdminUseCases(makeRepo());
    await assert.rejects(
      () => uc.createOption(admin, "EAP_EVIDENCE_KIND", { code: "NOVO", label: "Novo" }),
      (err: { code?: string }) => err.code === "CONFIGURATION_STRUCTURAL_GROUP",
    );
  });

  it("impede desativar opção protegida", async () => {
    const protectedOpt: ConfigurationOptionRow = {
      id: "glpi",
      groupId: "g1",
      code: "GLPI_TICKET",
      label: "Chamado GLPI",
      sortOrder: 40,
      isActive: true,
      metadata: { protected: true },
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    const uc = makePlatformAdminUseCases(
      makeRepo({
        findGroupByCode: async () => ({
          id: "g1",
          code: "EAP_EVIDENCE_KIND",
          label: "Evidências",
          description: null,
          isActive: true,
          createdAt: new Date(),
          updatedAt: new Date(),
        }),
        findOptionById: async () => protectedOpt,
      }),
    );
    await assert.rejects(
      () => uc.updateOption(admin, "EAP_EVIDENCE_KIND", "glpi", { isActive: false }),
      (err: { code?: string }) => err.code === "CONFIGURATION_OPTION_PROTECTED",
    );
  });

  it("impede criar opção em DELIVERY_EVIDENCE_KIND (estrutural)", async () => {
    const uc = makePlatformAdminUseCases(makeRepo());
    await assert.rejects(
      () => uc.createOption(admin, "DELIVERY_EVIDENCE_KIND", { code: "NOVO", label: "Novo" }),
      (err: { code?: string }) => err.code === "CONFIGURATION_STRUCTURAL_GROUP",
    );
  });

  it("concede capacidade a outro ADMIN e impede autoelevação", async () => {
    const uc = makePlatformAdminUseCases(makeRepo());
    await assert.rejects(
      () => uc.grantCapability(admin, { userId: admin.id, capability: "MANAGE_CALENDAR", reason: "Não pode." }),
      (err: { code?: string }) => err.code === "ADMIN_GRANT_SELF",
    );
    await assert.rejects(
      () => uc.grantCapability(admin, { userId: "gestor-1", capability: "MANAGE_CALENDAR", reason: "Perfil errado." }),
      (err: { code?: string }) => err.code === "ADMIN_GRANT_NOT_ADMIN",
    );
    const granted = await uc.grantCapability(admin, {
      userId: "admin-2",
      capability: "MANAGE_CALENDAR",
      reason: "Cobertura do calendário.",
    });
    assert.equal(granted.capability, "MANAGE_CALENDAR");
    assert.equal(granted.userId, "admin-2");
  });

  it("revoga capacidade existente e bloqueia revogação própria", async () => {
    const uc = makePlatformAdminUseCases(
      makeRepo({
        findGrant: async (userId, capability) =>
          userId === "admin-2" && capability === "MANAGE_CALENDAR"
            ? {
                id: "g-1",
                userId: "admin-2",
                capability: "MANAGE_CALENDAR",
                grantedBy: "admin-1",
                grantedAt: new Date(),
              }
            : null,
      }),
    );
    await assert.rejects(
      () => uc.revokeCapability(admin, { userId: admin.id, capability: "MANAGE_USERS", reason: "Não pode." }),
      (err: { code?: string }) => err.code === "ADMIN_GRANT_SELF",
    );
    const result = await uc.revokeCapability(admin, {
      userId: "admin-2",
      capability: "MANAGE_CALENDAR",
      reason: "Fim da cobertura.",
    });
    assert.equal(result.ok, true);
  });
});
