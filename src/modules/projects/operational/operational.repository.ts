import { and, desc, eq, inArray } from "drizzle-orm";

import { projectOperationalEpisodes } from "../../../db/schema";
import type { DbClient } from "../../../db/types";
import type { EpisodeKind, EpisodeStatus } from "./operational-state";
import { OPEN_EPISODE_STATUSES } from "./operational-state";

export type OperationalEpisodeRow = typeof projectOperationalEpisodes.$inferSelect;

export type NewOperationalEpisode = {
  id: string;
  projectId: string;
  kind: EpisodeKind;
  status: EpisodeStatus;
  reasonCode: string;
  reasonLabel?: string | null;
  justification: string;
  institutionalImpact?: string | null;
  scheduleImpact?: string | null;
  plannedStartAt?: Date | null;
  actualStartAt?: Date | null;
  plannedResumeAt?: Date | null;
  reviewAt?: Date | null;
  actualEndAt?: Date | null;
  frozenDelayDaysSnapshot?: number | null;
  frozenDurationDays?: number | null;
  resolutionOwnerId?: string | null;
  resolutionOwnerKind?: string | null;
  resolutionOwnerLabel?: string | null;
  remedies?: string | null;
  dependencies?: string | null;
  resolutionNote?: string | null;
  requestedBy: string;
  reviewedBy?: string | null;
  reviewedAt?: Date | null;
  decisionNote?: string | null;
  escalatedTo?: string | null;
  escalatedAt?: Date | null;
};

export type OperationalEpisodeUpdate = Partial<
  Omit<NewOperationalEpisode, "id" | "projectId" | "kind" | "requestedBy">
> & { updatedAt?: Date };

export interface OperationalEpisodesRepository {
  create(data: NewOperationalEpisode): Promise<OperationalEpisodeRow>;
  update(id: string, data: OperationalEpisodeUpdate): Promise<OperationalEpisodeRow | null>;
  findById(id: string): Promise<OperationalEpisodeRow | null>;
  findOpenByProject(projectId: string): Promise<OperationalEpisodeRow | null>;
  listByProject(projectId: string): Promise<OperationalEpisodeRow[]>;
  listActivePausesWithReviewDue(now: Date): Promise<OperationalEpisodeRow[]>;
}

export class DrizzleOperationalEpisodesRepository implements OperationalEpisodesRepository {
  constructor(private readonly client: DbClient) {}

  async create(data: NewOperationalEpisode) {
    const [row] = await this.client.insert(projectOperationalEpisodes).values(data).returning();
    return row!;
  }

  async update(id: string, data: OperationalEpisodeUpdate) {
    const [row] = await this.client
      .update(projectOperationalEpisodes)
      .set(data)
      .where(eq(projectOperationalEpisodes.id, id))
      .returning();
    return row ?? null;
  }

  async findById(id: string) {
    const [row] = await this.client
      .select()
      .from(projectOperationalEpisodes)
      .where(eq(projectOperationalEpisodes.id, id))
      .limit(1);
    return row ?? null;
  }

  async findOpenByProject(projectId: string) {
    const [row] = await this.client
      .select()
      .from(projectOperationalEpisodes)
      .where(
        and(
          eq(projectOperationalEpisodes.projectId, projectId),
          inArray(projectOperationalEpisodes.status, [...OPEN_EPISODE_STATUSES]),
        ),
      )
      .limit(1);
    return row ?? null;
  }

  async listByProject(projectId: string) {
    return this.client
      .select()
      .from(projectOperationalEpisodes)
      .where(eq(projectOperationalEpisodes.projectId, projectId))
      .orderBy(desc(projectOperationalEpisodes.createdAt));
  }

  async listActivePausesWithReviewDue(now: Date) {
    const rows = await this.client
      .select()
      .from(projectOperationalEpisodes)
      .where(
        and(
          eq(projectOperationalEpisodes.kind, "PAUSA"),
          inArray(projectOperationalEpisodes.status, ["ATIVA", "AGUARDANDO_REVISAO"]),
        ),
      );
    return rows.filter((row) => row.reviewAt !== null && row.reviewAt.getTime() <= now.getTime());
  }
}
