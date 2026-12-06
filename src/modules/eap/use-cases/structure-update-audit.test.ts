import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  pushPersonChange,
  structureUpdatePayload,
  structureUpdateSummary,
  type StructureFieldChange,
} from "./structure-update-audit";

describe("structureUpdateSummary", () => {
  it("um campo: título curto sem valores", () => {
    assert.equal(
      structureUpdateSummary("fase", "analise técnica", [
        { field: "name", label: "Nome", previous: '"Fase de entrega"', next: '"analise técnica"' },
      ]),
      "Nome da fase alterado.",
    );
    assert.equal(
      structureUpdateSummary("fase", "analise técnica", [
        { field: "priority", label: "Prioridade", previous: "Normal", next: "Alta" },
      ]),
      "Prioridade da fase alterado.",
    );
  });

  it("vários campos: título compacto com contagem", () => {
    assert.equal(
      structureUpdateSummary("tarefa", "Tarefa 1 revisada", [
        { field: "title", label: "Título", previous: '"Tarefa 1"', next: '"Tarefa 1 revisada"' },
        { field: "weight", label: "Peso", previous: "1", next: "3" },
      ]),
      'Tarefa "Tarefa 1 revisada" atualizada (2 campos).',
    );
  });

  it("sem mudanças efetivas, mantém o nome no cabeçalho", () => {
    assert.equal(structureUpdateSummary("marco", "Homologação", []), 'Marco "Homologação" atualizado.');
  });
});

describe("structureUpdatePayload", () => {
  it("serializa fieldChanges com código e rótulo", () => {
    assert.deepEqual(
      structureUpdatePayload([
        { field: "name", label: "Nome", previous: '"A"', next: '"B"' },
      ]),
      {
        kind: "STRUCTURE",
        fieldChanges: [{ field: "name", label: "Nome", previous: '"A"', next: '"B"' }],
      },
    );
  });
});

describe("pushPersonChange", () => {
  it("registra troca de pessoa mesmo com rótulos iguais", () => {
    const changes: StructureFieldChange[] = [];
    pushPersonChange(changes, "assigneeId", "u1", "u2", '"Usuário"', '"Usuário"');
    assert.equal(changes.length, 1);
    pushPersonChange(changes, "assigneeId", "u1", "u1", '"Usuário"', '"Usuário"');
    assert.equal(changes.length, 1);
  });
});
