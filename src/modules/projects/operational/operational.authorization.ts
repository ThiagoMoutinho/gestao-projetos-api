import type { UserRole } from "../../../lib/session";
import {
  hasProjectManagementRole,
  isProjectOwner,
  type ProjectAccessContext,
} from "../projects.authorization";

/**
 * Governança de pausa/paralisação.
 * - FORNECEDOR: solicita pausa e comunica impedimento; não aprova nem altera estado sozinho.
 * - GESTOR / dono: solicita e acompanha.
 * - PMO: aprova pausas na alçada, registra paralisação, prorroga, retoma.
 * - COORDENADOR: delibera escalonamentos (e pode aprovar na alçada superior).
 * - ADMIN: não recebe poder de aprovação só por ser administrador.
 */

export function canRequestPause(context: ProjectAccessContext): boolean {
  if (context.globalRole === "PMO" || context.globalRole === "COORDENADOR") return true;
  if (context.globalRole === "ADMIN") return false;
  if (isProjectOwner(context.userId, context.ownerId)) return true;
  if (hasProjectManagementRole(context.memberRoles)) return true;
  if (context.globalRole === "FORNECEDOR") return context.memberRoles.includes("FORNECEDOR");
  return context.memberRoles.includes("FORNECEDOR");
}

export function canApprovePause(context: ProjectAccessContext): boolean {
  return context.globalRole === "PMO" || context.globalRole === "COORDENADOR";
}

/** Escalonamento e deliberação superior: só COORDENADOR (PMO encaminha; não delibera o próprio escalonamento como superior). */
export function canDecideEscalatedPause(context: ProjectAccessContext): boolean {
  return context.globalRole === "COORDENADOR";
}

export function canRegisterParalysis(context: ProjectAccessContext): boolean {
  if (context.globalRole === "PMO" || context.globalRole === "COORDENADOR") return true;
  if (context.globalRole === "ADMIN") return false;
  return isProjectOwner(context.userId, context.ownerId) || hasProjectManagementRole(context.memberRoles);
}

/** Fornecedor comunica impedimento (gera solicitação/registro assistido); não altera estado sozinho. */
export function canReportImpediment(context: ProjectAccessContext): boolean {
  if (canRegisterParalysis(context)) return true;
  if (context.globalRole === "FORNECEDOR") return context.memberRoles.includes("FORNECEDOR");
  return context.memberRoles.includes("FORNECEDOR");
}

export function canResolveParalysis(context: ProjectAccessContext): boolean {
  return canRegisterParalysis(context);
}

export function canResumeFromPause(context: ProjectAccessContext): boolean {
  return canApprovePause(context);
}

export function canExtendPause(context: ProjectAccessContext): boolean {
  return canApprovePause(context);
}

/** Impede autoaprovação: quem solicitou não aprova a própria pausa. */
export function assertNotSelfApproval(actorId: string, requestedBy: string): void {
  if (actorId === requestedBy) {
    throw Object.assign(new Error("O solicitante não pode aprovar a própria solicitação."), {
      statusCode: 403,
      code: "SELF_APPROVAL_FORBIDDEN",
    });
  }
}

export function isApprovalRole(role: UserRole): boolean {
  return role === "PMO" || role === "COORDENADOR";
}
