import { randomUUID } from "node:crypto";

import { and, eq, inArray, isNull } from "drizzle-orm";

import {
  executiveFollowupNotifications,
  notificationDeliveries,
  notificationRuns,
  projectMembers,
  projectOperationalEpisodes,
  projects,
  user,
} from "../../../db/schema";
import type { Database } from "../../../db/types";
import { civilDay } from "../../eap/use-cases/executive-cycle";

export type OperationalNotifyEvent =
  | "PAUSE_REQUESTED"
  | "PAUSE_APPROVED"
  | "PAUSE_REJECTED"
  | "PAUSE_EFFECTUATED"
  | "PAUSE_REVIEW_SOON"
  | "PAUSE_REVIEW_DUE"
  | "PAUSE_EXTENDED"
  | "PAUSE_RESUMED"
  | "PAUSE_ESCALATED"
  | "PARALYSIS_REGISTERED"
  | "PARALYSIS_RESOLVED"
  | "IMPEDIMENT_UPDATED";

type NotifyInput = {
  projectId: string;
  projectName: string;
  event: OperationalNotifyEvent;
  episodeId: string;
  dedupeKey: string;
  title: string;
  body: string;
  now?: Date;
  runId?: string;
};

type Recipient = {
  userId: string;
  name: string;
  email: string;
  role: string;
};

/**
 * Destinatários operacionais: dono/gestor do projeto + PMO e Coordenadores ativos.
 * Não depende das regras semanais (PREVENTIVE/OVERDUE/ESCALATION).
 */
async function resolveOperationalRecipients(database: Database, projectId: string): Promise<Recipient[]> {
  const owners = await database
    .select({
      userId: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    })
    .from(projectMembers)
    .innerJoin(user, eq(projectMembers.userId, user.id))
    .where(
      and(
        eq(projectMembers.projectId, projectId),
        inArray(projectMembers.role, ["DONO_PROJETO", "GESTOR"]),
        eq(user.isActive, true),
      ),
    );

  const governors = await database
    .select({
      userId: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
    })
    .from(user)
    .where(and(inArray(user.role, ["PMO", "COORDENADOR"]), eq(user.isActive, true)));

  const map = new Map<string, Recipient>();
  for (const row of [...owners, ...governors]) {
    map.set(row.userId, row);
  }
  return [...map.values()];
}

/**
 * Grava notificação OPERATIONAL com chave de duplicidade estável.
 * Retorna true se criou; false se a chave já existia (idempotente).
 */
export async function notifyOperationalEvent(database: Database, input: NotifyInput): Promise<boolean> {
  const now = input.now ?? new Date();
  const existing = await database
    .select({ id: executiveFollowupNotifications.id })
    .from(executiveFollowupNotifications)
    .where(eq(executiveFollowupNotifications.dedupeKey, input.dedupeKey))
    .limit(1);
  if (existing.length > 0) return false;

  const recipients = await resolveOperationalRecipients(database, input.projectId);
  if (recipients.length === 0) return false;

  const runId = input.runId ?? randomUUID();
  const day = civilDay(now);

  await database.insert(notificationRuns).values({
    id: runId,
    mode: "ACTIVE",
    origin: "SCHEDULER",
    status: "COMPLETED",
    actorId: null,
    asOf: now,
    simulatedCutoff: null,
    evaluatedProjects: 1,
    createdNotifications: 1,
    resolvedNotifications: 0,
    issuesSeen: 0,
    summary: { operationalEvent: input.event, episodeId: input.episodeId },
    finishedAt: now,
  });

  const notificationId = randomUUID();
  const inserted = await database
    .insert(executiveFollowupNotifications)
    .values({
      id: notificationId,
      projectId: input.projectId,
      kind: "OPERATIONAL",
      cycleStart: day,
      sequenceStart: null,
      dueDate: day,
      scheduledFor: now,
      dedupeKey: input.dedupeKey,
      title: input.title,
      body: input.body,
      followupSnapshot: {
        operationalEvent: input.event,
        episodeId: input.episodeId,
        projectName: input.projectName,
      },
      runId,
    })
    .onConflictDoNothing({ target: executiveFollowupNotifications.dedupeKey })
    .returning({ id: executiveFollowupNotifications.id });

  if (inserted.length === 0) return false;

  await database.insert(notificationDeliveries).values(
    recipients.map((recipient) => ({
      id: randomUUID(),
      notificationId,
      userId: recipient.userId,
      recipientName: recipient.name,
      recipientEmail: recipient.email,
      recipientRole: recipient.role,
      visibility: "TO" as const,
    })),
  );

  return true;
}

/** Próximas revisões (até N dias) ainda ATIVA — para aviso antecipado idempotente. */
export async function notifyUpcomingPauseReviews(
  database: Database,
  options: { daysAhead?: number; now?: Date } = {},
): Promise<number> {
  const now = options.now ?? new Date();
  const daysAhead = options.daysAhead ?? 3;
  const horizon = new Date(now.getTime() + daysAhead * 24 * 60 * 60 * 1000);

  const rows = await database
    .select({
      episode: projectOperationalEpisodes,
      projectName: projects.name,
    })
    .from(projectOperationalEpisodes)
    .innerJoin(projects, eq(projects.id, projectOperationalEpisodes.projectId))
    .where(
      and(
        eq(projectOperationalEpisodes.kind, "PAUSA"),
        eq(projectOperationalEpisodes.status, "ATIVA"),
        isNull(projectOperationalEpisodes.actualEndAt),
      ),
    );

  let created = 0;
  for (const { episode, projectName } of rows) {
    if (!episode.reviewAt) continue;
    const reviewMs = episode.reviewAt.getTime();
    if (reviewMs <= now.getTime() || reviewMs > horizon.getTime()) continue;

    const ok = await notifyOperationalEvent(database, {
      projectId: episode.projectId,
      projectName,
      event: "PAUSE_REVIEW_SOON",
      episodeId: episode.id,
      dedupeKey: `OPERATIONAL:PAUSE_REVIEW_SOON:${episode.id}:${episode.reviewAt.toISOString()}`,
      title: "Revisão de pausa próxima",
      body: `A pausa do projeto "${projectName}" tem revisão em ${episode.reviewAt.toISOString().slice(0, 10)}.`,
      now,
    });
    if (ok) created += 1;
  }
  return created;
}
