import { HttpError } from "../../../lib/http-error";
import type { AuthUser } from "../../../lib/session";
import type { ArchiveProjectInput, ProjectArchiveDto } from "../dtos/projects.dto";
import type { ProjectRepos, TransactionRunner } from "../repositories/contracts";
import { assertCanUpdate, loadProjectAccess } from "./shared";

/**
 * Arquivamento soft do projeto: sai das abas Ativos/Concluídos, preserva EAP, datas, evidências e
 * situação. Exige motivo padronizado e justificativa detalhada. Quem pode editar o cadastro também
 * pode arquivar. O histórico imutável fica em eap_audit_logs.
 */
export function makeArchiveProjectUseCase(deps: {
  repos: ProjectRepos;
  runInTransaction: TransactionRunner;
}) {
  return async function archiveProject(
    actor: AuthUser,
    projectId: string,
    input: ArchiveProjectInput,
    now = new Date(),
  ): Promise<ProjectArchiveDto> {
    const { project, context } = await loadProjectAccess(deps.repos, actor, projectId);
    assertCanUpdate(context);

    if (project.archivedAt) {
      throw new HttpError(409, "O projeto já está arquivado.", "PROJECT_ALREADY_ARCHIVED");
    }

    const justification = input.justification.trim();
    const otherDescription =
      input.reason === "OUTRO" ? (input.otherDescription?.trim() ?? null) : null;

    if (justification.length < 10) {
      throw new HttpError(400, "Informe a justificativa detalhada (mínimo 10 caracteres).", "ARCHIVE_JUSTIFICATION_REQUIRED");
    }
    if (input.reason === "OUTRO" && (!otherDescription || otherDescription.length < 3)) {
      throw new HttpError(
        400,
        "Descreva o motivo específico quando selecionar Outro motivo.",
        "ARCHIVE_OTHER_DESCRIPTION_REQUIRED",
      );
    }

    const updated = await deps.runInTransaction(async (txRepos) => {
      const row = await txRepos.projects.update(projectId, {
        archivedAt: now,
        archivedBy: actor.id,
        archiveReason: input.reason,
        archiveJustification: justification,
        archiveOtherDescription: otherDescription,
        updatedAt: now,
      });
      if (!row) {
        throw new HttpError(404, "Projeto não encontrado.", "PROJECT_NOT_FOUND");
      }
      await txRepos.audit.create({
        projectId,
        entityType: "PROJECT",
        entityId: projectId,
        action: "UPDATE",
        summary: `Projeto "${project.name}" arquivado.`,
        payload: {
          kind: "PROJECT_ARCHIVE",
          status: project.status,
          reason: input.reason,
          justification,
          otherDescription,
          /** Mesmo id gravado em projects.archived_by — o ator da auditoria. */
          archivedBy: actor.id,
        },
        actorId: actor.id,
      });
      return row;
    });

    return {
      projectId,
      archivedAt: updated.archivedAt!.toISOString(),
      archivedBy: updated.archivedBy!,
      archiveReason: input.reason,
      archiveJustification: justification,
      archiveOtherDescription: otherDescription,
    };
  };
}

/**
 * Desarquivamento: o projeto volta às abas conforme a situação.
 * Preserva archive_reason / archive_justification / archive_other_description do ciclo anterior
 * e registra quem restaurou. A trilha imutável continua em eap_audit_logs.
 */
export function makeUnarchiveProjectUseCase(deps: {
  repos: ProjectRepos;
  runInTransaction: TransactionRunner;
}) {
  return async function unarchiveProject(actor: AuthUser, projectId: string, now = new Date()) {
    const { project, context } = await loadProjectAccess(deps.repos, actor, projectId);
    assertCanUpdate(context);

    if (!project.archivedAt) {
      throw new HttpError(409, "O projeto não está arquivado.", "PROJECT_NOT_ARCHIVED");
    }

    await deps.runInTransaction(async (txRepos) => {
      const row = await txRepos.projects.update(projectId, {
        archivedAt: null,
        archivedBy: null,
        lastRestoredAt: now,
        lastRestoredBy: actor.id,
        updatedAt: now,
      });
      if (!row) {
        throw new HttpError(404, "Projeto não encontrado.", "PROJECT_NOT_FOUND");
      }
      await txRepos.audit.create({
        projectId,
        entityType: "PROJECT",
        entityId: projectId,
        action: "UPDATE",
        summary: `Projeto "${project.name}" desarquivado.`,
        payload: {
          kind: "PROJECT_UNARCHIVE",
          previousArchivedAt: project.archivedAt?.toISOString() ?? null,
          previousArchivedBy: project.archivedBy,
          previousArchiveReason: project.archiveReason,
          previousArchiveJustification: project.archiveJustification,
          previousArchiveOtherDescription: project.archiveOtherDescription,
          status: project.status,
        },
        actorId: actor.id,
      });
    });
  };
}
