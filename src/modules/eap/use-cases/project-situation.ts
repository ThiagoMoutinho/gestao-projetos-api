import type { EapMilestoneDeliveryRow } from "../dtos/eap-milestone-deliveries.dto";
import type { EapMilestoneRow } from "../dtos/eap-milestones.dto";
import type { EapPhaseRow } from "../dtos/eap-phases.dto";
import type { EapTaskRow } from "../dtos/eap-tasks.dto";
import type { EapRepos } from "../repositories/contracts";
import {
  effectiveDelayDays,
  type OperationalState,
} from "../../projects/operational/operational-state";
import { eapDelays } from "./eap-delay";
import { calculatedPhaseStatus } from "./eap-status";

export type ProjectSituationStatus =
  | "SUSPENSO"
  | "CONCLUIDO"
  | "CRITICO"
  | "EM_ATENCAO"
  | "EM_VALIDACAO"
  | "EM_EXECUCAO"
  | "NAO_INICIADO";

export type ProjectSituation = {
  status: ProjectSituationStatus;
  /** Maior atraso elegível, em dias corridos (0 sem atraso). */
  delayDays: number;
  delayedItems: number;
  /** Marcos entregues aguardando validação; aparece mesmo quando o atraso prevalece. */
  pendingValidation: number;
  /** Suspensão ou encerramento registrados por decisão no histórico do projeto. */
  formalDecision: { status: "SUSPENSO" | "CONCLUIDO"; decidedAt: string } | null;
  /** Encerramento registrado sem todos os requisitos (todas as fases concluídas). */
  closureRequirementsMissing: boolean;
  /**
   * Apto para encerramento: todas as fases concluídas pela regra da EAP (tarefas concluídas e marcos
   * aceitos), sem homologação pendente e sem encerramento formal. Não é uma situação: o projeto só
   * fica Concluído após a decisão formal. Projeto suspenso não é apto.
   */
  readyForClosure: boolean;
  /** Marcos entregues sem data de entrega conhecida: não entram no cálculo de atraso. */
  undatedDeliveries: number;
};

/** Limite de dias corridos: acima dele o atraso é crítico; de 1 até ele, atenção. */
export const CRITICAL_DELAY_DAYS = 5;

/**
 * Situação automática do projeto, pela prioridade aprovada: Suspenso, Concluído, Crítico, Em atenção,
 * Em validação, Em execução e Não iniciado. Suspensão e encerramento só valem como decisão formal:
 * a situação gravada precisa ter sido registrada no histórico do projeto (alteração feita por uma
 * pessoa), e o encerramento ainda exige todas as fases concluídas. O atraso considera só pendências
 * atribuíveis à execução: tarefas abertas vencidas, marcos vencidos sem entrega (ou devolvidos) e
 * marcos entregues depois do prazo. Marco entregue no prazo e aguardando validação não é atraso.
 * Itens de fase suspensa ficam fora do atraso.
 */
export function projectSituation(input: {
  projectStatus: string;
  /** Estado operacional vigente; pausa congela o crescimento do atraso. */
  operationalState?: OperationalState;
  /** Snapshot do atraso no início da pausa ativa (preserva atraso prévio). */
  frozenDelayDaysSnapshot?: number | null;
  /** Alterações manuais da situação do projeto, registradas no histórico. */
  statusHistory: ReadonlyArray<{ to: string; createdAt: Date }>;
  phases: ReadonlyArray<EapPhaseRow>;
  tasks: ReadonlyArray<EapTaskRow>;
  milestones: ReadonlyArray<EapMilestoneRow>;
  deliveries: ReadonlyArray<Pick<EapMilestoneDeliveryRow, "milestoneId" | "submittedAt">>;
  now?: Date;
}): ProjectSituation {
  const operationalState = input.operationalState ?? "NORMAL";
  const latestChange = [...input.statusHistory].sort((left, right) => right.createdAt.getTime() - left.createdAt.getTime())[0];
  const decided = latestChange?.to === input.projectStatus ? latestChange.to : null;
  const formalDecision: ProjectSituation["formalDecision"] =
    latestChange && (decided === "SUSPENSO" || decided === "CONCLUIDO")
      ? { status: decided, decidedAt: latestChange.createdAt.toISOString() }
      : null;

  // Atraso: regra única do sistema (eap-delay.ts). Em PAUSADO, congela no snapshot e não cresce.
  const delays = eapDelays({ phases: input.phases, tasks: input.tasks, milestones: input.milestones, deliveries: input.deliveries, now: input.now });
  const delayDays = effectiveDelayDays({
    operationalState,
    rawDelayDays: delays.delayDays,
    frozenDelayDaysSnapshot: input.frozenDelayDaysSnapshot ?? null,
  });
  const undatedDeliveries = delays.undatedDeliveries;
  const delayedItems = delayDays > 0 ? delays.items.length : 0;
  const pendingValidation = input.milestones.filter((milestone) => milestone.status === "ENTREGUE").length;

  const allPhasesConcluded =
    input.phases.length > 0 &&
    input.phases.every((phase) => {
      const phaseTasks = input.tasks.filter((task) => task.phaseId === phase.id);
      const phaseMilestones = input.milestones.filter((milestone) => milestone.phaseId === phase.id);
      return calculatedPhaseStatus(phase, phaseTasks, phaseMilestones) === "CONCLUIDA";
    });
  const closureRequirementsMissing = formalDecision?.status === "CONCLUIDO" && !allPhasesConcluded;

  const started =
    input.tasks.some((task) => task.actualStartAt !== null || task.progressPercent > 0) ||
    input.milestones.some((milestone) => milestone.status !== "PENDENTE") ||
    input.phases.some((phase) => phase.actualStartAt !== null);

  // PAUSADO (operacional) e SUSPENSO (legado) têm a mesma prioridade de situação calculada.
  // PARALISADO não sobrescreve a saúde — o atraso continua classificando CRITICO/EM_ATENCAO.
  const status: ProjectSituationStatus =
    operationalState === "PAUSADO" || formalDecision?.status === "SUSPENSO"
      ? "SUSPENSO"
      : formalDecision?.status === "CONCLUIDO" && allPhasesConcluded
        ? "CONCLUIDO"
        : delayDays > CRITICAL_DELAY_DAYS
          ? "CRITICO"
          : delayDays >= 1
            ? "EM_ATENCAO"
            : pendingValidation > 0
              ? "EM_VALIDACAO"
              : started
                ? "EM_EXECUCAO"
                : "NAO_INICIADO";

  const readyForClosure = allPhasesConcluded && pendingValidation === 0 && status !== "SUSPENSO" && status !== "CONCLUIDO";

  return { status, delayDays, delayedItems, pendingValidation, formalDecision, closureRequirementsMissing, readyForClosure, undatedDeliveries };
}

/** Alterações de situação do projeto feitas por uma pessoa (as automáticas não contam como decisão formal). */
export function formalStatusHistory(entries: ReadonlyArray<{ payload: unknown; createdAt: Date }>) {
  return entries.flatMap((entry) => {
    const payload = entry.payload as { to?: unknown; automatic?: unknown } | null;
    return typeof payload?.to === "string" && payload.automatic !== true ? [{ to: payload.to, createdAt: entry.createdAt }] : [];
  });
}

/** Situação do projeto lida do repositório: mesma regra do monitoramento e do encerramento. */
export async function loadProjectSituation(repos: EapRepos, project: { id: string; status: string }, now = new Date()) {
  const [phases, tasks, milestones, deliveries, statusChanges] = await Promise.all([
    repos.phases.listByProject(project.id),
    repos.tasks.listByProject(project.id),
    repos.milestones.listByProject(project.id),
    repos.deliveries.listByProject(project.id),
    repos.audit.listByAction({ projectId: project.id, action: "STATUS_CHANGE", entityType: "PROJECT", entityId: project.id }),
  ]);
  return projectSituation({
    projectStatus: project.status,
    statusHistory: formalStatusHistory(statusChanges),
    phases,
    tasks,
    milestones,
    deliveries,
    now,
  });
}

