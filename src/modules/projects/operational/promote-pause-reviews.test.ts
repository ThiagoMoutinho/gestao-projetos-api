import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { isPauseReviewDue } from "./operational-state";

describe("promote pause reviews (domínio)", () => {
  it("detecta revisão vencida em pausa ATIVA", () => {
    const now = new Date("2026-11-30T12:00:00.000Z");
    assert.equal(
      isPauseReviewDue({
        kind: "PAUSA",
        status: "ATIVA",
        reviewAt: new Date("2026-11-29T12:00:00.000Z"),
        now,
      }),
      true,
    );
  });

  it("não promove pausa com revisão futura", () => {
    const now = new Date("2026-11-30T12:00:00.000Z");
    assert.equal(
      isPauseReviewDue({
        kind: "PAUSA",
        status: "ATIVA",
        reviewAt: new Date("2026-12-05T12:00:00.000Z"),
        now,
      }),
      false,
    );
  });

  it("paralisação não entra no fluxo de revisão de pausa", () => {
    const now = new Date("2026-11-30T12:00:00.000Z");
    assert.equal(
      isPauseReviewDue({
        kind: "PARALISACAO",
        status: "ATIVA",
        reviewAt: new Date("2026-11-01T12:00:00.000Z"),
        now,
      }),
      false,
    );
  });
});
