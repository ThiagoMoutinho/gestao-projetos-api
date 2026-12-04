import type { ConfigurationGroupCode } from "./platform-admin.schema";
import type { ConfigurationOptionLookup, ConfigurationOptionRef } from "./configuration-option-guard";
import type { PlatformAdminRepository } from "./platform-admin.repository";

/** Adapta o repositório Drizzle ao contrato de membership usado pelos use cases. */
export function makeConfigurationOptionLookup(repo: PlatformAdminRepository): ConfigurationOptionLookup {
  return {
    async findByGroupAndCode(groupCode, code): Promise<ConfigurationOptionRef | null> {
      const row = await repo.findOptionByGroupCodeAndOptionCode(groupCode, code.trim());
      if (!row) return null;
      return {
        code: row.code,
        label: row.label,
        isActive: row.isActive,
        metadata: (row.metadata ?? {}) as Record<string, unknown>,
        groupCode: row.groupCode as ConfigurationGroupCode,
      };
    },
  };
}

/** Lookup em memória para testes unitários. */
export function makeInMemoryConfigurationOptionLookup(
  options: ReadonlyArray<ConfigurationOptionRef>,
): ConfigurationOptionLookup {
  return {
    async findByGroupAndCode(groupCode, code) {
      return options.find((item) => item.groupCode === groupCode && item.code === code.trim()) ?? null;
    },
  };
}
