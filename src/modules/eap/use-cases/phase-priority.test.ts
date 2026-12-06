import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { AuthUser } from "../../../lib/session";
import { createPhaseBodySchema, updatePhaseBodySchema } from "../schemas/eap-phases.schema";
import {
  createEapInMemoryStore,
  makeEapInMemoryRepos,
  makeEapInMemoryTransactionRunner,
  makeMember,
  makeProject,
  makeUser,
} from "../test/in-memory";
import { makeCreatePhaseUseCase } from "./create-phase";
import { makeUpdatePhaseUseCase } from "./update-phase";

function actor(role: AuthUser["role"], id: string): AuthUser {
  return { id, name: "Actor", email: `${id}@igepps.test`, role };
}

async function setup() {
  const store = createEapInMemoryStore({
    users: [makeUser({ id: "pmo-1", role: "PMO" }), makeUser({ id: "gestor-1", role: "GESTOR" })],
    projects: [makeProject({ id: "project-1", ownerId: "gestor-1" })],
    members: [makeMember({ id: "member-gestor", projectId: "project-1", userId: "gestor-1", role: "GESTOR" })],
  });
  const repos = makeEapInMemoryRepos(store);
  const runner = makeEapInMemoryTransactionRunner(repos);
  return {
    store,
    createPhase: makeCreatePhaseUseCase({ repos, runInTransaction: runner }),
    updatePhase: makeUpdatePhaseUseCase({ repos, runInTransaction: runner }),
  };
}

describe("Prioridade da fase", () => {
  it("usa Normal por padrão e aceita a prioridade informada na criação", async () => {
    const { createPhase } = await setup();
    const normal = await createPhase(actor("PMO", "pmo-1"), "project-1", {
      name: "Fase padrão",
      responsibleId: "gestor-1",
    });
    const critical = await createPhase(actor("PMO", "pmo-1"), "project-1", {
      name: "Fase crítica",
      responsibleId: "gestor-1",
      priority: "CRITICA",
    });

    assert.equal(normal.priority, "NORMAL");
    assert.equal(critical.priority, "CRITICA");
  });

  it("altera a prioridade, persiste e registra valor anterior e novo na auditoria", async () => {
    const { createPhase, updatePhase, store } = await setup();
    const phase = await createPhase(actor("PMO", "pmo-1"), "project-1", {
      name: "Fase",
      responsibleId: "gestor-1",
    });

    const updated = await updatePhase(actor("PMO", "pmo-1"), "project-1", phase.id, {
      priority: "ALTA",
    });

    assert.equal(updated.priority, "ALTA");
    assert.equal(store.phases.find((row) => row.id === phase.id)?.priority, "ALTA");
    const audit = store.auditLogs.at(-1);
    assert.equal(audit?.action, "UPDATE");
    assert.match(audit?.summary ?? "", /de Normal para Alta/);
    assert.deepEqual((audit?.payload as { fieldChanges?: unknown[] }).fieldChanges, [
      { field: "priority", label: "Prioridade", previous: "Normal", next: "Alta" },
    ]);
  });

  it("valida os valores aceitos na criação e na edição", () => {
    assert.equal(createPhaseBodySchema.safeParse({ name: "x", responsibleId: "u1", priority: "URGENTE" }).success, false);
    assert.equal(updatePhaseBodySchema.safeParse({ priority: "URGENTE" }).success, false);
    for (const priority of ["CRITICA", "ALTA", "NORMAL", "BAIXA"]) {
      assert.equal(updatePhaseBodySchema.safeParse({ priority }).success, true);
    }
  });
});
