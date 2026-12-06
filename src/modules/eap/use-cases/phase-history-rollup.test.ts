import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { AuthUser } from "../../../lib/session";
import {
  createEapInMemoryStore,
  makeEapInMemoryRepos,
  makeEapInMemoryTransactionRunner,
  makeMember,
  makeProject,
  makeUser,
} from "../test/in-memory";
import { makeCreatePhaseUseCase } from "./create-phase";
import { makeCreateTaskUseCase } from "./create-task";
import { makeListAuditUseCase } from "./list-audit";
import { makeUpdatePhaseUseCase } from "./update-phase";
import { makeUpdateTaskProgressUseCase } from "./update-task-progress";

function actor(role: AuthUser["role"], id: string, name = id): AuthUser {
  return { id, name, email: `${id}@igepps.test`, role };
}

const pmo = actor("PMO", "pmo-1", "PMO Um");

function setup() {
  const store = createEapInMemoryStore({
    users: [
      makeUser({ id: "pmo-1", role: "PMO", name: "PMO Um" }),
      makeUser({ id: "gestor-1", role: "GESTOR", name: "Gestor Um" }),
    ],
    projects: [makeProject({ id: "project-1", ownerId: "owner-1" })],
    members: [makeMember({ id: "m-g1", projectId: "project-1", userId: "gestor-1", role: "GESTOR" })],
  });
  const repos = makeEapInMemoryRepos(store);
  const deps = { repos, runInTransaction: makeEapInMemoryTransactionRunner(repos, store) };
  return {
    store,
    createPhase: makeCreatePhaseUseCase(deps),
    updatePhase: makeUpdatePhaseUseCase(deps),
    createTask: makeCreateTaskUseCase(deps),
    updateProgress: makeUpdateTaskProgressUseCase(deps),
    listAudit: makeListAuditUseCase(deps),
  };
}

describe("Histórico da fase: filtro do rollup automático", () => {
  it("não exibe situação/datas automáticas geradas pelo andamento da tarefa", async () => {
    const ctx = setup();
    const phase = await ctx.createPhase(pmo, "project-1", {
      name: "Execução",
      responsibleId: "gestor-1",
    });
    const task = await ctx.createTask(pmo, "project-1", phase.id, {
      title: "Tarefa",
      assigneeId: "gestor-1",
      plannedStartAt: "2026-06-01T15:00:00.000Z",
      plannedEndAt: "2026-06-30T15:00:00.000Z",
    });

    await ctx.updateProgress(pmo, "project-1", phase.id, task.id, { progressPercent: 50 });

    const phaseAutoInStore = ctx.store.auditLogs.filter(
      (row) =>
        row.entityType === "PHASE" &&
        row.entityId === phase.id &&
        (row.payload as { automatic?: boolean } | null)?.automatic === true,
    );
    assert.ok(phaseAutoInStore.length >= 1, "o rollup continua gravado na auditoria");

    const phaseHistory = await ctx.listAudit(pmo, "project-1", {
      entityType: "PHASE",
      entityId: phase.id,
    });
    assert.equal(
      phaseHistory.data.some((row) => row.details.automatic),
      false,
    );
    assert.equal(
      phaseHistory.data.some((row) => /atualizada automaticamente|preenchidas pelas tarefas/i.test(row.summary)),
      false,
    );

    const taskHistory = await ctx.listAudit(pmo, "project-1", {
      entityType: "TASK",
      entityId: task.id,
    });
    assert.ok(taskHistory.data.some((row) => row.details.kind === "PROGRESS"));
    assert.ok(taskHistory.data.some((row) => row.details.kind === "AUTOMATIC_STATUS"));
  });

  it("mantém edição manual, suspensão, retomada e correção de datas reais", async () => {
    const ctx = setup();
    const phase = await ctx.createPhase(pmo, "project-1", {
      name: "Execução",
      responsibleId: "gestor-1",
    });
    const task = await ctx.createTask(pmo, "project-1", phase.id, {
      title: "Tarefa",
      assigneeId: "gestor-1",
      plannedStartAt: "2026-06-01T15:00:00.000Z",
      plannedEndAt: "2026-06-30T15:00:00.000Z",
    });
    await ctx.updateProgress(pmo, "project-1", phase.id, task.id, { progressPercent: 25 });
    await ctx.updatePhase(pmo, "project-1", phase.id, { name: "Execução revisada" });
    await ctx.updatePhase(pmo, "project-1", phase.id, {
      suspended: true,
      justification: "Pausa formal pedida pela gestão do projeto.",
    });
    await ctx.updatePhase(pmo, "project-1", phase.id, { suspended: false });
    const startedAt = ctx.store.tasks.find((row) => row.id === task.id)?.actualStartAt;
    assert.ok(startedAt);
    await ctx.updateProgress(pmo, "project-1", phase.id, task.id, {
      progressPercent: 100,
      actualStartAt: startedAt.toISOString(),
      actualEndAt: startedAt.toISOString(),
    });
    // Correção manual na fase já concluída pelos itens.
    const correctedStart = new Date(startedAt.getTime() - 24 * 60 * 60 * 1000);
    await ctx.updatePhase(pmo, "project-1", phase.id, {
      actualStartAt: correctedStart.toISOString(),
      actualEndAt: startedAt.toISOString(),
      justification: "Correção do início real com base na ata.",
    });

    const history = await ctx.listAudit(pmo, "project-1", {
      entityType: "PHASE",
      entityId: phase.id,
    });

    assert.ok(history.data.some((row) => row.details.fieldChanges.some((change) => change.field === "name")));
    assert.ok(history.data.some((row) => /suspensa/i.test(row.summary)));
    assert.ok(history.data.some((row) => /retomada/i.test(row.summary)));
    assert.ok(history.data.some((row) => /Datas reais.*corrigidas/i.test(row.summary)));
    assert.equal(history.data.some((row) => row.details.automatic), false);

    // Registros automáticos antigos/novos continuam no banco.
    assert.ok(
      ctx.store.auditLogs.some(
        (row) =>
          row.entityType === "PHASE" &&
          row.entityId === phase.id &&
          (row.payload as { automatic?: boolean } | null)?.automatic === true,
      ),
    );
  });
});
