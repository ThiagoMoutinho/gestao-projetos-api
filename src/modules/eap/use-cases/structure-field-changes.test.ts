import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { AuthUser } from "../../../lib/session";
import { toEapAuditDetails } from "../dtos/eap-audit.dto";
import type { EapAuditEntryRow } from "../repositories/contracts";
import {
  createEapInMemoryStore,
  makeEapInMemoryRepos,
  makeEapInMemoryTransactionRunner,
  makeMember,
  makeProject,
  makeUser,
} from "../test/in-memory";
import { makeCreateMilestoneUseCase } from "./create-milestone";
import { makeCreatePhaseUseCase } from "./create-phase";
import { makeCreateTaskUseCase } from "./create-task";
import { makeListAuditUseCase } from "./list-audit";
import { makeUpdateMilestoneUseCase } from "./update-milestone";
import { makeUpdatePhaseUseCase } from "./update-phase";
import { makeUpdateTaskUseCase } from "./update-task";

function actor(role: AuthUser["role"], id: string, name = id): AuthUser {
  return { id, name, email: `${id}@igepps.test`, role };
}

const pmo = actor("PMO", "pmo-1", "PMO Um");

function setup() {
  const store = createEapInMemoryStore({
    users: [
      makeUser({ id: "pmo-1", role: "PMO", name: "PMO Um" }),
      makeUser({ id: "gestor-1", role: "GESTOR", name: "Gestor Um" }),
      makeUser({ id: "gestor-2", role: "GESTOR", name: "Gestor Dois" }),
    ],
    projects: [makeProject({ id: "project-1", ownerId: "owner-1" })],
    members: [
      makeMember({ id: "m-g1", projectId: "project-1", userId: "gestor-1", role: "GESTOR" }),
      makeMember({ id: "m-g2", projectId: "project-1", userId: "gestor-2", role: "GESTOR" }),
    ],
  });
  const repos = makeEapInMemoryRepos(store);
  const deps = { repos, runInTransaction: makeEapInMemoryTransactionRunner(repos, store) };
  return {
    store,
    createPhase: makeCreatePhaseUseCase(deps),
    updatePhase: makeUpdatePhaseUseCase(deps),
    createTask: makeCreateTaskUseCase(deps),
    updateTask: makeUpdateTaskUseCase(deps),
    createMilestone: makeCreateMilestoneUseCase(deps),
    updateMilestone: makeUpdateMilestoneUseCase(deps),
    listAudit: makeListAuditUseCase(deps),
  };
}

function structureLogs(store: ReturnType<typeof createEapInMemoryStore>, entityId: string) {
  return store.auditLogs.filter(
    (row) =>
      row.entityId === entityId &&
      row.action === "UPDATE" &&
      (row.payload as { kind?: string } | null)?.kind === "STRUCTURE",
  );
}

describe("Histórico estrutural: fieldChanges", () => {
  it("fase: alteração real de nome registra anterior e novo", async () => {
    const ctx = setup();
    const phase = await ctx.createPhase(pmo, "project-1", {
      name: "Fase de entrega",
      responsibleId: "gestor-1",
    });

    await ctx.updatePhase(pmo, "project-1", phase.id, { name: "analise técnica" });

    const history = await ctx.listAudit(pmo, "project-1", { entityType: "PHASE", entityId: phase.id });
    const update = history.data.find((row) => row.details.kind === "UPDATE" && row.details.fieldChanges.length > 0);
    assert.ok(update);
    assert.equal(update.summary, "Nome da fase alterado.");
    assert.deepEqual(update.details.fieldChanges, [
      { field: "name", label: "Nome", previous: '"Fase de entrega"', next: '"analise técnica"' },
    ]);
  });

  it("tarefa: múltiplos campos no mesmo salvamento geram um único evento", async () => {
    const ctx = setup();
    const phase = await ctx.createPhase(pmo, "project-1", { name: "Fase 1", responsibleId: "gestor-1" });
    const task = await ctx.createTask(pmo, "project-1", phase.id, {
      title: "Tarefa 1",
      assigneeId: "gestor-1",
      plannedStartAt: "2026-01-01T00:00:00.000Z",
      plannedEndAt: "2026-02-01T00:00:00.000Z",
    });
    const before = structureLogs(ctx.store, task.id).length;

    await ctx.updateTask(pmo, "project-1", phase.id, task.id, {
      title: "Tarefa 1 revisada",
      weight: 3,
      priority: "ALTA",
    });

    const logs = structureLogs(ctx.store, task.id);
    assert.equal(logs.length, before + 1);
    const history = await ctx.listAudit(pmo, "project-1", { entityType: "TASK", entityId: task.id });
    const update = history.data.find((row) => row.details.fieldChanges.length > 0);
    assert.ok(update);
    assert.equal(update.details.fieldChanges.length, 3);
    assert.deepEqual(
      update.details.fieldChanges.map((change) => change.field),
      ["title", "weight", "priority"],
    );
    assert.equal(update.summary, 'Tarefa "Tarefa 1 revisada" atualizada (3 campos).');
  });

  it("marco: alteração de título e apresentador no mesmo salvamento", async () => {
    const ctx = setup();
    const phase = await ctx.createPhase(pmo, "project-1", { name: "Fase 1", responsibleId: "gestor-1" });
    const milestone = await ctx.createMilestone(pmo, "project-1", phase.id, {
      title: "Aprovação PMO",
      type: "APROVACAO",
      plannedAt: "2026-05-01T00:00:00.000Z",
      presenterId: "gestor-1",
    });

    await ctx.updateMilestone(pmo, "project-1", phase.id, milestone.id, {
      title: "Aprovação institucional",
      presenterId: "gestor-2",
    });

    const history = await ctx.listAudit(pmo, "project-1", {
      entityType: "MILESTONE",
      entityId: milestone.id,
    });
    const update = history.data.find((row) => row.details.fieldChanges.length > 0);
    assert.ok(update);
    assert.deepEqual(update.details.fieldChanges, [
      { field: "title", label: "Título", previous: '"Aprovação PMO"', next: '"Aprovação institucional"' },
      { field: "presenterId", label: "Apresentador", previous: '"Gestor Um"', next: '"Gestor Dois"' },
    ]);
  });

  it("não gera evento quando nenhuma alteração efetiva ocorre", async () => {
    const ctx = setup();
    const phase = await ctx.createPhase(pmo, "project-1", {
      name: "Fase estável",
      responsibleId: "gestor-1",
      priority: "NORMAL",
    });
    const task = await ctx.createTask(pmo, "project-1", phase.id, {
      title: "Tarefa estável",
      description: "Mesma",
      assigneeId: "gestor-1",
      plannedStartAt: "2026-01-01T00:00:00.000Z",
      plannedEndAt: "2026-02-01T00:00:00.000Z",
    });
    const milestone = await ctx.createMilestone(pmo, "project-1", phase.id, {
      title: "Marco estável",
      type: "ENTREGA",
      plannedAt: "2026-05-01T00:00:00.000Z",
    });

    const phaseBefore = ctx.store.auditLogs.length;
    await ctx.updatePhase(pmo, "project-1", phase.id, {
      name: "Fase estável",
      priority: "NORMAL",
      responsibleId: "gestor-1",
    });
    assert.equal(ctx.store.auditLogs.length, phaseBefore);
    assert.equal(structureLogs(ctx.store, phase.id).length, 0);

    const taskBefore = ctx.store.auditLogs.length;
    await ctx.updateTask(pmo, "project-1", phase.id, task.id, {
      title: "Tarefa estável",
      description: "Mesma",
      weight: 1,
    });
    assert.equal(ctx.store.auditLogs.length, taskBefore);

    const milestoneBefore = ctx.store.auditLogs.length;
    await ctx.updateMilestone(pmo, "project-1", phase.id, milestone.id, {
      title: "Marco estável",
    });
    assert.equal(ctx.store.auditLogs.length, milestoneBefore);
  });

  it("eventos antigos sem fieldChanges continuam válidos com lista vazia", () => {
    const legacy: EapAuditEntryRow = {
      id: "log-legacy",
      projectId: "project-1",
      entityType: "PHASE",
      entityId: "phase-1",
      action: "UPDATE",
      summary: 'Fase "Antiga" atualizada.',
      payload: { kind: "STRUCTURE", name: "Antiga" },
      actorId: "pmo-1",
      actorName: "PMO Um",
      createdAt: new Date("2026-01-01T12:00:00Z"),
    };
    const details = toEapAuditDetails(legacy);
    assert.equal(details.kind, "UPDATE");
    assert.deepEqual(details.fieldChanges, []);

    const emptyPayload = toEapAuditDetails({ ...legacy, payload: null });
    assert.deepEqual(emptyPayload.fieldChanges, []);
  });
});
