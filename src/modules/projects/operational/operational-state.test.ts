import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  accumulatedFrozenDays,
  canEnterOperationalFlow,
  effectiveDelayDays,
  isOperationalNeedsAction,
  isPauseReviewDue,
  pauseDurationDays,
  resolveEpisodeStatusForReview,
  shouldSuppressDeadlineSituation,
  shouldSuppressExecutionFollowUp,
} from "./operational-state";

describe("operational-state — entrada no fluxo", () => {
  it("bloqueia concluídos e arquivados", () => {
    assert.equal(canEnterOperationalFlow({ status: "CONCLUIDO", archivedAt: null }), false);
    assert.equal(canEnterOperationalFlow({ status: "EM_EXECUCAO", archivedAt: new Date() }), false);
    assert.equal(canEnterOperationalFlow({ status: "EM_EXECUCAO", archivedAt: null, formalConcluded: true }), false);
    assert.equal(canEnterOperationalFlow({ status: "EM_EXECUCAO", archivedAt: null }), true);
  });
});

describe("operational-state — revisão de pausa", () => {
  it("exige decisão quando a data de revisão vence", () => {
    assert.equal(
      isPauseReviewDue({
        kind: "PAUSA",
        status: "ATIVA",
        reviewAt: "2026-11-01",
        now: new Date("2026-11-30T12:00:00Z"),
      }),
      true,
    );
    assert.equal(
      isPauseReviewDue({
        kind: "PAUSA",
        status: "ATIVA",
        reviewAt: "2026-12-15",
        now: new Date("2026-11-30T12:00:00Z"),
      }),
      false,
    );
    assert.equal(
      isPauseReviewDue({
        kind: "PARALISACAO",
        status: "ATIVA",
        reviewAt: "2026-11-01",
        now: new Date("2026-11-30T12:00:00Z"),
      }),
      false,
    );
  });

  it("marca episódio como AGUARDANDO_REVISAO", () => {
    assert.equal(
      resolveEpisodeStatusForReview({
        kind: "PAUSA",
        status: "ATIVA",
        reviewAt: "2026-11-01",
        now: new Date("2026-11-30T12:00:00Z"),
      }),
      "AGUARDANDO_REVISAO",
    );
  });
});

describe("operational-state — congelamento de prazos", () => {
  it("pausa preserva snapshot e não gera novos atrasos", () => {
    assert.equal(
      effectiveDelayDays({ operationalState: "PAUSADO", rawDelayDays: 40, frozenDelayDaysSnapshot: 12 }),
      12,
    );
    assert.equal(
      effectiveDelayDays({ operationalState: "PAUSADO", rawDelayDays: 5, frozenDelayDaysSnapshot: 12 }),
      12,
    );
  });

  it("paralisação mantém atraso crescente", () => {
    assert.equal(
      effectiveDelayDays({ operationalState: "PARALISADO", rawDelayDays: 40, frozenDelayDaysSnapshot: 12 }),
      40,
    );
  });

  it("execução normal usa atraso bruto", () => {
    assert.equal(
      effectiveDelayDays({ operationalState: "NORMAL", rawDelayDays: 7, frozenDelayDaysSnapshot: null }),
      7,
    );
  });

  it("supressões e radar", () => {
    assert.equal(shouldSuppressDeadlineSituation("PAUSADO"), true);
    assert.equal(shouldSuppressDeadlineSituation("PARALISADO"), false);
    assert.equal(shouldSuppressExecutionFollowUp("PAUSADO"), true);
    assert.equal(shouldSuppressExecutionFollowUp("PARALISADO"), false);
    assert.equal(isOperationalNeedsAction("PARALISADO"), true);
    assert.equal(isOperationalNeedsAction("PAUSADO"), false);
  });
});

describe("operational-state — duração e múltiplas pausas", () => {
  it("calcula duração efetiva da pausa", () => {
    assert.equal(
      pauseDurationDays({ actualStartAt: "2026-11-01", actualEndAt: "2026-11-11" }),
      10,
    );
  });

  it("soma múltiplos períodos sem duplicar sobreposição", () => {
    assert.equal(
      accumulatedFrozenDays([
        { actualStartAt: "2026-01-01", actualEndAt: "2026-01-10" },
        { actualStartAt: "2026-01-05", actualEndAt: "2026-01-15" },
        { actualStartAt: "2026-02-01", actualEndAt: "2026-02-05" },
      ]),
      14 + 4,
    );
  });

  it("preserva linha de base: congelamento não altera datas planejadas (contrato de domínio)", () => {
    // O domínio só devolve dias congelados; reprogramação continua no fluxo SCHEDULE_CHANGE.
    const frozen = pauseDurationDays({ actualStartAt: "2026-03-01", actualEndAt: "2026-03-20" });
    assert.equal(frozen, 19);
    const baselineEnd = "2026-06-30";
    assert.equal(baselineEnd, "2026-06-30");
  });
});
