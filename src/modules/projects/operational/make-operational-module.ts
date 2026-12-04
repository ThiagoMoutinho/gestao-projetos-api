import type { Database, DbClient } from "../../../db/types";
import { makeConfigurationOptionLookup } from "../../platform-admin/configuration-option-lookup";
import { DrizzlePlatformAdminRepository } from "../../platform-admin/platform-admin.repository";
import { makeEapRepos } from "../../eap/factories/make-eap-controller";
import { eapDelays } from "../../eap/use-cases/eap-delay";
import { makeProjectRepos } from "../factories/make-projects-controller";
import { makeOperationalController } from "./operational.controller";
import {
  notifyOperationalEvent,
  type OperationalNotifyEvent,
} from "./operational-notifications";
import { DrizzleOperationalEpisodesRepository } from "./operational.repository";
import type { OperationalEpisodeDto } from "./operational.schema";
import type { OperationalRepos, OperationalTransactionRunner } from "./operational.use-cases";
import {
  makeDecidePauseUseCase,
  makeEscalatePauseUseCase,
  makeExtendPauseUseCase,
  makeListOperationalEpisodesUseCase,
  makeRegisterParalysisUseCase,
  makeRequestPauseUseCase,
  makeResolveParalysisUseCase,
  makeRestoreOrphanOperationalStateUseCase,
  makeResumePauseUseCase,
} from "./operational.use-cases";

function makeOperationalRepos(client: DbClient): OperationalRepos {
  return {
    ...makeProjectRepos(client),
    episodes: new DrizzleOperationalEpisodesRepository(client),
  };
}

/** Atraso efetivo atual pela regra única (eapDelays) — snapshot na efetivação da pausa. */
async function loadCurrentDelayDays(database: Database, projectId: string, now = new Date()) {
  const eap = makeEapRepos(database);
  const [phases, tasks, milestones, deliveries] = await Promise.all([
    eap.phases.listByProject(projectId),
    eap.tasks.listByProject(projectId),
    eap.milestones.listByProject(projectId),
    eap.deliveries.listByProject(projectId),
  ]);
  return eapDelays({ phases, tasks, milestones, deliveries, now }).delayDays;
}

function safeNotify(
  database: Database,
  input: {
    projectId: string;
    projectName: string;
    event: OperationalNotifyEvent;
    episode: OperationalEpisodeDto;
    title: string;
    body: string;
  },
) {
  void notifyOperationalEvent(database, {
    projectId: input.projectId,
    projectName: input.projectName,
    event: input.event,
    episodeId: input.episode.id,
    dedupeKey: `OPERATIONAL:${input.event}:${input.episode.id}:${input.episode.updatedAt}`,
    title: input.title,
    body: input.body,
  }).catch(() => undefined);
}

export function makeOperationalModule(database: Database) {
  const repos = makeOperationalRepos(database);
  const configurationOptions = makeConfigurationOptionLookup(new DrizzlePlatformAdminRepository(database));
  const runInTransaction: OperationalTransactionRunner = (fn) =>
    database.transaction((tx) => fn(makeOperationalRepos(tx)));

  const deps = {
    repos,
    runInTransaction,
    configurationOptions,
    getCurrentDelayDays: (projectId: string) => loadCurrentDelayDays(database, projectId),
  };

  const requestPause = makeRequestPauseUseCase(deps);
  const decidePause = makeDecidePauseUseCase(deps);
  const extendPause = makeExtendPauseUseCase(deps);
  const escalatePause = makeEscalatePauseUseCase(deps);
  const resumePause = makeResumePauseUseCase(deps);
  const registerParalysis = makeRegisterParalysisUseCase(deps);
  const resolveParalysis = makeResolveParalysisUseCase(deps);
  const restoreOrphan = makeRestoreOrphanOperationalStateUseCase(deps);

  return makeOperationalController({
    list: makeListOperationalEpisodesUseCase(deps),
    restoreOrphan,
    requestPause: async (actor, projectId, input) => {
      const episode = await requestPause(actor, projectId, input);
      const project = await repos.projects.findById(projectId);
      safeNotify(database, {
        projectId,
        projectName: project?.name ?? "Projeto",
        event: "PAUSE_REQUESTED",
        episode,
        title: "Solicitação de pausa",
        body: `Foi solicitada pausa no projeto "${project?.name ?? projectId}".`,
      });
      return episode;
    },
    decidePause: async (actor, projectId, episodeId, input) => {
      const episode = await decidePause(actor, projectId, episodeId, input);
      const project = await repos.projects.findById(projectId);
      const approved = input.decision === "APPROVE";
      safeNotify(database, {
        projectId,
        projectName: project?.name ?? "Projeto",
        event: approved ? "PAUSE_EFFECTUATED" : "PAUSE_REJECTED",
        episode,
        title: approved ? "Pausa efetivada" : "Pausa rejeitada",
        body: approved
          ? `A pausa do projeto "${project?.name ?? projectId}" foi autorizada e efetivada.`
          : `A solicitação de pausa do projeto "${project?.name ?? projectId}" foi rejeitada.`,
      });
      return episode;
    },
    extendPause: async (actor, projectId, episodeId, input) => {
      const episode = await extendPause(actor, projectId, episodeId, input);
      const project = await repos.projects.findById(projectId);
      safeNotify(database, {
        projectId,
        projectName: project?.name ?? "Projeto",
        event: "PAUSE_EXTENDED",
        episode,
        title: "Pausa prorrogada",
        body: `A pausa do projeto "${project?.name ?? projectId}" foi prorrogada.`,
      });
      return episode;
    },
    escalatePause: async (actor, projectId, episodeId, input) => {
      const episode = await escalatePause(actor, projectId, episodeId, input);
      const project = await repos.projects.findById(projectId);
      safeNotify(database, {
        projectId,
        projectName: project?.name ?? "Projeto",
        event: "PAUSE_ESCALATED",
        episode,
        title: "Pausa escalonada",
        body: `A pausa do projeto "${project?.name ?? projectId}" foi encaminhada ao Coordenador.`,
      });
      return episode;
    },
    resumePause: async (actor, projectId, episodeId, input) => {
      const episode = await resumePause(actor, projectId, episodeId, input);
      const project = await repos.projects.findById(projectId);
      safeNotify(database, {
        projectId,
        projectName: project?.name ?? "Projeto",
        event: "PAUSE_RESUMED",
        episode,
        title: "Projeto retomado",
        body: `O projeto "${project?.name ?? projectId}" foi retomado após pausa.`,
      });
      return episode;
    },
    registerParalysis: async (actor, projectId, input) => {
      const episode = await registerParalysis(actor, projectId, input);
      const project = await repos.projects.findById(projectId);
      safeNotify(database, {
        projectId,
        projectName: project?.name ?? "Projeto",
        event: "PARALYSIS_REGISTERED",
        episode,
        title: "Paralisação registrada",
        body: `Paralisação registrada no projeto "${project?.name ?? projectId}".`,
      });
      return episode;
    },
    resolveParalysis: async (actor, projectId, episodeId, input) => {
      const episode = await resolveParalysis(actor, projectId, episodeId, input);
      const project = await repos.projects.findById(projectId);
      safeNotify(database, {
        projectId,
        projectName: project?.name ?? "Projeto",
        event: "PARALYSIS_RESOLVED",
        episode,
        title: "Paralisação encerrada",
        body: `A paralisação do projeto "${project?.name ?? projectId}" foi encerrada.`,
      });
      return episode;
    },
  });
}

export { loadCurrentDelayDays, makeOperationalRepos };
