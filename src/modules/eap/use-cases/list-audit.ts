import { HttpError } from "../../../lib/http-error";
import type { AuthUser } from "../../../lib/session";
import type { ListAuditQuery } from "../dtos/eap-audit.dto";
import { toEapAuditEntryDto } from "../dtos/eap-audit.dto";
import { canViewProjectGovernanceAudit } from "../eap.authorization";
import type { EapRepos } from "../repositories/contracts";
import {
  assertCanView,
  loadProjectAccess,
  milestoneNotFoundError,
  phaseNotFoundError,
  taskNotFoundError,
} from "./shared";

const DEFAULT_LIMIT = 50;

const INSTITUTIONAL_ENTITY_TYPES = new Set<ListAuditQuery["entityType"]>(["PROJECT_PROFILE", "PROJECT_RESULT", "PROJECT_HIGHLIGHT", "PROJECT_EXECUTIVE_SUMMARY"]);
/** Conformidade de Entrega: consulta restrita ao projeto, sem entidade da EAP a validar. */
const DELIVERY_ENTITY_TYPES = new Set<ListAuditQuery["entityType"]>(["DELIVERY_VERSION", "DELIVERY_ITEM"]);
const GOVERNANCE_ENTITY_TYPES = new Set<ListAuditQuery["entityType"]>(["PROJECT", "PROJECT_MEMBER", ...INSTITUTIONAL_ENTITY_TYPES]);

async function assertEntityInProject(repos: EapRepos, projectId: string, query: ListAuditQuery) {
  if (query.entityType === "PROJECT") {
    if (query.entityId !== projectId) {
      throw new HttpError(404, "Projeto não encontrado.", "PROJECT_NOT_FOUND");
    }
    return;
  }

  // Participantes removidos deixam de existir, mas o histórico continua consultável;
  // a consulta é sempre restrita aos registros do próprio projeto.
  if (query.entityType === "PROJECT_MEMBER" || INSTITUTIONAL_ENTITY_TYPES.has(query.entityType) || DELIVERY_ENTITY_TYPES.has(query.entityType)) {
    return;
  }

  if (query.entityType === "PHASE") {
    const phase = await repos.phases.findByIdAndProject(query.entityId, projectId);
    if (!phase) {
      throw phaseNotFoundError();
    }
    return;
  }

  if (query.entityType === "TASK") {
    const task = await repos.tasks.findById(query.entityId);
    const phase = task ? await repos.phases.findById(task.phaseId) : null;
    if (!task || !phase || phase.projectId !== projectId) {
      throw taskNotFoundError();
    }
    return;
  }

  const milestone = await repos.milestones.findById(query.entityId);
  const phase = milestone ? await repos.phases.findById(milestone.phaseId) : null;
  if (!milestone || !phase || phase.projectId !== projectId) {
    throw milestoneNotFoundError();
  }
}

export function makeListAuditUseCase(deps: { repos: EapRepos }) {
  return async function listAudit(actor: AuthUser, projectId: string, query: ListAuditQuery) {
    const { context } = await loadProjectAccess(deps.repos, actor, projectId);
    assertCanView(context);
    if (GOVERNANCE_ENTITY_TYPES.has(query.entityType) && !canViewProjectGovernanceAudit(context)) {
      throw new HttpError(
        403,
        "Você não tem permissão para consultar o histórico de governança deste projeto.",
        "PROJECT_AUDIT_FORBIDDEN",
      );
    }
    await assertEntityInProject(deps.repos, projectId, query);

    const limit = query.limit ?? DEFAULT_LIMIT;
    const rows = await deps.repos.audit.listByEntity({
      projectId,
      entityType: query.entityType,
      entityId: query.entityId,
      includeEvidences: true,
      // Fase: busca a mais para compensar o filtro do rollup automático sem reduzir o limite pedido.
      limit: query.entityType === "PHASE" ? Math.min(100, limit * 3) : limit,
    });

    const data = rows.map(toEapAuditEntryDto);
    if (query.entityType !== "PHASE") {
      return { data };
    }

    // Só oculta rollup automático na apresentação; os registros seguem na auditoria.
    return { data: data.filter((row) => !row.details.automatic).slice(0, limit) };
  };
}
