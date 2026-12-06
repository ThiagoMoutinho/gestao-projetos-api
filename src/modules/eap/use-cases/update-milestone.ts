import { HttpError } from "../../../lib/http-error";
import type { AuthUser } from "../../../lib/session";
import type { UpdateMilestoneInput } from "../dtos/eap-milestones.dto";
import { toEapMilestoneDto } from "../dtos/eap-milestones.dto";
import type { EapRepos, EapTransactionRunner } from "../repositories/contracts";
import {
  assertCanEditMilestone,
  assertCanView,
  assertValidMilestonePresenter,
  assertValidMilestoneReviewer,
  concludedItemLockedError,
  loadMilestoneInPhase,
  loadPhaseInProject,
  loadProjectAccess,
  milestoneNotFoundError,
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

export function makeUpdateMilestoneUseCase(deps: {
  repos: EapRepos;
  runInTransaction: EapTransactionRunner;
}) {
  return async function updateMilestone(
    actor: AuthUser,
    projectId: string,
    phaseId: string,
    milestoneId: string,
    input: UpdateMilestoneInput,
  ) {
    const { context } = await loadProjectAccess(deps.repos, actor, projectId);
    assertCanView(context);
    await loadPhaseInProject(deps.repos, projectId, phaseId);
    const current = await loadMilestoneInPhase(deps.repos, phaseId, milestoneId);
    assertCanEditMilestone(context, current.createdBy);
    if (current.status === "APROVADO") {
      throw concludedItemLockedError("marco");
    }
    await assertValidMilestoneReviewer(deps.repos, context, projectId, input.reviewerId);
    const nextReviewerId = input.reviewerId !== undefined ? input.reviewerId : current.reviewerId;
    await assertValidMilestonePresenter(deps.repos, context, projectId, input.presenterId, nextReviewerId);
    if (input.reviewerId && input.presenterId === undefined && input.reviewerId === current.presenterId) {
      throw new HttpError(
        400,
        "O gestor validador não pode ser quem apresenta o marco.",
        "MILESTONE_PRESENTER_IS_REVIEWER",
      );
    }

    const changes: StructureFieldChange[] = [];
    if (input.title !== undefined) {
      pushChange(changes, "title", auditText(current.title), auditText(input.title));
    }
    if (input.description !== undefined) {
      pushChange(changes, "description", auditText(current.description), auditText(input.description));
    }
    if (input.presenterId !== undefined) {
      pushPersonChange(
        changes,
        "presenterId",
        current.presenterId,
        input.presenterId,
        await auditPersonLabel(deps.repos, current.presenterId, "não designado"),
        await auditPersonLabel(deps.repos, input.presenterId, "não designado"),
      );
    }
    if (input.reviewerId !== undefined) {
      pushPersonChange(
        changes,
        "reviewerId",
        current.reviewerId,
        input.reviewerId,
        await auditPersonLabel(deps.repos, current.reviewerId, "gestão do projeto (padrão)"),
        await auditPersonLabel(deps.repos, input.reviewerId, "gestão do projeto (padrão)"),
      );
    }

    // Sem diferença efetiva: responde o estado atual sem gravar UPDATE nem histórico.
    if (changes.length === 0) {
      return toEapMilestoneDto(current);
    }

    return deps.runInTransaction(async (txRepos) => {
      const updated = await txRepos.milestones.update(milestoneId, phaseId, {
        ...(input.title !== undefined && input.title !== current.title ? { title: input.title } : {}),
        ...(input.description !== undefined &&
        auditText(input.description) !== auditText(current.description)
          ? { description: input.description }
          : {}),
        ...(input.reviewerId !== undefined && input.reviewerId !== current.reviewerId
          ? { reviewerId: input.reviewerId }
          : {}),
        ...(input.presenterId !== undefined && input.presenterId !== current.presenterId
          ? { presenterId: input.presenterId }
          : {}),
        updatedBy: actor.id,
        updatedAt: new Date(),
      });

      if (!updated) {
        throw milestoneNotFoundError();
      }

      await txRepos.audit.create({
        id: crypto.randomUUID(),
        projectId,
        entityType: "MILESTONE",
        entityId: updated.id,
        action: "UPDATE",
        summary: structureUpdateSummary("marco", updated.title, changes),
        payload: structureUpdatePayload(changes),
        actorId: actor.id,
      });

      return toEapMilestoneDto(updated);
    });
  };
}
