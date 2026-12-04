import { randomUUID } from "node:crypto";

import { HttpError } from "../../../lib/http-error";
import type { AuthUser } from "../../../lib/session";
import {
  historicalOptionLabel,
  requireActiveConfigurationOption,
  type ConfigurationOptionLookup,
} from "../../platform-admin/configuration-option-guard";
import type { ProjectRepos } from "../repositories/contracts";
import { assertCanView, loadProjectAccess } from "../use-cases/shared";
import {
  canApprovePause,
  canDecideEscalatedPause,
  canExtendPause,
  canRegisterParalysis,
  canRequestPause,
  canResolveParalysis,
  canResumeFromPause,
} from "./operational.authorization";
import type { OperationalEpisodeRow, OperationalEpisodesRepository } from "./operational.repository";
import type {
  DecidePauseBody,
  EscalatePauseBody,
  ExtendPauseBody,
  OperationalEpisodeDto,
  RegisterParalysisBody,
  RequestPauseBody,
  ResolveParalysisBody,
  ResumePauseBody,
} from "./operational.schema";
import {
  canEnterOperationalFlow,
  isPauseReviewDue,
  pauseDurationDays,
  resolveEpisodeStatusForReview,
  type OperationalState,
} from "./operational-state";

export type OperationalRepos = ProjectRepos & {
  episodes: OperationalEpisodesRepository;
};

export type OperationalTransactionRunner = <T>(
  fn: (repos: OperationalRepos) => Promise<T>,
) => Promise<T>;

export type OperationalUseCaseDeps = {
  repos: OperationalRepos;
  runInTransaction: OperationalTransactionRunner;
  configurationOptions: ConfigurationOptionLookup;
  getCurrentDelayDays?: (projectId: string) => Promise<number>;
};

function toDto(row: OperationalEpisodeRow, now = new Date()): OperationalEpisodeDto {
  const status = resolveEpisodeStatusForReview({
    kind: row.kind,
    status: row.status,
    reviewAt: row.reviewAt,
    now,
  });
  return {
    id: row.id,
    projectId: row.projectId,
    kind: row.kind,
    status,
    reasonCode: row.reasonCode,
    reasonLabel: historicalOptionLabel({ code: row.reasonCode, snapshotLabel: row.reasonLabel }),
    justification: row.justification,
    institutionalImpact: row.institutionalImpact,
    scheduleImpact: row.scheduleImpact,
    plannedStartAt: row.plannedStartAt?.toISOString() ?? null,
    actualStartAt: row.actualStartAt?.toISOString() ?? null,
    plannedResumeAt: row.plannedResumeAt?.toISOString() ?? null,
    reviewAt: row.reviewAt?.toISOString() ?? null,
    actualEndAt: row.actualEndAt?.toISOString() ?? null,
    frozenDelayDaysSnapshot: row.frozenDelayDaysSnapshot,
    frozenDurationDays: row.frozenDurationDays,
    resolutionOwnerId: row.resolutionOwnerId,
    resolutionOwnerKind:
      row.resolutionOwnerKind === "FORNECEDOR" ||
      row.resolutionOwnerKind === "SETOR_IGEPPS" ||
      row.resolutionOwnerKind === "INSTITUICAO_EXTERNA" ||
      row.resolutionOwnerKind === "UNIDADE_EXTERNA"
        ? row.resolutionOwnerKind
        : null,
    resolutionOwnerLabel: row.resolutionOwnerLabel,
    remedies: row.remedies,
    dependencies: row.dependencies,
    resolutionNote: row.resolutionNote,
    requestedBy: row.requestedBy,
    reviewedBy: row.reviewedBy,
    reviewedAt: row.reviewedAt?.toISOString() ?? null,
    decisionNote: row.decisionNote,
    escalatedTo: row.escalatedTo,
    escalatedAt: row.escalatedAt?.toISOString() ?? null,
    reviewDue: isPauseReviewDue({ kind: row.kind, status: row.status, reviewAt: row.reviewAt, now }),
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function parseDate(value: string | undefined, label: string): Date | undefined {
  if (!value) return undefined;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    throw new HttpError(400, `${label} inválida.`, "INVALID_DATE");
  }
  return date;
}

function assertPauseDates(plannedResumeAt: Date, reviewAt: Date) {
  if (reviewAt.getTime() > plannedResumeAt.getTime()) {
    throw new HttpError(
      400,
      "A data de revisão deve ser anterior ou igual à previsão de retomada.",
      "REVIEW_AFTER_RESUME",
    );
  }
}

async function assertNoOpenEpisode(episodes: OperationalEpisodesRepository, projectId: string) {
  const open = await episodes.findOpenByProject(projectId);
  if (open) {
    throw new HttpError(
      409,
      "Já existe uma solicitação ou episódio operacional em aberto neste projeto.",
      "OPERATIONAL_EPISODE_OPEN",
    );
  }
}

const INTERNAL_OWNER_ROLES = new Set([
  "DONO_PROJETO",
  "GESTOR",
  "PO",
  "DESENVOLVEDOR",
  "RESPONSAVEL_TECNICO",
]);

/** Perfis globais institucionais (não ADMIN técnico, não FORNECEDOR). */
const INTERNAL_GLOBAL_ROLES = new Set(["PMO", "COORDENADOR", "GESTOR", "COLABORADOR"]);

/** Garante que o tipo do responsável e o userId informado são compatíveis com o vínculo no projeto. */
async function assertResolutionOwner(
  repos: OperationalRepos,
  projectId: string,
  input: Pick<RegisterParalysisBody, "resolutionOwnerKind" | "resolutionOwnerId" | "resolutionOwnerLabel">,
) {
  const ownerId = input.resolutionOwnerId?.trim() || null;
  const label = input.resolutionOwnerLabel?.trim() || null;
  if (!ownerId && !label) {
    throw new HttpError(
      400,
      "Informe o responsável pela resolução (cadastro ou texto).",
      "RESOLUTION_OWNER_REQUIRED",
    );
  }

  if (!ownerId) {
    return;
  }

  if (input.resolutionOwnerKind === "INSTITUICAO_EXTERNA" || input.resolutionOwnerKind === "UNIDADE_EXTERNA") {
    throw new HttpError(
      400,
      "Responsáveis externos devem ser informados por texto, sem vínculo de usuário.",
      "RESOLUTION_OWNER_KIND_MISMATCH",
    );
  }

  const members = await repos.members.listByProject(projectId);
  const rows = members.filter((row) => row.member.userId === ownerId);
  const roles = rows.map((row) => row.member.role);
  const ownerUser = rows[0]?.user;

  if (roles.length === 0 || !ownerUser) {
    throw new HttpError(
      400,
      "O responsável selecionado não participa deste projeto.",
      "RESOLUTION_OWNER_NOT_MEMBER",
    );
  }

  if (!ownerUser.isActive) {
    throw new HttpError(
      400,
      "O responsável selecionado está inativo.",
      "RESOLUTION_OWNER_INACTIVE",
    );
  }

  if (input.resolutionOwnerKind === "FORNECEDOR") {
    if (!roles.includes("FORNECEDOR") || ownerUser.role !== "FORNECEDOR") {
      throw new HttpError(
        400,
        "Para o tipo Fornecedor, selecione um participante cujo perfil global e vínculo no projeto sejam de fornecedor.",
        "RESOLUTION_OWNER_KIND_MISMATCH",
      );
    }
  }

  if (input.resolutionOwnerKind === "SETOR_IGEPPS") {
    if (!roles.some((role) => INTERNAL_OWNER_ROLES.has(role)) || !INTERNAL_GLOBAL_ROLES.has(ownerUser.role)) {
      throw new HttpError(
        400,
        "Para o setor interno, selecione um usuário institucional elegível com vínculo operacional no projeto.",
        "RESOLUTION_OWNER_KIND_MISMATCH",
      );
    }
  }
}

export function makeRequestPauseUseCase(deps: OperationalUseCaseDeps) {
  return async function requestPause(actor: AuthUser, projectId: string, input: RequestPauseBody) {
    const { project, context } = await loadProjectAccess(deps.repos, actor, projectId);
    if (!canRequestPause(context)) {
      throw new HttpError(403, "Sem permissão para solicitar pausa.", "FORBIDDEN");
    }
    if (!canEnterOperationalFlow({ status: project.status, archivedAt: project.archivedAt })) {
      throw new HttpError(409, "Projetos concluídos ou arquivados não podem ser pausados.", "PROJECT_NOT_PAUSABLE");
    }
    if (project.operationalState !== "NORMAL") {
      throw new HttpError(409, "O projeto já está pausado ou paralisado.", "PROJECT_NOT_NORMAL");
    }

    const reason = await requireActiveConfigurationOption(
      deps.configurationOptions,
      "OPERATIONAL_PAUSE_REASON",
      input.reasonCode,
    );
    const plannedResumeAt = parseDate(input.plannedResumeAt, "Previsão de retomada")!;
    const reviewAt = parseDate(input.reviewAt, "Data de revisão")!;
    assertPauseDates(plannedResumeAt, reviewAt);
    await assertNoOpenEpisode(deps.repos.episodes, projectId);

    const episode = await deps.runInTransaction(async (tx) => {
      const row = await tx.episodes.create({
        id: randomUUID(),
        projectId,
        kind: "PAUSA",
        status: "SOLICITADA",
        reasonCode: reason.code,
        reasonLabel: reason.label,
        justification: input.justification.trim(),
        institutionalImpact: input.institutionalImpact?.trim() || null,
        scheduleImpact: input.scheduleImpact?.trim() || null,
        plannedStartAt: parseDate(input.plannedStartAt, "Início previsto") ?? null,
        plannedResumeAt,
        reviewAt,
        requestedBy: actor.id,
      });
      await tx.audit.create({
        projectId,
        entityType: "PROJECT",
        entityId: projectId,
        action: "UPDATE",
        summary: `Solicitação de pausa do projeto "${project.name}".`,
        payload: {
          kind: "PROJECT_PAUSE_REQUEST",
          episodeId: row.id,
          reasonCode: row.reasonCode,
          reasonLabel: row.reasonLabel,
          plannedResumeAt: plannedResumeAt.toISOString(),
          reviewAt: reviewAt.toISOString(),
          justification: row.justification,
        },
        actorId: actor.id,
      });
      return row;
    });

    return toDto(episode);
  };
}

export function makeDecidePauseUseCase(deps: {
  repos: OperationalRepos;
  runInTransaction: OperationalTransactionRunner;
  /** Atraso corrente no momento da efetivação (congelamento). */
  getCurrentDelayDays: (projectId: string) => Promise<number>;
}) {
  return async function decidePause(
    actor: AuthUser,
    projectId: string,
    episodeId: string,
    input: DecidePauseBody,
    now = new Date(),
  ) {
    const { project, context } = await loadProjectAccess(deps.repos, actor, projectId);
    if (!canApprovePause(context)) {
      throw new HttpError(403, "Sem permissão para autorizar pausa.", "FORBIDDEN");
    }

    const episode = await deps.repos.episodes.findById(episodeId);
    if (!episode || episode.projectId !== projectId || episode.kind !== "PAUSA") {
      throw new HttpError(404, "Solicitação de pausa não encontrada.", "EPISODE_NOT_FOUND");
    }
    if (episode.status !== "SOLICITADA") {
      throw new HttpError(409, "Esta solicitação já foi decidida.", "EPISODE_NOT_PENDING");
    }
    if (actor.id === episode.requestedBy) {
      throw new HttpError(403, "O solicitante não pode aprovar a própria solicitação.", "SELF_APPROVAL_FORBIDDEN");
    }

    if (input.decision === "REJECT") {
      const updated = await deps.runInTransaction(async (tx) => {
        const row = await tx.episodes.update(episodeId, {
          status: "REJEITADA",
          reviewedBy: actor.id,
          reviewedAt: now,
          decisionNote: input.decisionNote?.trim() || null,
          updatedAt: now,
        });
        await tx.audit.create({
          projectId,
          entityType: "PROJECT",
          entityId: projectId,
          action: "UPDATE",
          summary: `Pausa rejeitada no projeto "${project.name}".`,
          payload: {
            kind: "PROJECT_PAUSE_REJECT",
            episodeId,
            decisionNote: input.decisionNote?.trim() || null,
          },
          actorId: actor.id,
        });
        return row!;
      });
      return toDto(updated, now);
    }

    const actualStartAt = parseDate(input.actualStartAt, "Início efetivo") ?? now;
    const frozenDelayDaysSnapshot = await deps.getCurrentDelayDays(projectId);

    const updated = await deps.runInTransaction(async (tx) => {
      const row = await tx.episodes.update(episodeId, {
        status: "ATIVA",
        actualStartAt,
        frozenDelayDaysSnapshot,
        reviewedBy: actor.id,
        reviewedAt: now,
        decisionNote: input.decisionNote?.trim() || null,
        updatedAt: now,
      });
      await tx.projects.update(projectId, {
        operationalState: "PAUSADO",
        updatedAt: now,
      });
      await tx.audit.create({
        projectId,
        entityType: "PROJECT",
        entityId: projectId,
        action: "UPDATE",
        summary: `Pausa autorizada e efetivada no projeto "${project.name}".`,
        payload: {
          kind: "PROJECT_PAUSE_EFFECTUATE",
          episodeId,
          actualStartAt: actualStartAt.toISOString(),
          plannedResumeAt: episode.plannedResumeAt?.toISOString() ?? null,
          reviewAt: episode.reviewAt?.toISOString() ?? null,
          frozenDelayDaysSnapshot,
        },
        actorId: actor.id,
      });
      return row!;
    });

    return toDto(updated, now);
  };
}

export function makeExtendPauseUseCase(deps: {
  repos: OperationalRepos;
  runInTransaction: OperationalTransactionRunner;
}) {
  return async function extendPause(
    actor: AuthUser,
    projectId: string,
    episodeId: string,
    input: ExtendPauseBody,
    now = new Date(),
  ) {
    const { project, context } = await loadProjectAccess(deps.repos, actor, projectId);
    if (!canExtendPause(context)) {
      throw new HttpError(403, "Sem permissão para prorrogar a pausa.", "FORBIDDEN");
    }
    const episode = await deps.repos.episodes.findById(episodeId);
    if (!episode || episode.projectId !== projectId || episode.kind !== "PAUSA") {
      throw new HttpError(404, "Episódio de pausa não encontrado.", "EPISODE_NOT_FOUND");
    }
    if (episode.status !== "ATIVA" && episode.status !== "AGUARDANDO_REVISAO") {
      throw new HttpError(409, "Só é possível prorrogar uma pausa ativa ou em revisão.", "EPISODE_NOT_ACTIVE");
    }

    const plannedResumeAt = parseDate(input.plannedResumeAt, "Previsão de retomada")!;
    const reviewAt = parseDate(input.reviewAt, "Data de revisão")!;
    assertPauseDates(plannedResumeAt, reviewAt);
    if (reviewAt.getTime() <= now.getTime()) {
      throw new HttpError(400, "A nova data de revisão deve ser futura.", "REVIEW_NOT_FUTURE");
    }

    const updated = await deps.runInTransaction(async (tx) => {
      const row = await tx.episodes.update(episodeId, {
        status: "ATIVA",
        plannedResumeAt,
        reviewAt,
        justification: `${episode.justification}\n\n[Prorrogação] ${input.justification.trim()}`,
        reviewedBy: actor.id,
        reviewedAt: now,
        decisionNote: input.justification.trim(),
        updatedAt: now,
      });
      await tx.audit.create({
        projectId,
        entityType: "PROJECT",
        entityId: projectId,
        action: "UPDATE",
        summary: `Pausa prorrogada no projeto "${project.name}".`,
        payload: {
          kind: "PROJECT_PAUSE_EXTEND",
          episodeId,
          plannedResumeAt: plannedResumeAt.toISOString(),
          reviewAt: reviewAt.toISOString(),
          justification: input.justification.trim(),
        },
        actorId: actor.id,
      });
      return row!;
    });

    return toDto(updated, now);
  };
}

export function makeEscalatePauseUseCase(deps: {
  repos: OperationalRepos;
  runInTransaction: OperationalTransactionRunner;
}) {
  return async function escalatePause(
    actor: AuthUser,
    projectId: string,
    episodeId: string,
    input: EscalatePauseBody,
    now = new Date(),
  ) {
    const { project, context } = await loadProjectAccess(deps.repos, actor, projectId);
    if (!canApprovePause(context) && !canDecideEscalatedPause(context)) {
      throw new HttpError(403, "Sem permissão para escalonar a pausa.", "FORBIDDEN");
    }
    const episode = await deps.repos.episodes.findById(episodeId);
    if (!episode || episode.projectId !== projectId || episode.kind !== "PAUSA") {
      throw new HttpError(404, "Episódio de pausa não encontrado.", "EPISODE_NOT_FOUND");
    }
    if (episode.status !== "ATIVA" && episode.status !== "AGUARDANDO_REVISAO") {
      throw new HttpError(409, "Só é possível escalonar uma pausa ativa ou em revisão.", "EPISODE_NOT_ACTIVE");
    }

    const updated = await deps.runInTransaction(async (tx) => {
      const row = await tx.episodes.update(episodeId, {
        status: "AGUARDANDO_REVISAO",
        escalatedTo: input.escalatedToUserId ?? null,
        escalatedAt: now,
        decisionNote: input.justification.trim(),
        updatedAt: now,
      });
      await tx.audit.create({
        projectId,
        entityType: "PROJECT",
        entityId: projectId,
        action: "UPDATE",
        summary: `Pausa encaminhada para deliberação superior no projeto "${project.name}".`,
        payload: {
          kind: "PROJECT_PAUSE_ESCALATE",
          episodeId,
          justification: input.justification.trim(),
          escalatedTo: input.escalatedToUserId ?? null,
        },
        actorId: actor.id,
      });
      return row!;
    });

    return toDto(updated, now);
  };
}

export function makeResumePauseUseCase(deps: {
  repos: OperationalRepos;
  runInTransaction: OperationalTransactionRunner;
}) {
  return async function resumePause(
    actor: AuthUser,
    projectId: string,
    episodeId: string,
    input: ResumePauseBody,
    now = new Date(),
  ) {
    const { project, context } = await loadProjectAccess(deps.repos, actor, projectId);
    if (!canResumeFromPause(context)) {
      throw new HttpError(403, "Sem permissão para retomar o projeto.", "FORBIDDEN");
    }
    const episode = await deps.repos.episodes.findById(episodeId);
    if (!episode || episode.projectId !== projectId || episode.kind !== "PAUSA") {
      throw new HttpError(404, "Episódio de pausa não encontrado.", "EPISODE_NOT_FOUND");
    }
    if (episode.status !== "ATIVA" && episode.status !== "AGUARDANDO_REVISAO") {
      throw new HttpError(409, "Só é possível retomar uma pausa ativa ou em revisão.", "EPISODE_NOT_ACTIVE");
    }
    if (project.operationalState !== "PAUSADO") {
      throw new HttpError(409, "O projeto não está pausado.", "PROJECT_NOT_PAUSED");
    }

    const actualEndAt = parseDate(input.actualEndAt, "Data de retomada") ?? now;
    const actualStartAt = episode.actualStartAt ?? episode.createdAt;
    const frozenDurationDays = pauseDurationDays({ actualStartAt, actualEndAt });

    const updated = await deps.runInTransaction(async (tx) => {
      const row = await tx.episodes.update(episodeId, {
        status: "ENCERRADA",
        actualEndAt,
        frozenDurationDays,
        resolutionNote: input.continuityNotes?.trim() || null,
        decisionNote: input.justification.trim(),
        reviewedBy: actor.id,
        reviewedAt: now,
        updatedAt: now,
      });
      await tx.projects.update(projectId, {
        operationalState: "NORMAL",
        updatedAt: now,
      });
      await tx.audit.create({
        projectId,
        entityType: "PROJECT",
        entityId: projectId,
        action: "UPDATE",
        summary: `Projeto "${project.name}" retomado após pausa.`,
        payload: {
          kind: "PROJECT_RESUME",
          episodeId,
          actualEndAt: actualEndAt.toISOString(),
          frozenDurationDays,
          justification: input.justification.trim(),
          continuityNotes: input.continuityNotes?.trim() || null,
        },
        actorId: actor.id,
      });
      return row!;
    });

    return toDto(updated, now);
  };
}

export function makeRegisterParalysisUseCase(deps: OperationalUseCaseDeps) {
  return async function registerParalysis(actor: AuthUser, projectId: string, input: RegisterParalysisBody, now = new Date()) {
    const { project, context } = await loadProjectAccess(deps.repos, actor, projectId);
    if (!canRegisterParalysis(context)) {
      throw new HttpError(403, "Sem permissão para registrar paralisação.", "FORBIDDEN");
    }
    if (!canEnterOperationalFlow({ status: project.status, archivedAt: project.archivedAt })) {
      throw new HttpError(409, "Projetos concluídos ou arquivados não podem ser paralisados.", "PROJECT_NOT_PAUSABLE");
    }
    if (project.operationalState !== "NORMAL") {
      throw new HttpError(409, "O projeto já está pausado ou paralisado.", "PROJECT_NOT_NORMAL");
    }
    const reason = await requireActiveConfigurationOption(
      deps.configurationOptions,
      "OPERATIONAL_PARALYSIS_REASON",
      input.reasonCode,
    );
    await assertNoOpenEpisode(deps.repos.episodes, projectId);
    await assertResolutionOwner(deps.repos, projectId, input);

    const actualStartAt = parseDate(input.plannedStartAt, "Início") ?? now;

    const episode = await deps.runInTransaction(async (tx) => {
      const row = await tx.episodes.create({
        id: randomUUID(),
        projectId,
        kind: "PARALISACAO",
        status: "ATIVA",
        reasonCode: reason.code,
        reasonLabel: reason.label,
        justification: input.justification.trim(),
        institutionalImpact: input.institutionalImpact?.trim() || null,
        plannedStartAt: actualStartAt,
        actualStartAt,
        plannedResumeAt: parseDate(input.plannedResumeAt, "Previsão de solução") ?? null,
        resolutionOwnerId: input.resolutionOwnerId ?? null,
        resolutionOwnerKind: input.resolutionOwnerKind,
        resolutionOwnerLabel: input.resolutionOwnerLabel?.trim() || null,
        remedies: input.remedies?.trim() || null,
        dependencies: input.dependencies?.trim() || null,
        requestedBy: actor.id,
        reviewedBy: actor.id,
        reviewedAt: now,
      });
      await tx.projects.update(projectId, {
        operationalState: "PARALISADO",
        updatedAt: now,
      });
      await tx.audit.create({
        projectId,
        entityType: "PROJECT",
        entityId: projectId,
        action: "UPDATE",
        summary: `Paralisação registrada no projeto "${project.name}".`,
        payload: {
          kind: "PROJECT_PARALYSIS_REGISTER",
          episodeId: row.id,
          reasonCode: row.reasonCode,
          reasonLabel: row.reasonLabel,
          justification: row.justification,
          resolutionOwnerId: row.resolutionOwnerId,
          resolutionOwnerKind: row.resolutionOwnerKind,
          resolutionOwnerLabel: row.resolutionOwnerLabel,
        },
        actorId: actor.id,
      });
      return row;
    });

    return toDto(episode, now);
  };
}

export function makeResolveParalysisUseCase(deps: {
  repos: OperationalRepos;
  runInTransaction: OperationalTransactionRunner;
}) {
  return async function resolveParalysis(
    actor: AuthUser,
    projectId: string,
    episodeId: string,
    input: ResolveParalysisBody,
    now = new Date(),
  ) {
    const { project, context } = await loadProjectAccess(deps.repos, actor, projectId);
    if (!canResolveParalysis(context)) {
      throw new HttpError(403, "Sem permissão para encerrar a paralisação.", "FORBIDDEN");
    }
    const episode = await deps.repos.episodes.findById(episodeId);
    if (!episode || episode.projectId !== projectId || episode.kind !== "PARALISACAO") {
      throw new HttpError(404, "Paralisação não encontrada.", "EPISODE_NOT_FOUND");
    }
    if (episode.status !== "ATIVA") {
      throw new HttpError(409, "Esta paralisação já foi encerrada.", "EPISODE_NOT_ACTIVE");
    }
    if (project.operationalState !== "PARALISADO") {
      throw new HttpError(409, "O projeto não está paralisado.", "PROJECT_NOT_PARALYZED");
    }

    const actualEndAt = parseDate(input.actualEndAt, "Data da solução") ?? now;

    const updated = await deps.runInTransaction(async (tx) => {
      const row = await tx.episodes.update(episodeId, {
        status: "ENCERRADA",
        actualEndAt,
        resolutionNote: input.resolutionNote.trim(),
        reviewedBy: actor.id,
        reviewedAt: now,
        updatedAt: now,
      });
      await tx.projects.update(projectId, {
        operationalState: "NORMAL" satisfies OperationalState,
        updatedAt: now,
      });
      await tx.audit.create({
        projectId,
        entityType: "PROJECT",
        entityId: projectId,
        action: "UPDATE",
        summary: `Paralisação encerrada no projeto "${project.name}".`,
        payload: {
          kind: "PROJECT_PARALYSIS_RESOLVE",
          episodeId,
          resolutionNote: input.resolutionNote.trim(),
          actualEndAt: actualEndAt.toISOString(),
        },
        actorId: actor.id,
      });
      return row!;
    });

    return toDto(updated, now);
  };
}

export function makeRestoreOrphanOperationalStateUseCase(deps: {
  repos: OperationalRepos;
  runInTransaction: OperationalTransactionRunner;
}) {
  return async function restoreOrphanOperationalState(
    actor: AuthUser,
    projectId: string,
    input: { justification: string },
    now = new Date(),
  ) {
    const { project, context } = await loadProjectAccess(deps.repos, actor, projectId);
    if (project.operationalState === "NORMAL") {
      throw new HttpError(409, "O projeto já está em execução normal.", "PROJECT_ALREADY_NORMAL");
    }
    if (project.operationalState === "PAUSADO" && !canResumeFromPause(context)) {
      throw new HttpError(403, "Sem permissão para retomar o projeto.", "FORBIDDEN");
    }
    if (project.operationalState === "PARALISADO" && !canResolveParalysis(context)) {
      throw new HttpError(403, "Sem permissão para encerrar a paralisação.", "FORBIDDEN");
    }

    const open = await deps.repos.episodes.findOpenByProject(projectId);
    if (open) {
      throw new HttpError(
        409,
        "Há um episódio operacional em aberto. Use retomar ou encerrar nesse episódio.",
        "OPERATIONAL_EPISODE_OPEN",
      );
    }

    const previous = project.operationalState;
    await deps.runInTransaction(async (tx) => {
      await tx.projects.update(projectId, {
        operationalState: "NORMAL",
        // Status SUSPENSO é legado; ao restaurar, volta para execução.
        ...(project.status === "SUSPENSO" ? { status: "EM_EXECUCAO" as const } : {}),
        updatedAt: now,
      });
      await tx.audit.create({
        projectId,
        entityType: "PROJECT",
        entityId: projectId,
        action: "UPDATE",
        summary: `Estado operacional legado restaurado no projeto "${project.name}" (${previous} → NORMAL).`,
        payload: {
          kind: "PROJECT_OPERATIONAL_RESTORE_ORPHAN",
          previousState: previous,
          previousStatus: project.status,
          justification: input.justification.trim(),
        },
        actorId: actor.id,
      });
    });

    return { operationalState: "NORMAL" as const, previousState: previous };
  };
}

export function makeListOperationalEpisodesUseCase(deps: { repos: OperationalRepos }) {
  return async function listOperationalEpisodes(actor: AuthUser, projectId: string, now = new Date()) {
    const { project, context } = await loadProjectAccess(deps.repos, actor, projectId);
    assertCanView(context);

    const rows = await deps.repos.episodes.listByProject(projectId);
    // Marca revisões vencidas sem gravar em massa aqui — a UI e o scheduler usam reviewDue.
    for (const row of rows) {
      if (
        row.kind === "PAUSA" &&
        row.status === "ATIVA" &&
        isPauseReviewDue({ kind: row.kind, status: row.status, reviewAt: row.reviewAt, now })
      ) {
        await deps.repos.episodes.update(row.id, { status: "AGUARDANDO_REVISAO", updatedAt: now });
      }
    }
    const refreshed = await deps.repos.episodes.listByProject(projectId);
    const open = refreshed.some((row) =>
      row.status === "SOLICITADA" || row.status === "ATIVA" || row.status === "AGUARDANDO_REVISAO",
    );
    return {
      data: refreshed.map((row) => toDto(row, now)),
      operationalState: project.operationalState,
      orphanOperationalState: project.operationalState !== "NORMAL" && !open,
    };
  };
}
