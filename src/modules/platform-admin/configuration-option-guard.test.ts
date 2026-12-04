import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { HttpError } from "../../lib/http-error";
import {
  historicalOptionLabel,
  isOtherConfigurationOption,
  requireActiveConfigurationOption,
} from "./configuration-option-guard";
import { makeInMemoryConfigurationOptionLookup } from "./configuration-option-lookup";

const lookup = makeInMemoryConfigurationOptionLookup([
  {
    groupCode: "OPERATIONAL_PAUSE_REASON",
    code: "DEPENDENCIA_EXTERNA",
    label: "Dependência externa",
    isActive: true,
    metadata: {},
  },
  {
    groupCode: "OPERATIONAL_PAUSE_REASON",
    code: "LEGADO",
    label: "Motivo legado",
    isActive: false,
    metadata: {},
  },
  {
    groupCode: "OPERATIONAL_PARALYSIS_REASON",
    code: "IMPEDIMENTO_TECNICO",
    label: "Impedimento técnico",
    isActive: true,
    metadata: {},
  },
  {
    groupCode: "PROJECT_ARCHIVE_REASON",
    code: "OUTRO",
    label: "Outro motivo",
    isActive: true,
    metadata: { isOther: true },
  },
]);

describe("configuration-option-guard", () => {
  it("aceita código ativo no grupo correto", async () => {
    const option = await requireActiveConfigurationOption(lookup, "OPERATIONAL_PAUSE_REASON", "DEPENDENCIA_EXTERNA");
    assert.equal(option.label, "Dependência externa");
  });

  it("rejeita código inexistente", async () => {
    await assert.rejects(
      () => requireActiveConfigurationOption(lookup, "OPERATIONAL_PAUSE_REASON", "NAO_EXISTE"),
      (err: HttpError) => err.code === "CONFIGURATION_OPTION_UNKNOWN",
    );
  });

  it("rejeita código de outro grupo", async () => {
    await assert.rejects(
      () => requireActiveConfigurationOption(lookup, "OPERATIONAL_PAUSE_REASON", "IMPEDIMENTO_TECNICO"),
      (err: HttpError) => err.code === "CONFIGURATION_OPTION_UNKNOWN",
    );
  });

  it("rejeita código inativo em novo registro", async () => {
    await assert.rejects(
      () => requireActiveConfigurationOption(lookup, "OPERATIONAL_PAUSE_REASON", "LEGADO"),
      (err: HttpError) => err.code === "CONFIGURATION_OPTION_INACTIVE",
    );
  });

  it("preserva snapshot de rótulo histórico mesmo com catálogo alterado", () => {
    assert.equal(
      historicalOptionLabel({
        code: "LEGADO",
        snapshotLabel: "Rótulo na época",
        catalogLabel: "Rótulo novo",
      }),
      "Rótulo na época",
    );
  });

  it("identifica OUTRO via metadata", () => {
    assert.equal(isOtherConfigurationOption({ code: "OUTRO", metadata: { isOther: true } }), true);
  });
});
