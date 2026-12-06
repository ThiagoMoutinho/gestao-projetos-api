import type { AuthUser } from "../../../lib/session";
import type { UpdateTaskInput } from "../dtos/eap-tasks.dto";
import { toEapTaskDto } from "../dtos/eap-tasks.dto";
import type { EapRepos, EapTransactionRunner } from "../repositories/contracts";
import { EAP_PRIORITY_LABELS } from "../schemas/eap-tasks.schema";
import { calculatedTaskStatus } from "./eap-status";
import { syncPhaseStatus } from "./phase-rollup";
import {
  assertCanEditTask,
  assertCanView,
  assertTaskAssigneePair,
  assertValidAssignee,
  concludedItemLockedError,
  loadPhaseInProject,
  loadProjectAccess,
  loadTaskInPhase,
  taskNotFoundError,
} from "./shared";
import {
  auditPersonLabel,
  auditText,
  pushChange,
  pushPersonChange,
  structureUpdatePayload,
  structureUpdateSummary,
  type StructureFieldChange,
} from "./structure-update-audit";

export function makeUpdateTaskUseCase(deps: {
  repos: EapRepos;
  runInTransaction: EapTransactionRunner;
}) {
  return async function updateTask(
    actor: AuthUser,
    projectId: string,
    phaseId: string,
    taskId: string,
    input: UpdateTaskInput,
  ) {
    const { project, context } = await loadProjectAccess(deps.repos, actor, projectId);
    assertCanView(context);
    await loadPhaseInProject(deps.repos, projectId, phaseId);
    const current = await loadTaskInPhase(deps.repos, phaseId, taskId);
    assertCanEditTask(context, current.createdBy);
    // Tarefa concluída só volta a ser editável depois de reaberta (andamento abaixo de 100%, com justificativa).
    if (calculatedTaskStatus(current) === "CONCLUIDA") {
      throw concludedItemLockedError("tarefa");
    }

    if (input.assigneeId !== undefined || input.secondaryAssigneeId !== undefined) {
      // Só quem está sendo informado é conferido como participante: o outro responsável, já gravado, não bloqueia uma
      // edição sem relação (por exemplo, tarefa antiga cujo responsável deixou o projeto). O par resultante é validado.
      if (input.assigneeId !== undefined) {
        await assertValidAssignee(deps.repos, projectId, project.ownerId, input.assigneeId);
      }
      if (input.secondaryAssigneeId !== undefined) {
        await assertValidAssignee(deps.repos, projectId, project.ownerId, input.secondaryAssigneeId);
      }
      assertTaskAssigneePair(
        input.assigneeId !== undefined ? input.assigneeId : current.assigneeId,
        input.secondaryAssigneeId !== undefined ? input.secondaryAssigneeId : current.secondaryAssigneeId,
      );
    }

    const changes: StructureFieldChange[] = [];
    if (input.title !== undefined) {
      pushChange(changes, "title", auditText(current.title), auditText(input.title));
    }
    if (input.description !== undefined) {
      pushChange(changes, "description", auditText(current.description), auditText(input.description));
    }
    if (input.assigneeId !== undefined) {
      pushPersonChange(
        changes,
        "assigneeId",
        current.assigneeId,
        input.assigneeId,
        await auditPersonLabel(deps.repos, current.assigneeId),
        await auditPersonLabel(deps.repos, input.assigneeId),
      );
    }
    if (input.secondaryAssigneeId !== undefined) {
      pushPersonChange(
        changes,
        "secondaryAssigneeId",
        current.secondaryAssigneeId,
        input.secondaryAssigneeId,
        await auditPersonLabel(deps.repos, current.secondaryAssigneeId),
        await auditPersonLabel(deps.repos, input.secondaryAssigneeId),
      );
    }
    if (input.weight !== undefined) {
      pushChange(changes, "weight", String(current.weight), String(input.weight));
    }
    if (input.priority !== undefined) {
      pushChange(
        changes,
        "priority",
        EAP_PRIORITY_LABELS[current.priority],
        EAP_PRIORITY_LABELS[input.priority],
      );
    }

    // Sem diferença efetiva: responde o estado atual sem gravar UPDATE nem histórico.
    if (changes.length === 0) {
      return toEapTaskDto(current);
    }

    return deps.runInTransaction(async (txRepos) => {
      const updated = await txRepos.tasks.update(taskId, phaseId, {
        ...(input.title !== undefined && input.title !== current.title ? { title: input.title } : {}),
        ...(input.description !== undefined &&
        auditText(input.description) !== auditText(current.description)
          ? { description: input.description }
          : {}),
        ...(input.assigneeId !== undefined && input.assigneeId !== current.assigneeId
          ? { assigneeId: input.assigneeId }
          : {}),
        ...(input.secondaryAssigneeId !== undefined &&
        input.secondaryAssigneeId !== current.secondaryAssigneeId
          ? { secondaryAssigneeId: input.secondaryAssigneeId }
          : {}),
        ...(input.weight !== undefined && input.weight !== current.weight ? { weight: input.weight } : {}),
        ...(input.priority !== undefined && input.priority !== current.priority
          ? { priority: input.priority }
          : {}),
        updatedBy: actor.id,
        updatedAt: new Date(),
      });

      if (!updated) {
        throw taskNotFoundError();
      }

      await txRepos.audit.create({
        id: crypto.randomUUID(),
        projectId,
        entityType: "TASK",
        entityId: updated.id,
        action: "UPDATE",
        summary: structureUpdateSummary("tarefa", updated.title, changes),
        payload: structureUpdatePayload(changes),
        actorId: actor.id,
      });

      // O peso da subtarefa entra na média que calcula o andamento da tarefa superior.
      if (input.weight !== undefined && input.weight !== current.weight && current.parentTaskId) {
        await syncPhaseStatus(txRepos, {
          projectId,
          phaseId,
          actorId: actor.id,
          cause: `Peso da subtarefa "${updated.title}" alterado.`,
        });
      }

      return toEapTaskDto(updated);
    });
  };
}
