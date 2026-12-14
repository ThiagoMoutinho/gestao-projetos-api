import type {
  ProjectMemberRow,
  ProjectRow,
  UserRow,
} from "../dtos/projects.dto";
import type { ProjectMemberRole } from "../schemas/projects.schema";

export type NewProjectRecord = {
  id: string;
  name: string;
  description: string | null;
  glpiTicketId: string | null;
  classification: ProjectRow["classification"];
  ownerId: string;
  status: ProjectRow["status"];
};

export type ProjectUpdateRecord = {
  name?: string;
  description?: string | null;
  glpiTicketId?: string | null;
  pmoGlpiTicketId?: string | null;
  classification?: ProjectRow["classification"];
  ownerId?: string;
  status?: ProjectRow["status"];
  operationalState?: ProjectRow["operationalState"];
  baselineStartAt?: Date | null;
  baselineEndAt?: Date | null;
  plannedStartAt?: Date | null;
  plannedEndAt?: Date | null;
  archivedBy?: string | null;
  archivedAt?: Date | null;
  archiveReason?: string | null;
  archiveReasonLabel?: string | null;
  archiveJustification?: string | null;
  archiveOtherDescription?: string | null;
  lastRestoredBy?: string | null;
  lastRestoredAt?: Date | null;
  updatedAt?: Date;
};

export type NewProjectMemberRecord = {
  id: string;
  projectId: string;
  userId: string;
  role: ProjectMemberRole;
  /** Função do catálogo (só junto do acesso de Observador). */
  functionId?: string | null;
};

/** Função de participante do catálogo institucional (rótulo, sem permissões próprias). */
export type MemberFunctionSummary = { id: string; name: string };
export type MemberFunctionRecord = MemberFunctionSummary & { isActive: boolean };

export type UserMembership = {
  projectId: string;
  role: ProjectMemberRole;
};

export type ProjectMemberWithUser = {
  member: ProjectMemberRow;
  user: UserRow;
  /** Função do catálogo, quando houver. Ausente nos repositórios que não a carregam. */
  fn?: MemberFunctionSummary | null;
};

export interface ProjectsRepository {
  findById(id: string): Promise<ProjectRow | null>;
  create(data: NewProjectRecord): Promise<ProjectRow>;
  update(id: string, data: ProjectUpdateRecord): Promise<ProjectRow | null>;
  listAll(): Promise<ProjectRow[]>;
  listByOwnerOrIds(ownerId: string, projectIds: string[]): Promise<ProjectRow[]>;
}

export interface ProjectMembersRepository {
  findRoles(projectId: string, userId: string): Promise<ProjectMemberRole[]>;
  listByUser(userId: string): Promise<UserMembership[]>;
  listByProject(projectId: string): Promise<ProjectMemberWithUser[]>;
  findByProjectUserRole(
    projectId: string,
    userId: string,
    role: ProjectMemberRole,
  ): Promise<ProjectMemberRow | null>;
  findByIdAndProject(
    memberId: string,
    projectId: string,
  ): Promise<ProjectMemberRow | null>;
  create(data: NewProjectMemberRecord): Promise<ProjectMemberRow>;
  /** Troca o acesso e a função juntos (a função só pode existir com Observador; fora dele é limpa). */
  updateRole(memberId: string, role: ProjectMemberRole, functionId?: string | null): Promise<ProjectMemberRow>;
  findFunction(functionId: string): Promise<MemberFunctionRecord | null>;
  deleteById(memberId: string): Promise<void>;
  deleteOwnerRole(projectId: string, userId: string): Promise<void>;
  ensureOwnerMembership(
    projectId: string,
    ownerId: string,
  ): Promise<ProjectMemberRow>;
}

export interface UsersRepository {
  findById(id: string): Promise<UserRow | null>;
}

export type ProjectAuditAction =
  | "CREATE"
  | "UPDATE"
  | "DELETE"
  | "INSTITUTIONAL_VALIDATE"
  | "STATUS_CHANGE"
  | "CLASSIFICATION_CHANGE"
  | "MEMBER_ADD"
  | "MEMBER_UPDATE"
  | "MEMBER_REMOVE"
  | "OWNER_TRANSFER";

/** Registro de auditoria do projeto, gravado na mesma trilha imutável da EAP. */
export type NewProjectAuditRecord = {
  projectId: string;
  entityType: "PROJECT" | "PROJECT_MEMBER" | "PROJECT_PROFILE" | "PROJECT_RESULT" | "PROJECT_HIGHLIGHT";
  entityId: string;
  action: ProjectAuditAction;
  summary: string;
  payload: Record<string, unknown>;
  actorId: string;
};

export interface ProjectAuditRepository {
  create(data: NewProjectAuditRecord): Promise<void>;
}

export type ProjectRepos = {
  projects: ProjectsRepository;
  members: ProjectMembersRepository;
  users: UsersRepository;
  audit: ProjectAuditRepository;
};

export type TransactionRunner = <T>(
  fn: (repos: ProjectRepos) => Promise<T>,
) => Promise<T>;
