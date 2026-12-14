import type { projectMembers, projects, user } from "../../../db/schema";
import type { ProjectArchiveReason, ProjectMemberRole } from "../schemas/projects.schema";

export type ProjectRow = typeof projects.$inferSelect;
/** Linha de participante. `functionId` é opcional aqui para os testes e fixtures que não usam funções do catálogo. */
export type ProjectMemberRow = Omit<typeof projectMembers.$inferSelect, "functionId"> & { functionId?: string | null };
export type UserRow = typeof user.$inferSelect;

export type CreateProjectInput = {
  name: string;
  description?: string | null;
  glpiTicketId?: string | null;
  classification?: ProjectRow["classification"];
  ownerId?: string;
  status?: ProjectRow["status"];
};

export type UpdateProjectInput = {
  name?: string;
  description?: string | null;
  glpiTicketId?: string | null;
  pmoGlpiTicketId?: string | null;
  classification?: ProjectRow["classification"];
  ownerId?: string;
  status?: ProjectRow["status"];
};

export type AddProjectMemberInput = {
  userId: string;
  role: ProjectMemberRole;
  /** Função do catálogo (só com o acesso de Observador). */
  functionId?: string | null;
};

export type UserSummaryDto = {
  id: string;
  name: string;
  email: string;
  role: string;
};

export type ProjectDto = {
  id: string;
  name: string;
  description: string | null;
  glpiTicketId: string | null;
  pmoGlpiTicketId: string | null;
  classification: ProjectRow["classification"];
  ownerId: string;
  status: ProjectRow["status"];
  /** Estado operacional vigente (NORMAL / PAUSADO / PARALISADO), independente da saúde. */
  operationalState: ProjectRow["operationalState"];
  baselineStartAt: string | null;
  baselineEndAt: string | null;
  plannedStartAt: string | null;
  plannedEndAt: string | null;
  /** Instantâneo ISO do arquivamento; null = projeto ativo na lista. */
  archivedAt: string | null;
  archivedBy: string | null;
  /**
   * Usuário de `archived_by` (tabela user). Null se não arquivado ou se o usuário
   * não puder ser resolvido (inconsistência histórica) — a UI não inventa pela equipe.
   */
  archivedByUser: UserSummaryDto | null;
  /** Null = arquivamento legado (antes da justificativa obrigatória) ou nunca arquivado com motivo. */
  archiveReason: ProjectArchiveReason | null;
  archiveReasonLabel: string | null;
  archiveJustification: string | null;
  archiveOtherDescription: string | null;
  lastRestoredAt: string | null;
  lastRestoredBy: string | null;
  createdAt: string;
  updatedAt: string;
};

export type ProjectArchiveDto = {
  projectId: string;
  archivedAt: string;
  archivedBy: string;
  archiveReason: ProjectArchiveReason;
  archiveReasonLabel: string;
  archiveJustification: string;
  archiveOtherDescription: string | null;
};

export type ArchiveProjectInput = {
  reason: string;
  justification: string;
  otherDescription?: string;
};

export type ProjectListItemDto = ProjectDto & {
  isOwner: boolean;
  roles: ProjectMemberRole[];
};

export type ProjectDetailDto = ProjectDto & {
  owner: UserSummaryDto;
  isOwner: boolean;
  roles: ProjectMemberRole[];
};

export type ProjectMemberDto = {
  id: string;
  projectId: string;
  userId: string;
  role: ProjectMemberRole;
  /** Função do catálogo exibida no lugar do rótulo do acesso; nula nos papéis de acesso comuns. */
  function: { id: string; name: string } | null;
  createdAt: string;
  user: UserSummaryDto;
};

export function uniqueRoles(roles: ProjectMemberRole[]): ProjectMemberRole[] {
  return [...new Set(roles)];
}

export function toUserSummary(row: UserRow): UserSummaryDto {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
  };
}

export function toProjectDto(row: ProjectRow, archivedByUser: UserRow | null = null): ProjectDto {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    glpiTicketId: row.glpiTicketId,
    pmoGlpiTicketId: row.pmoGlpiTicketId,
    classification: row.classification ?? null,
    ownerId: row.ownerId,
    status: row.status,
    operationalState: row.operationalState,
    baselineStartAt: row.baselineStartAt?.toISOString() ?? null,
    baselineEndAt: row.baselineEndAt?.toISOString() ?? null,
    plannedStartAt: row.plannedStartAt?.toISOString() ?? null,
    plannedEndAt: row.plannedEndAt?.toISOString() ?? null,
    archivedAt: row.archivedAt?.toISOString() ?? null,
    archivedBy: row.archivedBy ?? null,
    archivedByUser: archivedByUser ? toUserSummary(archivedByUser) : null,
    archiveReason: (row.archiveReason as ProjectArchiveReason | null) ?? null,
    archiveReasonLabel: row.archiveReasonLabel ?? null,
    archiveJustification: row.archiveJustification ?? null,
    archiveOtherDescription: row.archiveOtherDescription ?? null,
    lastRestoredAt: row.lastRestoredAt?.toISOString() ?? null,
    lastRestoredBy: row.lastRestoredBy ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function toProjectListItem(
  row: ProjectRow,
  actorId: string,
  roles: ProjectMemberRole[],
  archivedByUser: UserRow | null = null,
): ProjectListItemDto {
  return {
    ...toProjectDto(row, archivedByUser),
    isOwner: row.ownerId === actorId,
    roles: uniqueRoles(roles),
  };
}

export function toProjectDetail(
  row: ProjectRow,
  owner: UserRow,
  actorId: string,
  roles: ProjectMemberRole[],
  archivedByUser: UserRow | null = null,
): ProjectDetailDto {
  return {
    ...toProjectDto(row, archivedByUser),
    owner: toUserSummary(owner),
    isOwner: row.ownerId === actorId,
    roles: uniqueRoles(roles),
  };
}

export function toProjectMemberDto(
  row: ProjectMemberRow,
  memberUser: UserRow,
  fn: { id: string; name: string } | null = null,
): ProjectMemberDto {
  return {
    id: row.id,
    projectId: row.projectId,
    userId: row.userId,
    role: row.role,
    function: fn,
    createdAt: row.createdAt.toISOString(),
    user: toUserSummary(memberUser),
  };
}
