import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { HttpError } from "../../../lib/http-error";
import type { AuthUser } from "../../../lib/session";
import { makeInMemoryConfigurationOptionLookup } from "../../platform-admin/configuration-option-lookup";
import {
  createInMemoryStore,
  makeInMemoryRepos,
  makeInMemoryTransactionRunner,
  makeUser,
  noPlan,
} from "../test/in-memory";
import { makeArchiveProjectUseCase, makeUnarchiveProjectUseCase } from "./archive-project";

function actor(role: AuthUser["role"], id = "actor-1"): AuthUser {
  return { id, name: "Actor", email: `${id}@igepps.test`, role };
}

const validInput = {
  reason: "DESCONTINUADO",
  justification: "Projeto descontinuado após revisão do portfólio institucional.",
};

const archiveCatalog = makeInMemoryConfigurationOptionLookup([
  {
    groupCode: "PROJECT_ARCHIVE_REASON",
    code: "CONCLUIDO_ADMINISTRATIVAMENTE",
    label: "Concluído administrativamente",
    isActive: true,
    metadata: {},
  },
  {
    groupCode: "PROJECT_ARCHIVE_REASON",
    code: "CANCELADO_DECISAO_INSTITUCIONAL",
    label: "Cancelado por decisão institucional",
    isActive: true,
    metadata: {},
  },
  {
    groupCode: "PROJECT_ARCHIVE_REASON",
    code: "DESCONTINUADO",
    label: "Descontinuado",
    isActive: true,
    metadata: {},
  },
  {
    groupCode: "PROJECT_ARCHIVE_REASON",
    code: "SUBSTITUIDO_POR_OUTRA_INICIATIVA",
    label: "Substituído por outra iniciativa",
    isActive: true,
    metadata: {},
  },
  {
    groupCode: "PROJECT_ARCHIVE_REASON",
    code: "OUTRO",
    label: "Outro motivo",
    isActive: true,
    metadata: { isOther: true },
  },
  {
    groupCode: "PROJECT_ARCHIVE_REASON",
    code: "MOTIVO_INATIVO",
    label: "Inativo",
    isActive: false,
    metadata: {},
  },
  {
    groupCode: "OPERATIONAL_PAUSE_REASON",
    code: "DEPENDENCIA_EXTERNA",
    label: "Dependência externa",
    isActive: true,
    metadata: {},
  },
]);

function seed(overrides?: {
  archivedAt?: Date | null;
  archivedBy?: string | null;
  archiveReason?: string | null;
  archiveJustification?: string | null;
  archiveOtherDescription?: string | null;
}) {
  const store = createInMemoryStore({
    users: [
      makeUser({ id: "pmo-1", role: "PMO", name: "PMO" }),
      makeUser({ id: "owner-1", role: "GESTOR", name: "Gestor" }),
      makeUser({ id: "supplier-1", role: "FORNECEDOR", name: "Fornecedor" }),
    ],
    projects: [
      {
        id: "project-1",
        name: "Modernização",
        description: null,
        glpiTicketId: null,
        pmoGlpiTicketId: null,
        ownerId: "owner-1",
        status: "EM_EXECUCAO",
        ...noPlan,
        archivedAt: overrides?.archivedAt ?? null,
        archivedBy: overrides?.archivedBy ?? null,
        archiveReason: overrides?.archiveReason ?? null,
        archiveReasonLabel: null,
        archiveJustification: overrides?.archiveJustification ?? null,
        archiveOtherDescription: overrides?.archiveOtherDescription ?? null,
        createdAt: new Date("2026-01-01T12:00:00.000Z"),
        updatedAt: new Date("2026-01-01T12:00:00.000Z"),
      },
    ],
    members: [
      {
        id: "m-owner",
        projectId: "project-1",
        userId: "owner-1",
        role: "DONO_PROJETO",
        functionId: null,
        createdAt: new Date(),
      },
      {
        id: "m-supplier",
        projectId: "project-1",
        userId: "supplier-1",
        role: "FORNECEDOR",
        functionId: null,
        createdAt: new Date(),
      },
    ],
  });
  const repos = makeInMemoryRepos(store);
  const runInTransaction = makeInMemoryTransactionRunner(repos);
  return {
    store,
    archiveProject: makeArchiveProjectUseCase({
      repos,
      runInTransaction,
      configurationOptions: archiveCatalog,
    }),
    unarchiveProject: makeUnarchiveProjectUseCase({ repos, runInTransaction }),
  };
}

describe("ArchiveProject", () => {
  it("arquiva com motivo e justificativa e registra auditoria", async () => {
    const ctx = seed();
    const result = await ctx.archiveProject(actor("PMO", "pmo-1"), "project-1", validInput);

    assert.equal(result.projectId, "project-1");
    assert.equal(result.archivedBy, "pmo-1");
    assert.equal(result.archiveReason, "DESCONTINUADO");
    assert.equal(result.archiveJustification, validInput.justification);
    assert.equal(result.archiveOtherDescription, null);
    assert.ok(result.archivedAt);
    assert.equal(ctx.store.projects[0].status, "EM_EXECUCAO");
    assert.ok(ctx.store.projects[0].archivedAt);
    assert.equal(ctx.store.projects[0].archiveReason, "DESCONTINUADO");
    const entry = ctx.store.audit.find((item) => item.payload.kind === "PROJECT_ARCHIVE");
    assert.ok(entry);
    assert.equal(entry.payload.reason, "DESCONTINUADO");
    assert.equal(entry.payload.justification, validInput.justification);
    assert.equal(entry.actorId, "pmo-1");
    assert.equal(entry.payload.archivedBy, "pmo-1");
    assert.equal(entry.actorId, ctx.store.projects[0].archivedBy);
  });

  it("exige justificativa detalhada e descrição específica em Outro motivo", async () => {
    const ctx = seed();
    await assert.rejects(
      () =>
        ctx.archiveProject(actor("PMO", "pmo-1"), "project-1", {
          reason: "DESCONTINUADO",
          justification: "curto",
        }),
      (error: unknown) => error instanceof HttpError && error.code === "ARCHIVE_JUSTIFICATION_REQUIRED",
    );

    await assert.rejects(
      () =>
        ctx.archiveProject(actor("PMO", "pmo-1"), "project-1", {
          reason: "OUTRO",
          justification: "Justificativa detalhada suficiente para o registro.",
        }),
      (error: unknown) =>
        error instanceof HttpError && error.code === "ARCHIVE_OTHER_DESCRIPTION_REQUIRED",
    );

    const result = await ctx.archiveProject(actor("PMO", "pmo-1"), "project-1", {
      reason: "OUTRO",
      justification: "Justificativa detalhada suficiente para o registro.",
      otherDescription: "Fusão com iniciativa paralela da CTIN.",
    });
    assert.equal(result.archiveReason, "OUTRO");
    assert.equal(result.archiveOtherDescription, "Fusão com iniciativa paralela da CTIN.");
  });

  it("permite o gestor dono arquivar e recusa o fornecedor", async () => {
    const ctx = seed();
    await ctx.archiveProject(actor("GESTOR", "owner-1"), "project-1", validInput);
    assert.ok(ctx.store.projects[0].archivedAt);

    const again = seed();
    await assert.rejects(
      () => again.archiveProject(actor("FORNECEDOR", "supplier-1"), "project-1", validInput),
      (error: unknown) => error instanceof HttpError && error.code === "PROJECT_UPDATE_FORBIDDEN",
    );
  });

  it("preserva justificativa no desarquivo e aceita legado sem motivo", async () => {
    const ctx = seed();
    await ctx.archiveProject(actor("PMO", "pmo-1"), "project-1", validInput);
    await assert.rejects(
      () => ctx.archiveProject(actor("PMO", "pmo-1"), "project-1", validInput),
      (error: unknown) => error instanceof HttpError && error.code === "PROJECT_ALREADY_ARCHIVED",
    );

    await ctx.unarchiveProject(actor("PMO", "pmo-1"), "project-1");
    assert.equal(ctx.store.projects[0].archivedAt, null);
    assert.equal(ctx.store.projects[0].archivedBy, null);
    assert.equal(ctx.store.projects[0].archiveReason, "DESCONTINUADO");
    assert.equal(ctx.store.projects[0].archiveJustification, validInput.justification);
    assert.ok(ctx.store.projects[0].lastRestoredAt);
    assert.equal(ctx.store.projects[0].lastRestoredBy, "pmo-1");
    const unarchive = ctx.store.audit.find((item) => item.payload.kind === "PROJECT_UNARCHIVE");
    assert.ok(unarchive);
    assert.equal(unarchive.payload.previousArchiveReason, "DESCONTINUADO");

    await assert.rejects(
      () => ctx.unarchiveProject(actor("PMO", "pmo-1"), "project-1"),
      (error: unknown) => error instanceof HttpError && error.code === "PROJECT_NOT_ARCHIVED",
    );

    const legacy = seed({
      archivedAt: new Date("2026-02-01T12:00:00.000Z"),
      archivedBy: "pmo-1",
      archiveReason: null,
      archiveJustification: null,
      archiveOtherDescription: null,
    });
    await legacy.unarchiveProject(actor("PMO", "pmo-1"), "project-1");
    assert.equal(legacy.store.projects[0].archiveReason, null);
    assert.equal(legacy.store.projects[0].archiveJustification, null);
    assert.ok(legacy.store.projects[0].lastRestoredAt);
  });

  it("aceita todos os códigos administráveis ativos e grava snapshot de rótulo", async () => {
    const codes = [
      "CONCLUIDO_ADMINISTRATIVAMENTE",
      "CANCELADO_DECISAO_INSTITUCIONAL",
      "DESCONTINUADO",
      "SUBSTITUIDO_POR_OUTRA_INICIATIVA",
    ];
    for (const reason of codes) {
      const ctx = seed();
      const result = await ctx.archiveProject(actor("PMO", "pmo-1"), "project-1", {
        reason,
        justification: "Justificativa detalhada suficiente para o registro.",
      });
      assert.equal(result.archiveReason, reason);
      assert.ok(result.archiveReasonLabel.length > 0);
      assert.equal(ctx.store.projects[0].archiveReasonLabel, result.archiveReasonLabel);
    }
  });

  it("rejeita motivo inexistente, de outro grupo ou inativo", async () => {
    const ctx = seed();
    await assert.rejects(
      () =>
        ctx.archiveProject(actor("PMO", "pmo-1"), "project-1", {
          reason: "NAO_CADASTRADO",
          justification: "Justificativa detalhada suficiente para o registro.",
        }),
      (error: unknown) => error instanceof HttpError && error.code === "CONFIGURATION_OPTION_UNKNOWN",
    );
    await assert.rejects(
      () =>
        ctx.archiveProject(actor("PMO", "pmo-1"), "project-1", {
          reason: "DEPENDENCIA_EXTERNA",
          justification: "Justificativa detalhada suficiente para o registro.",
        }),
      (error: unknown) => error instanceof HttpError && error.code === "CONFIGURATION_OPTION_UNKNOWN",
    );
    await assert.rejects(
      () =>
        ctx.archiveProject(actor("PMO", "pmo-1"), "project-1", {
          reason: "MOTIVO_INATIVO",
          justification: "Justificativa detalhada suficiente para o registro.",
        }),
      (error: unknown) => error instanceof HttpError && error.code === "CONFIGURATION_OPTION_INACTIVE",
    );
  });
});
