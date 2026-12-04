import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { HttpError } from "../../../lib/http-error";
import type { AuthUser } from "../../../lib/session";
import { makeInMemoryConfigurationOptionLookup } from "../../platform-admin/configuration-option-lookup";
import {
  createInMemoryStore,
  makeInMemoryRepos,
  makeUser,
  noPlan,
} from "../test/in-memory";
import type { OperationalEpisodeRow, OperationalEpisodeUpdate, OperationalEpisodesRepository } from "./operational.repository";
import type { OperationalRepos, OperationalTransactionRunner } from "./operational.use-cases";
import {
  makeDecidePauseUseCase,
  makeListOperationalEpisodesUseCase,
  makeRegisterParalysisUseCase,
  makeRequestPauseUseCase,
  makeResolveParalysisUseCase,
  makeRestoreOrphanOperationalStateUseCase,
  makeResumePauseUseCase,
} from "./operational.use-cases";

const operationalCatalog = makeInMemoryConfigurationOptionLookup([
  {
    groupCode: "OPERATIONAL_PAUSE_REASON",
    code: "DEPENDENCIA_EXTERNA",
    label: "Dependência externa",
    isActive: true,
    metadata: {},
  },
  {
    groupCode: "OPERATIONAL_PAUSE_REASON",
    code: "INDISPONIBILIDADE_INFRAESTRUTURA",
    label: "Indisponibilidade de infraestrutura",
    isActive: true,
    metadata: {},
  },
  {
    groupCode: "OPERATIONAL_PAUSE_REASON",
    code: "PAUSA_INATIVA",
    label: "Pausa inativa",
    isActive: false,
    metadata: {},
  },
  {
    groupCode: "OPERATIONAL_PARALYSIS_REASON",
    code: "AGUARDANDO_ENTREGA_FORNECEDOR",
    label: "Aguardando entrega do fornecedor",
    isActive: true,
    metadata: {},
  },
  {
    groupCode: "OPERATIONAL_PARALYSIS_REASON",
    code: "IMPEDIMENTO_TECNICO",
    label: "Impedimento técnico",
    isActive: true,
    metadata: {},
  },
  {
    groupCode: "OPERATIONAL_PARALYSIS_REASON",
    code: "DEPENDENCIA_EXTERNA",
    label: "Dependência externa",
    isActive: true,
    metadata: {},
  },
  {
    groupCode: "OPERATIONAL_PARALYSIS_REASON",
    code: "INDISPONIBILIDADE_INFRAESTRUTURA",
    label: "Indisponibilidade de infraestrutura",
    isActive: true,
    metadata: {},
  },
]);

function actor(role: AuthUser["role"], id: string): AuthUser {
  return { id, name: "Actor", email: `${id}@igepps.test`, role };
}

class InMemoryEpisodes implements OperationalEpisodesRepository {
  readonly rows: OperationalEpisodeRow[] = [];

  async create(data: Parameters<OperationalEpisodesRepository["create"]>[0]) {
    const now = new Date();
    const row = {
      institutionalImpact: null,
      scheduleImpact: null,
      plannedStartAt: null,
      actualStartAt: null,
      plannedResumeAt: null,
      reviewAt: null,
      actualEndAt: null,
      frozenDelayDaysSnapshot: null,
      frozenDurationDays: null,
      resolutionOwnerId: null,
      resolutionOwnerKind: null,
      resolutionOwnerLabel: null,
      remedies: null,
      dependencies: null,
      resolutionNote: null,
      reviewedBy: null,
      reviewedAt: null,
      decisionNote: null,
      escalatedTo: null,
      escalatedAt: null,
      ...data,
      createdAt: now,
      updatedAt: now,
    } as OperationalEpisodeRow;
    this.rows.push(row);
    return row;
  }

  async update(id: string, data: OperationalEpisodeUpdate) {
    const index = this.rows.findIndex((row) => row.id === id);
    if (index < 0) return null;
    this.rows[index] = { ...this.rows[index]!, ...data, updatedAt: data.updatedAt ?? new Date() };
    return this.rows[index]!;
  }

  async findById(id: string) {
    return this.rows.find((row) => row.id === id) ?? null;
  }

  async findOpenByProject(projectId: string) {
    return (
      this.rows.find(
        (row) =>
          row.projectId === projectId &&
          (row.status === "SOLICITADA" || row.status === "ATIVA" || row.status === "AGUARDANDO_REVISAO"),
      ) ?? null
    );
  }

  async listByProject(projectId: string) {
    return this.rows.filter((row) => row.projectId === projectId);
  }

  async listActivePausesWithReviewDue() {
    return [];
  }
}

function setup() {
  const store = createInMemoryStore({
    users: [
      makeUser({ id: "pmo", role: "PMO", name: "PMO" }),
      makeUser({ id: "gestor", role: "GESTOR", name: "Gestor" }),
      makeUser({ id: "fornecedor", role: "FORNECEDOR", name: "Fornecedor" }),
    ],
    projects: [
      {
        id: "proj-1",
        name: "Projeto Alpha",
        description: null,
        glpiTicketId: null,
        pmoGlpiTicketId: null,
        ownerId: "gestor",
        status: "EM_EXECUCAO",
        ...noPlan,
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ],
    members: [
      { id: "m1", projectId: "proj-1", userId: "gestor", role: "GESTOR", functionId: null, createdAt: new Date() },
      { id: "m2", projectId: "proj-1", userId: "fornecedor", role: "FORNECEDOR", functionId: null, createdAt: new Date() },
    ],
  });
  const episodes = new InMemoryEpisodes();
  const repos: OperationalRepos = { ...makeInMemoryRepos(store), episodes };
  const runInTransaction: OperationalTransactionRunner = async (fn) => fn(repos);
  const configurationOptions = operationalCatalog;
  return { store, repos, runInTransaction, configurationOptions };
}

describe("operational use cases — fluxo de pausa", () => {
  it("solicitação não altera estado; aprovação congela e retomada restaura", async () => {
    const { store, repos, runInTransaction, configurationOptions } = setup();
    const requestPause = makeRequestPauseUseCase({ repos, runInTransaction, configurationOptions });
    const decidePause = makeDecidePauseUseCase({
      repos,
      runInTransaction,
      getCurrentDelayDays: async () => 12,
    });
    const resumePause = makeResumePauseUseCase({ repos, runInTransaction });

    const requested = await requestPause(actor("GESTOR", "gestor"), "proj-1", {
      reasonCode: "DEPENDENCIA_EXTERNA",
      justification: "Aguardando liberação orçamentária institucional.",
      plannedResumeAt: "2026-12-20T12:00:00.000Z",
      reviewAt: "2026-12-10T12:00:00.000Z",
    });
    assert.equal(requested.status, "SOLICITADA");
    assert.equal(store.projects[0]!.operationalState, "NORMAL");

    await assert.rejects(
      () => decidePause(actor("GESTOR", "gestor"), "proj-1", requested.id, { decision: "APPROVE" }),
      (error: unknown) => error instanceof HttpError && (error.code === "FORBIDDEN" || error.code === "SELF_APPROVAL_FORBIDDEN"),
    );

    const approved = await decidePause(actor("PMO", "pmo"), "proj-1", requested.id, { decision: "APPROVE" });
    assert.equal(approved.status, "ATIVA");
    assert.equal(approved.frozenDelayDaysSnapshot, 12);
    assert.equal(store.projects[0]!.operationalState, "PAUSADO");

    const resumed = await resumePause(actor("PMO", "pmo"), "proj-1", requested.id, {
      justification: "Orçamento liberado; retomamos a execução imediatamente.",
      actualEndAt: "2026-12-05T12:00:00.000Z",
    });
    assert.equal(resumed.status, "ENCERRADA");
    assert.equal(store.projects[0]!.operationalState, "NORMAL");
  });

  it("impede autoaprovação e alteração direta pelo fornecedor", async () => {
    const { repos, runInTransaction, configurationOptions } = setup();
    const requestPause = makeRequestPauseUseCase({ repos, runInTransaction, configurationOptions });
    const decidePause = makeDecidePauseUseCase({
      repos,
      runInTransaction,
      getCurrentDelayDays: async () => 0,
    });
    const registerParalysis = makeRegisterParalysisUseCase({ repos, runInTransaction, configurationOptions });

    const requested = await requestPause(actor("FORNECEDOR", "fornecedor"), "proj-1", {
      reasonCode: "DEPENDENCIA_EXTERNA",
      justification: "Dependência externa impede a continuidade da entrega.",
      plannedResumeAt: "2026-12-30T12:00:00.000Z",
      reviewAt: "2026-12-15T12:00:00.000Z",
    });

    await assert.rejects(
      () => decidePause(actor("FORNECEDOR", "fornecedor"), "proj-1", requested.id, { decision: "APPROVE" }),
      (error: unknown) => error instanceof HttpError && (error.code === "FORBIDDEN" || error.code === "SELF_APPROVAL_FORBIDDEN"),
    );

    await assert.rejects(
      () =>
        registerParalysis(actor("FORNECEDOR", "fornecedor"), "proj-1", {
          reasonCode: "IMPEDIMENTO_TECNICO",
          justification: "Tentativa de paralisar sem alçada do PMO.",
          resolutionOwnerKind: "FORNECEDOR",
          resolutionOwnerLabel: "Fornecedor X",
        }),
      (error: unknown) => error instanceof HttpError && error.code === "FORBIDDEN",
    );
  });

  it("paralisação mantém estado e exige resolução", async () => {
    const { store, repos, runInTransaction, configurationOptions } = setup();
    const registerParalysis = makeRegisterParalysisUseCase({ repos, runInTransaction, configurationOptions });
    const resolveParalysis = makeResolveParalysisUseCase({ repos, runInTransaction });

    const active = await registerParalysis(actor("PMO", "pmo"), "proj-1", {
      reasonCode: "INDISPONIBILIDADE_INFRAESTRUTURA",
      justification: "Ambiente de homologação indisponível por falha de infraestrutura.",
      resolutionOwnerKind: "SETOR_IGEPPS",
      resolutionOwnerId: "gestor",
      resolutionOwnerLabel: "Gestor",
      remedies: "Abrir chamado e acompanhar restauração.",
    });
    assert.equal(active.status, "ATIVA");
    assert.equal(active.reasonLabel, "Indisponibilidade de infraestrutura");
    assert.equal(active.resolutionOwnerKind, "SETOR_IGEPPS");
    assert.equal(active.resolutionOwnerId, "gestor");
    assert.equal(store.projects[0]!.operationalState, "PARALISADO");

    const closed = await resolveParalysis(actor("PMO", "pmo"), "proj-1", active.id, {
      resolutionNote: "Infraestrutura restabelecida e validada pela equipe técnica.",
    });
    assert.equal(closed.status, "ENCERRADA");
    assert.equal(store.projects[0]!.operationalState, "NORMAL");
  });

  it("paralisação aceita responsável por texto livre", async () => {
    const { repos, runInTransaction, configurationOptions } = setup();
    const registerParalysis = makeRegisterParalysisUseCase({ repos, runInTransaction, configurationOptions });

    const active = await registerParalysis(actor("PMO", "pmo"), "proj-1", {
      reasonCode: "DEPENDENCIA_EXTERNA",
      justification: "Aguardando liberação de acesso pela instituição parceira.",
      resolutionOwnerKind: "INSTITUICAO_EXTERNA",
      resolutionOwnerLabel: "Secretaria de Saúde do Estado",
    });
    assert.equal(active.resolutionOwnerKind, "INSTITUICAO_EXTERNA");
    assert.equal(active.resolutionOwnerLabel, "Secretaria de Saúde do Estado");
    assert.equal(active.resolutionOwnerId, null);
  });

  it("rejeita responsável de usuário incompatível com o tipo", async () => {
    const { store, repos, runInTransaction, configurationOptions } = setup();
    const registerParalysis = makeRegisterParalysisUseCase({ repos, runInTransaction, configurationOptions });

    await assert.rejects(
      () =>
        registerParalysis(actor("PMO", "pmo"), "proj-1", {
          reasonCode: "AGUARDANDO_ENTREGA_FORNECEDOR",
          justification: "Aguardando entrega contratual do fornecedor vinculado.",
          resolutionOwnerKind: "FORNECEDOR",
          resolutionOwnerId: "gestor",
        }),
      (error: unknown) => error instanceof HttpError && error.code === "RESOLUTION_OWNER_KIND_MISMATCH",
    );

    // Gestor com vínculo FORNECEDOR no projeto, mas perfil global GESTOR — não é fornecedor elegível.
    store.members.push({
      id: "m3",
      projectId: "proj-1",
      userId: "gestor",
      role: "FORNECEDOR",
      functionId: null,
      createdAt: new Date(),
    });
    await assert.rejects(
      () =>
        registerParalysis(actor("PMO", "pmo"), "proj-1", {
          reasonCode: "AGUARDANDO_ENTREGA_FORNECEDOR",
          justification: "Vínculo FORNECEDOR sem perfil global de fornecedor.",
          resolutionOwnerKind: "FORNECEDOR",
          resolutionOwnerId: "gestor",
        }),
      (error: unknown) => error instanceof HttpError && error.code === "RESOLUTION_OWNER_KIND_MISMATCH",
    );

    await assert.rejects(
      () =>
        registerParalysis(actor("PMO", "pmo"), "proj-1", {
          reasonCode: "DEPENDENCIA_EXTERNA",
          justification: "Instituição externa não deve receber userId interno.",
          resolutionOwnerKind: "INSTITUICAO_EXTERNA",
          resolutionOwnerId: "fornecedor",
          resolutionOwnerLabel: "Instituição X",
        }),
      (error: unknown) => error instanceof HttpError && error.code === "RESOLUTION_OWNER_KIND_MISMATCH",
    );
  });

  it("paralisação aceita fornecedor participante do projeto", async () => {
    const { repos, runInTransaction, configurationOptions } = setup();
    const registerParalysis = makeRegisterParalysisUseCase({ repos, runInTransaction, configurationOptions });

    const active = await registerParalysis(actor("PMO", "pmo"), "proj-1", {
      reasonCode: "AGUARDANDO_ENTREGA_FORNECEDOR",
      justification: "Aguardando entrega contratual do fornecedor vinculado ao projeto.",
      resolutionOwnerKind: "FORNECEDOR",
      resolutionOwnerId: "fornecedor",
      resolutionOwnerLabel: "Fornecedor",
    });
    assert.equal(active.resolutionOwnerKind, "FORNECEDOR");
    assert.equal(active.resolutionOwnerId, "fornecedor");
  });

  it("rejeita pausa em projeto concluído", async () => {
    const { store, repos, runInTransaction, configurationOptions } = setup();
    store.projects[0]!.status = "CONCLUIDO";
    const requestPause = makeRequestPauseUseCase({ repos, runInTransaction, configurationOptions });
    await assert.rejects(
      () =>
        requestPause(actor("PMO", "pmo"), "proj-1", {
          reasonCode: "DEPENDENCIA_EXTERNA",
          justification: "Não deveria pausar projeto concluído nesta alçada.",
          plannedResumeAt: "2026-12-20T12:00:00.000Z",
          reviewAt: "2026-12-10T12:00:00.000Z",
        }),
      (error: unknown) => error instanceof HttpError && error.code === "PROJECT_NOT_PAUSABLE",
    );
  });

  it("restaura estado legado PAUSADO sem episódio aberto", async () => {
    const { store, repos, runInTransaction } = setup();
    store.projects[0]!.operationalState = "PAUSADO";
    const list = makeListOperationalEpisodesUseCase({ repos });
    const restore = makeRestoreOrphanOperationalStateUseCase({ repos, runInTransaction });

    const listed = await list(actor("PMO", "pmo"), "proj-1");
    assert.equal(listed.orphanOperationalState, true);
    assert.equal(listed.data.length, 0);

    const restored = await restore(actor("PMO", "pmo"), "proj-1", {
      justification: "Projeto legado migrado de SUSPENSO; retomamos a execução.",
    });
    assert.equal(restored.operationalState, "NORMAL");
    assert.equal(store.projects[0]!.operationalState, "NORMAL");
  });

  it("rejeita reasonCode inexistente, de outro grupo ou inativo", async () => {
    const { repos, runInTransaction, configurationOptions } = setup();
    const requestPause = makeRequestPauseUseCase({ repos, runInTransaction, configurationOptions });
    const registerParalysis = makeRegisterParalysisUseCase({ repos, runInTransaction, configurationOptions });

    await assert.rejects(
      () =>
        requestPause(actor("PMO", "pmo"), "proj-1", {
          reasonCode: "NAO_EXISTE",
          justification: "Código inventado não deve passar na API.",
          plannedResumeAt: "2026-12-20T12:00:00.000Z",
          reviewAt: "2026-12-10T12:00:00.000Z",
        }),
      (error: unknown) => error instanceof HttpError && error.code === "CONFIGURATION_OPTION_UNKNOWN",
    );

    await assert.rejects(
      () =>
        requestPause(actor("PMO", "pmo"), "proj-1", {
          reasonCode: "IMPEDIMENTO_TECNICO",
          justification: "Código de paralisação no fluxo de pausa.",
          plannedResumeAt: "2026-12-20T12:00:00.000Z",
          reviewAt: "2026-12-10T12:00:00.000Z",
        }),
      (error: unknown) => error instanceof HttpError && error.code === "CONFIGURATION_OPTION_UNKNOWN",
    );

    await assert.rejects(
      () =>
        requestPause(actor("PMO", "pmo"), "proj-1", {
          reasonCode: "PAUSA_INATIVA",
          justification: "Opção desativada não pode entrar em novo registro.",
          plannedResumeAt: "2026-12-20T12:00:00.000Z",
          reviewAt: "2026-12-10T12:00:00.000Z",
        }),
      (error: unknown) => error instanceof HttpError && error.code === "CONFIGURATION_OPTION_INACTIVE",
    );

    await assert.rejects(
      () =>
        registerParalysis(actor("PMO", "pmo"), "proj-1", {
          reasonCode: "PAUSA_INATIVA",
          justification: "Grupo errado / inexistente para paralisação.",
          resolutionOwnerKind: "INSTITUICAO_EXTERNA",
          resolutionOwnerLabel: "Parceiro",
        }),
      (error: unknown) => error instanceof HttpError && error.code === "CONFIGURATION_OPTION_UNKNOWN",
    );
  });

  it("histórico com código inativado continua exibindo reasonLabel snapshot", async () => {
    const { repos, runInTransaction, configurationOptions } = setup();
    const requestPause = makeRequestPauseUseCase({ repos, runInTransaction, configurationOptions });
    const list = makeListOperationalEpisodesUseCase({ repos });

    const requested = await requestPause(actor("PMO", "pmo"), "proj-1", {
      reasonCode: "DEPENDENCIA_EXTERNA",
      justification: "Registro com snapshot antes de desativar a opção no catálogo.",
      plannedResumeAt: "2026-12-20T12:00:00.000Z",
      reviewAt: "2026-12-10T12:00:00.000Z",
    });
    assert.equal(requested.reasonLabel, "Dependência externa");

    const listed = await list(actor("PMO", "pmo"), "proj-1");
    assert.equal(listed.data[0]?.reasonLabel, "Dependência externa");
  });
});
