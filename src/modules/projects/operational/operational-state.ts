/**
 * Domínio de pausa e paralisação — regras puras, sem I/O.
 *
 * Separação institucional:
 * - PAUSADO: suspensão autorizada; prazo congelado; exige previsão de retomada e data de revisão.
 * - PARALISADO: bloqueio operacional; prazo continua correndo; permanece no radar do PMO.
 * - NORMAL: acompanhamento normal (em execução / validação / etc. pela saúde).
 * - CONCLUIDO: encerramento do ciclo (status formal; não pausável).
 */

export const OPERATIONAL_STATES = ["NORMAL", "PAUSADO", "PARALISADO"] as const;
export type OperationalState = (typeof OPERATIONAL_STATES)[number];

export const EPISODE_KINDS = ["PAUSA", "PARALISACAO"] as const;
export type EpisodeKind = (typeof EPISODE_KINDS)[number];

export const EPISODE_STATUSES = [
  "SOLICITADA",
  "ATIVA",
  "AGUARDANDO_REVISAO",
  "ENCERRADA",
  "REJEITADA",
  "CANCELADA",
] as const;
export type EpisodeStatus = (typeof EPISODE_STATUSES)[number];

export const OPEN_EPISODE_STATUSES: readonly EpisodeStatus[] = [
  "SOLICITADA",
  "ATIVA",
  "AGUARDANDO_REVISAO",
];

const DAY_MS = 24 * 60 * 60 * 1000;

export function civilDayKey(value: Date | string): string {
  const date = typeof value === "string" ? new Date(value) : value;
  return date.toISOString().slice(0, 10);
}

export function dayDiff(laterKey: string, earlierKey: string): number {
  return Math.round((Date.parse(`${laterKey}T00:00:00Z`) - Date.parse(`${earlierKey}T00:00:00Z`)) / DAY_MS);
}

/** Projetos concluídos ou arquivados não entram no fluxo de pausa/paralisação. */
export function canEnterOperationalFlow(input: {
  status: string;
  archivedAt: Date | string | null;
  formalConcluded?: boolean;
}): boolean {
  if (input.archivedAt) return false;
  if (input.formalConcluded) return false;
  if (input.status === "CONCLUIDO") return false;
  return true;
}

export function isOpenEpisodeStatus(status: EpisodeStatus): boolean {
  return OPEN_EPISODE_STATUSES.includes(status);
}

/** Data de revisão vencida: pausa ativa exige decisão (prorrogar, retomar ou escalar). */
export function isPauseReviewDue(input: {
  kind: EpisodeKind;
  status: EpisodeStatus;
  reviewAt: Date | string | null;
  now?: Date;
}): boolean {
  if (input.kind !== "PAUSA") return false;
  if (input.status !== "ATIVA" && input.status !== "AGUARDANDO_REVISAO") return false;
  if (!input.reviewAt) return false;
  const nowKey = civilDayKey(input.now ?? new Date());
  const reviewKey = civilDayKey(input.reviewAt);
  return dayDiff(nowKey, reviewKey) >= 0;
}

/** Status do episódio após checagem de revisão (ATIVA → AGUARDANDO_REVISAO quando venceu). */
export function resolveEpisodeStatusForReview(input: {
  kind: EpisodeKind;
  status: EpisodeStatus;
  reviewAt: Date | string | null;
  now?: Date;
}): EpisodeStatus {
  if (input.status === "ATIVA" && isPauseReviewDue(input)) {
    return "AGUARDANDO_REVISAO";
  }
  return input.status;
}

/**
 * Congela o crescimento do atraso durante pausa.
 * - Preserva o atraso acumulado no início da pausa (snapshot).
 * - Não gera novos dias enquanto o episódio de pausa estiver ATIVA/AGUARDANDO_REVISAO.
 * - Paralisação não altera o atraso (continua crescendo).
 */
export function effectiveDelayDays(input: {
  operationalState: OperationalState;
  rawDelayDays: number;
  frozenDelayDaysSnapshot: number | null;
}): number {
  if (input.operationalState === "PAUSADO") {
    return Math.max(0, input.frozenDelayDaysSnapshot ?? input.rawDelayDays);
  }
  return Math.max(0, input.rawDelayDays);
}

/**
 * Durante pausa, a situação de prazo deixa de classificar novos atrasos
 * (equivalente ao comportamento legado de SUSPENSO em deadlineSituation).
 */
export function shouldSuppressDeadlineSituation(operationalState: OperationalState): boolean {
  return operationalState === "PAUSADO";
}

/** Cobranças de atualização de execução ficam suspensas só na pausa formal. */
export function shouldSuppressExecutionFollowUp(operationalState: OperationalState): boolean {
  return operationalState === "PAUSADO";
}

/** Paralisado permanece no radar de “precisam de ação”. */
export function isOperationalNeedsAction(operationalState: OperationalState): boolean {
  return operationalState === "PARALISADO";
}

/** Duração efetiva da pausa em dias civis (início inclusivo até fim exclusivo do dia de retomada). */
export function pauseDurationDays(input: {
  actualStartAt: Date | string;
  actualEndAt: Date | string;
}): number {
  const start = civilDayKey(input.actualStartAt);
  const end = civilDayKey(input.actualEndAt);
  return Math.max(0, dayDiff(end, start));
}

/**
 * Soma de dias congelados em vários episódios de pausa encerrados,
 * sem duplicar sobreposições (intervalos ordenados e mesclados).
 */
export function accumulatedFrozenDays(
  episodes: ReadonlyArray<{ actualStartAt: Date | string | null; actualEndAt: Date | string | null }>,
  now = new Date(),
): number {
  const ranges = episodes
    .filter((episode) => episode.actualStartAt)
    .map((episode) => {
      const start = civilDayKey(episode.actualStartAt!);
      const end = civilDayKey(episode.actualEndAt ?? now);
      return start <= end ? ([start, end] as const) : ([end, start] as const);
    })
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

  if (ranges.length === 0) return 0;

  let total = 0;
  let [cursorStart, cursorEnd] = ranges[0]!;
  for (let index = 1; index < ranges.length; index += 1) {
    const [nextStart, nextEnd] = ranges[index]!;
    if (dayDiff(nextStart, cursorEnd) <= 0) {
      if (nextEnd > cursorEnd) cursorEnd = nextEnd;
      continue;
    }
    total += dayDiff(cursorEnd, cursorStart);
    cursorStart = nextStart;
    cursorEnd = nextEnd;
  }
  total += dayDiff(cursorEnd, cursorStart);
  return Math.max(0, total);
}

export type PauseDecision = "EXTEND" | "RESUME" | "ESCALATE";

export function assertPauseReviewDecision(decision: string): asserts decision is PauseDecision {
  if (decision !== "EXTEND" && decision !== "RESUME" && decision !== "ESCALATE") {
    throw new Error("Decisão de revisão inválida.");
  }
}
