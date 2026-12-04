import { randomUUID } from "node:crypto";

import type { Database } from "../../../db/types";
import { isPauseReviewDue } from "./operational-state";
import { makeOperationalRepos } from "./make-operational-module";
import { notifyOperationalEvent } from "./operational-notifications";

export type PromotePauseReviewsResult = {
  evaluated: number;
  promoted: number;
  notified: number;
  skipped: number;
};

/**
 * Promove pausas ATIVA com revisão vencida para AGUARDANDO_REVISAO.
 * Idempotente: episódios já em AGUARDANDO_REVISAO não são promovidos de novo;
 * a notificação usa dedupeKey estável por episódio+data de revisão.
 */
export async function promotePauseReviews(
  database: Database,
  now = new Date(),
): Promise<PromotePauseReviewsResult> {
  const repos = makeOperationalRepos(database);
  const due = await repos.episodes.listActivePausesWithReviewDue(now);
  let promoted = 0;
  let notified = 0;
  let skipped = 0;

  for (const episode of due) {
    if (episode.status === "AGUARDANDO_REVISAO") {
      skipped += 1;
      continue;
    }
    if (
      !isPauseReviewDue({
        kind: episode.kind,
        status: episode.status,
        reviewAt: episode.reviewAt,
        now,
      })
    ) {
      skipped += 1;
      continue;
    }

    await repos.episodes.update(episode.id, {
      status: "AGUARDANDO_REVISAO",
      updatedAt: now,
    });
    promoted += 1;

    const project = await repos.projects.findById(episode.projectId);
    await repos.audit.create({
      projectId: episode.projectId,
      entityType: "PROJECT",
      entityId: episode.projectId,
      action: "UPDATE",
      summary: `Revisão da pausa vencida${project ? ` no projeto "${project.name}"` : ""}.`,
      payload: {
        kind: "PROJECT_PAUSE_REVIEW_DUE",
        episodeId: episode.id,
        reviewAt: episode.reviewAt?.toISOString() ?? null,
        plannedResumeAt: episode.plannedResumeAt?.toISOString() ?? null,
      },
      actorId: episode.requestedBy,
    });

    const created = await notifyOperationalEvent(database, {
      projectId: episode.projectId,
      projectName: project?.name ?? "Projeto",
      event: "PAUSE_REVIEW_DUE",
      episodeId: episode.id,
      dedupeKey: `OPERATIONAL:PAUSE_REVIEW_DUE:${episode.id}:${episode.reviewAt?.toISOString() ?? "none"}`,
      title: "Revisão de pausa vencida",
      body: `A pausa do projeto "${project?.name ?? episode.projectId}" exige decisão: prorrogar, retomar ou escalar ao Coordenador.`,
      now,
      runId: randomUUID(),
    });
    if (created) notified += 1;
  }

  return { evaluated: due.length, promoted, notified, skipped };
}
