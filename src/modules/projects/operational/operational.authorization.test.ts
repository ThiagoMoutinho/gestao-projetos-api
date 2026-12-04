import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { ProjectAccessContext } from "../projects.authorization";
import {
  canApprovePause,
  canDecideEscalatedPause,
  canRegisterParalysis,
  canRequestPause,
  canResumeFromPause,
} from "./operational.authorization";

function ctx(partial: Partial<ProjectAccessContext> & Pick<ProjectAccessContext, "globalRole" | "userId">): ProjectAccessContext {
  return {
    ownerId: partial.ownerId ?? "owner-1",
    memberRoles: partial.memberRoles ?? [],
    ...partial,
  };
}

describe("operational.authorization", () => {
  it("fornecedor solicita, não aprova", () => {
    const fornecedor = ctx({
      globalRole: "FORNECEDOR",
      userId: "f1",
      memberRoles: ["FORNECEDOR"],
    });
    assert.equal(canRequestPause(fornecedor), true);
    assert.equal(canApprovePause(fornecedor), false);
    assert.equal(canRegisterParalysis(fornecedor), false);
    assert.equal(canResumeFromPause(fornecedor), false);
  });

  it("PMO aprova e registra paralisação; ADMIN não herda aprovação", () => {
    const pmo = ctx({ globalRole: "PMO", userId: "pmo" });
    const admin = ctx({ globalRole: "ADMIN", userId: "admin" });
    assert.equal(canApprovePause(pmo), true);
    assert.equal(canRegisterParalysis(pmo), true);
    assert.equal(canApprovePause(admin), false);
    assert.equal(canRequestPause(admin), false);
    assert.equal(canRegisterParalysis(admin), false);
  });

  it("COORDENADOR delibera escalonamento", () => {
    const coordenador = ctx({ globalRole: "COORDENADOR", userId: "coord" });
    assert.equal(canApprovePause(coordenador), true);
    assert.equal(canDecideEscalatedPause(coordenador), true);
    assert.equal(canDecideEscalatedPause(ctx({ globalRole: "PMO", userId: "pmo" })), false);
  });

  it("gestor do projeto solicita e não aprova sozinho", () => {
    const gestor = ctx({
      globalRole: "GESTOR",
      userId: "g1",
      memberRoles: ["GESTOR"],
    });
    assert.equal(canRequestPause(gestor), true);
    assert.equal(canApprovePause(gestor), false);
  });
});
