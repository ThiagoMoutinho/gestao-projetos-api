/**
 * Matriz central de permissões do projeto.
 *
 * Consolida as capacidades usadas pela API em um único ponto de consulta. As funções
 * `projects.authorization` e `eap.authorization` continuam sendo a implementação efetiva
 * aplicada nos use cases; esta matriz as expõe de forma uniforme para testes, auditoria
 * de governança e espelhamento no frontend.
 *
 * Permissões contextuais (homologar marco designado, editar item próprio, progresso de
 * tarefa atribuída) permanecem nas funções específicas — não entram nesta visão binária.
 */

import {
  canAuthorizeEapMilestoneResubmission,
  canCloseProject,
  canCreateEapItems,
  canDeliverEapMilestone,
  canHomologateEapMilestone,
  canManageDeliveryTemplates,
  canManageEapPhases,
  canRegisterEapEvidence,
  canRescheduleEap,
  canSubmitDeliveryDocuments,
  canValidateExecutiveSummary,
  canViewProjectGovernanceAudit,
} from "../eap/eap.authorization";
import { canEditInstitutional, canValidateInstitutional, canValidateResults } from "../institutional/institutional.authorization";
import {
  canApprovePause,
  canRegisterParalysis,
  canRequestPause,
  canResumeFromPause,
} from "../projects/operational/operational.authorization";
import {
  canAssignProjectOwner,
  canCreateProject,
  canListAllProjects,
  canManageProjectMembers,
  canTransferOwnership,
  canUpdateProject,
  canViewProject,
  type ProjectAccessContext,
} from "../projects/projects.authorization";

/** Capacidade binária (sim/não) no contexto do projeto ou do perfil global. */
export const PROJECT_PERMISSIONS = [
  "LIST_ALL_PROJECTS",
  "CREATE_PROJECT",
  "ASSIGN_PROJECT_OWNER",
  "VIEW_PROJECT",
  "EDIT_PROJECT",
  "EDIT_INSTITUTIONAL",
  "VALIDATE_INSTITUTIONAL",
  "VALIDATE_RESULTS",
  "MANAGE_TEAM",
  "TRANSFER_OWNERSHIP",
  "MANAGE_EAP_STRUCTURE",
  "CREATE_EAP_ITEMS",
  "REGISTER_EVIDENCE",
  "DELIVER_MILESTONE",
  "HOMOLOGATE_MILESTONE_DEFAULT",
  "AUTHORIZE_RESUBMISSION",
  "RESCHEDULE",
  "CLOSE_PROJECT",
  "VIEW_GOVERNANCE_AUDIT",
  "VALIDATE_EXECUTIVE_SUMMARY",
  "MANAGE_DELIVERY_TEMPLATES",
  "SUBMIT_DELIVERY",
  "REQUEST_PAUSE",
  "APPROVE_PAUSE",
  "REGISTER_PARALYSIS",
  "RESUME_PAUSE",
] as const;

export type ProjectPermission = (typeof PROJECT_PERMISSIONS)[number];

export type PermissionMap = Record<ProjectPermission, boolean>;

/**
 * Resolve a matriz efetiva no contexto informado.
 * Homologação usa marco sem designação (alçada padrão); com `reviewerId` use `canHomologateEapMilestone`.
 */
export function resolveProjectPermissions(context: ProjectAccessContext): PermissionMap {
  const undesignated = { reviewerId: null as string | null };
  return {
    LIST_ALL_PROJECTS: canListAllProjects(context.globalRole),
    CREATE_PROJECT: canCreateProject(context.globalRole),
    ASSIGN_PROJECT_OWNER: canAssignProjectOwner(context.globalRole),
    VIEW_PROJECT: canViewProject(context),
    EDIT_PROJECT: canUpdateProject(context),
    EDIT_INSTITUTIONAL: canEditInstitutional(context),
    VALIDATE_INSTITUTIONAL: canValidateInstitutional(context),
    VALIDATE_RESULTS: canValidateResults(context),
    MANAGE_TEAM: canManageProjectMembers(context),
    TRANSFER_OWNERSHIP: canTransferOwnership(context),
    MANAGE_EAP_STRUCTURE: canManageEapPhases(context),
    CREATE_EAP_ITEMS: canCreateEapItems(context),
    REGISTER_EVIDENCE: canRegisterEapEvidence(context),
    DELIVER_MILESTONE: canDeliverEapMilestone(context),
    HOMOLOGATE_MILESTONE_DEFAULT: canHomologateEapMilestone(context, undesignated),
    AUTHORIZE_RESUBMISSION: canAuthorizeEapMilestoneResubmission(context),
    RESCHEDULE: canRescheduleEap(context),
    CLOSE_PROJECT: canCloseProject(context),
    VIEW_GOVERNANCE_AUDIT: canViewProjectGovernanceAudit(context),
    VALIDATE_EXECUTIVE_SUMMARY: canValidateExecutiveSummary(context),
    MANAGE_DELIVERY_TEMPLATES: canManageDeliveryTemplates(context.globalRole),
    SUBMIT_DELIVERY: canSubmitDeliveryDocuments(context),
    REQUEST_PAUSE: canRequestPause(context),
    APPROVE_PAUSE: canApprovePause(context),
    REGISTER_PARALYSIS: canRegisterParalysis(context),
    RESUME_PAUSE: canResumeFromPause(context),
  };
}

export function hasProjectPermission(context: ProjectAccessContext, permission: ProjectPermission): boolean {
  return resolveProjectPermissions(context)[permission];
}

/** Permissões de alteração (qualquer escrita/gestão). Usado para classificar consulta vs operação. */
export const WRITE_PERMISSIONS = [
  "CREATE_PROJECT",
  "ASSIGN_PROJECT_OWNER",
  "EDIT_PROJECT",
  "EDIT_INSTITUTIONAL",
  "VALIDATE_INSTITUTIONAL",
  "VALIDATE_RESULTS",
  "MANAGE_TEAM",
  "TRANSFER_OWNERSHIP",
  "MANAGE_EAP_STRUCTURE",
  "CREATE_EAP_ITEMS",
  "REGISTER_EVIDENCE",
  "DELIVER_MILESTONE",
  "HOMOLOGATE_MILESTONE_DEFAULT",
  "AUTHORIZE_RESUBMISSION",
  "RESCHEDULE",
  "CLOSE_PROJECT",
  "VALIDATE_EXECUTIVE_SUMMARY",
  "MANAGE_DELIVERY_TEMPLATES",
  "SUBMIT_DELIVERY",
  "REQUEST_PAUSE",
  "APPROVE_PAUSE",
  "REGISTER_PARALYSIS",
  "RESUME_PAUSE",
] as const satisfies readonly ProjectPermission[];

/** Papéis de projeto tipicamente somente consulta. */
export function isReadOnlyProjectMember(memberRoles: readonly string[]): boolean {
  if (memberRoles.length === 0) return false;
  const operational = new Set([
    "DONO_PROJETO",
    "GESTOR",
    "PO",
    "DESENVOLVEDOR",
    "RESPONSAVEL_TECNICO",
    "FORNECEDOR",
  ]);
  return memberRoles.every((role) => !operational.has(role));
}

export function actsAsSupplier(context: ProjectAccessContext): boolean {
  return context.globalRole === "FORNECEDOR" || context.memberRoles.includes("FORNECEDOR");
}

export function hasAnyWritePermission(context: ProjectAccessContext): boolean {
  const map = resolveProjectPermissions(context);
  return WRITE_PERMISSIONS.some((permission) => map[permission]);
}
