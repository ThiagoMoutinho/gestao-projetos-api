import { HttpError } from "../../lib/http-error";
import type { ConfigurationGroupCode } from "./platform-admin.schema";

export type ConfigurationOptionRef = {
  code: string;
  label: string;
  isActive: boolean;
  metadata: Record<string, unknown>;
  groupCode: ConfigurationGroupCode;
};

/** Lookup reutilizável (Drizzle, in-memory de teste, etc.). */
export type ConfigurationOptionLookup = {
  findByGroupAndCode(groupCode: ConfigurationGroupCode, code: string): Promise<ConfigurationOptionRef | null>;
};

/**
 * Valida membership para **novos** registros: grupo correto + opção existente + ativa.
 * Opções inativas permanecem resolvíveis via `resolveConfigurationOption` para histórico.
 */
export async function requireActiveConfigurationOption(
  lookup: ConfigurationOptionLookup,
  groupCode: ConfigurationGroupCode,
  rawCode: string,
): Promise<ConfigurationOptionRef> {
  const code = rawCode.trim();
  if (code.length < 2) {
    throw new HttpError(400, "Informe um código de motivo válido.", "CONFIGURATION_OPTION_INVALID");
  }
  const option = await lookup.findByGroupAndCode(groupCode, code);
  if (!option) {
    throw new HttpError(
      400,
      "O motivo informado não está cadastrado neste catálogo.",
      "CONFIGURATION_OPTION_UNKNOWN",
    );
  }
  if (!option.isActive) {
    throw new HttpError(
      400,
      "Este motivo está desativado e não pode ser usado em novos registros.",
      "CONFIGURATION_OPTION_INACTIVE",
    );
  }
  return option;
}

/** Resolve opção ativa ou inativa (exibição histórica). Null se inexistente no grupo. */
export async function resolveConfigurationOption(
  lookup: ConfigurationOptionLookup,
  groupCode: ConfigurationGroupCode,
  rawCode: string,
): Promise<ConfigurationOptionRef | null> {
  const code = rawCode.trim();
  if (!code) return null;
  return lookup.findByGroupAndCode(groupCode, code);
}

/** OUTRO estrutural ou metadata.isOther do catálogo. */
export function isOtherConfigurationOption(option: Pick<ConfigurationOptionRef, "code" | "metadata">) {
  return option.code === "OUTRO" || option.metadata.isOther === true;
}

/**
 * Rótulo para exibição: snapshot do registro → catálogo (ativo/inativo) → fallback estático → código.
 */
export function historicalOptionLabel(input: {
  code: string | null | undefined;
  snapshotLabel?: string | null;
  catalogLabel?: string | null;
  fallbackLabel?: string | null;
}) {
  if (!input.code) return null;
  const snapshot = input.snapshotLabel?.trim();
  if (snapshot) return snapshot;
  const catalog = input.catalogLabel?.trim();
  if (catalog) return catalog;
  const fallback = input.fallbackLabel?.trim();
  if (fallback) return fallback;
  return input.code;
}
