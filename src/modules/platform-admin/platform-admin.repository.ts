import { and, asc, desc, eq, sql } from "drizzle-orm";

import { user } from "../../db/schema/auth-schema";
import {
  adminCapabilityGrantChanges,
  adminCapabilityGrants,
  configurationGroups,
  configurationOptionChanges,
  configurationOptions,
  type AdminCapabilityCode,
} from "../../db/schema/platform-admin";
import type { Database } from "../../db/types";

export type ConfigurationGroupRow = typeof configurationGroups.$inferSelect;
export type ConfigurationOptionRow = typeof configurationOptions.$inferSelect;
export type ConfigurationChangeRow = typeof configurationOptionChanges.$inferSelect;
export type AdminCapabilityGrantRow = typeof adminCapabilityGrants.$inferSelect;
export type AdminCapabilityGrantChangeRow = typeof adminCapabilityGrantChanges.$inferSelect;

export type AdminGrantListItem = AdminCapabilityGrantRow & {
  userName: string;
  userEmail: string;
  userRole: string;
  userIsActive: boolean;
};

export type PlatformAdminRepository = {
  listCapabilities(userId: string): Promise<AdminCapabilityCode[]>;
  hasCapability(userId: string, capability: AdminCapabilityCode): Promise<boolean>;
  listGrants(): Promise<AdminGrantListItem[]>;
  findGrant(userId: string, capability: AdminCapabilityCode): Promise<AdminCapabilityGrantRow | null>;
  findAdminUser(userId: string): Promise<{ id: string; name: string; email: string; role: string; isActive: boolean } | null>;
  insertGrant(input: {
    id: string;
    userId: string;
    capability: AdminCapabilityCode;
    grantedBy: string;
  }): Promise<AdminCapabilityGrantRow>;
  deleteGrant(id: string): Promise<void>;
  insertGrantChange(input: {
    id: string;
    userId: string;
    capability: AdminCapabilityCode;
    actorId: string;
    action: "GRANT" | "REVOKE";
    reason: string;
    before: Record<string, unknown> | null;
    after: Record<string, unknown> | null;
  }): Promise<void>;
  listGrantChanges(limit: number): Promise<AdminCapabilityGrantChangeRow[]>;
  listGroups(): Promise<Array<ConfigurationGroupRow & { optionCount: number; activeOptionCount: number }>>;
  findGroupByCode(code: string): Promise<ConfigurationGroupRow | null>;
  listOptions(groupId: string, includeInactive: boolean): Promise<ConfigurationOptionRow[]>;
  findOptionById(id: string): Promise<ConfigurationOptionRow | null>;
  findOptionByGroupAndCode(groupId: string, code: string): Promise<ConfigurationOptionRow | null>;
  /** Resolve opção pelo código do grupo (ativo ou inativo) — membership / histórico. */
  findOptionByGroupCodeAndOptionCode(
    groupCode: string,
    optionCode: string,
  ): Promise<(ConfigurationOptionRow & { groupCode: string }) | null>;
  createOption(input: {
    id: string;
    groupId: string;
    code: string;
    label: string;
    sortOrder: number;
    metadata: Record<string, unknown>;
  }): Promise<ConfigurationOptionRow>;
  updateOption(
    id: string,
    patch: Partial<Pick<ConfigurationOptionRow, "label" | "sortOrder" | "isActive" | "metadata" | "updatedAt">>,
  ): Promise<ConfigurationOptionRow>;
  insertChange(input: {
    id: string;
    optionId: string;
    groupCode: string;
    optionCode: string;
    actorId: string;
    action: "CREATE" | "UPDATE" | "ACTIVATE" | "DEACTIVATE";
    before: Record<string, unknown> | null;
    after: Record<string, unknown> | null;
  }): Promise<void>;
  listChanges(groupCode: string, limit: number): Promise<ConfigurationChangeRow[]>;
};

export class DrizzlePlatformAdminRepository implements PlatformAdminRepository {
  constructor(private readonly db: Database) {}

  async listCapabilities(userId: string): Promise<AdminCapabilityCode[]> {
    const rows = await this.db
      .select({ capability: adminCapabilityGrants.capability })
      .from(adminCapabilityGrants)
      .where(eq(adminCapabilityGrants.userId, userId));
    return rows.map((row) => row.capability as AdminCapabilityCode);
  }

  async hasCapability(userId: string, capability: AdminCapabilityCode): Promise<boolean> {
    const [row] = await this.db
      .select({ id: adminCapabilityGrants.id })
      .from(adminCapabilityGrants)
      .where(and(eq(adminCapabilityGrants.userId, userId), eq(adminCapabilityGrants.capability, capability)))
      .limit(1);
    return Boolean(row);
  }

  async listGrants(): Promise<AdminGrantListItem[]> {
    const rows = await this.db
      .select({
        id: adminCapabilityGrants.id,
        userId: adminCapabilityGrants.userId,
        capability: adminCapabilityGrants.capability,
        grantedBy: adminCapabilityGrants.grantedBy,
        grantedAt: adminCapabilityGrants.grantedAt,
        userName: user.name,
        userEmail: user.email,
        userRole: user.role,
        userIsActive: user.isActive,
      })
      .from(adminCapabilityGrants)
      .innerJoin(user, eq(adminCapabilityGrants.userId, user.id))
      .orderBy(asc(user.name), asc(adminCapabilityGrants.capability));
    return rows.map((row) => ({
      ...row,
      capability: row.capability as AdminCapabilityCode,
    }));
  }

  async findGrant(userId: string, capability: AdminCapabilityCode) {
    const [row] = await this.db
      .select()
      .from(adminCapabilityGrants)
      .where(and(eq(adminCapabilityGrants.userId, userId), eq(adminCapabilityGrants.capability, capability)))
      .limit(1);
    return row ?? null;
  }

  async findAdminUser(userId: string) {
    const [row] = await this.db
      .select({
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        isActive: user.isActive,
      })
      .from(user)
      .where(eq(user.id, userId))
      .limit(1);
    return row ?? null;
  }

  async insertGrant(input: {
    id: string;
    userId: string;
    capability: AdminCapabilityCode;
    grantedBy: string;
  }) {
    const [row] = await this.db.insert(adminCapabilityGrants).values(input).returning();
    return row;
  }

  async deleteGrant(id: string) {
    await this.db.delete(adminCapabilityGrants).where(eq(adminCapabilityGrants.id, id));
  }

  async insertGrantChange(input: {
    id: string;
    userId: string;
    capability: AdminCapabilityCode;
    actorId: string;
    action: "GRANT" | "REVOKE";
    reason: string;
    before: Record<string, unknown> | null;
    after: Record<string, unknown> | null;
  }) {
    await this.db.insert(adminCapabilityGrantChanges).values(input);
  }

  async listGrantChanges(limit: number) {
    return this.db
      .select()
      .from(adminCapabilityGrantChanges)
      .orderBy(desc(adminCapabilityGrantChanges.createdAt))
      .limit(limit);
  }

  async listGroups() {
    const rows = await this.db
      .select({
        id: configurationGroups.id,
        code: configurationGroups.code,
        label: configurationGroups.label,
        description: configurationGroups.description,
        isActive: configurationGroups.isActive,
        createdAt: configurationGroups.createdAt,
        updatedAt: configurationGroups.updatedAt,
        optionCount: sql<number>`count(${configurationOptions.id})::int`,
        activeOptionCount: sql<number>`count(*) filter (where ${configurationOptions.isActive})::int`,
      })
      .from(configurationGroups)
      .leftJoin(configurationOptions, eq(configurationOptions.groupId, configurationGroups.id))
      .groupBy(configurationGroups.id)
      .orderBy(asc(configurationGroups.label));
    return rows;
  }

  async findGroupByCode(code: string) {
    const [row] = await this.db.select().from(configurationGroups).where(eq(configurationGroups.code, code)).limit(1);
    return row ?? null;
  }

  async listOptions(groupId: string, includeInactive: boolean) {
    const where = includeInactive
      ? eq(configurationOptions.groupId, groupId)
      : and(eq(configurationOptions.groupId, groupId), eq(configurationOptions.isActive, true));
    return this.db
      .select()
      .from(configurationOptions)
      .where(where)
      .orderBy(asc(configurationOptions.sortOrder), asc(configurationOptions.label));
  }

  async findOptionById(id: string) {
    const [row] = await this.db.select().from(configurationOptions).where(eq(configurationOptions.id, id)).limit(1);
    return row ?? null;
  }

  async findOptionByGroupAndCode(groupId: string, code: string) {
    const [row] = await this.db
      .select()
      .from(configurationOptions)
      .where(and(eq(configurationOptions.groupId, groupId), eq(configurationOptions.code, code)))
      .limit(1);
    return row ?? null;
  }

  async findOptionByGroupCodeAndOptionCode(groupCode: string, optionCode: string) {
    const [row] = await this.db
      .select({
        id: configurationOptions.id,
        groupId: configurationOptions.groupId,
        code: configurationOptions.code,
        label: configurationOptions.label,
        sortOrder: configurationOptions.sortOrder,
        isActive: configurationOptions.isActive,
        metadata: configurationOptions.metadata,
        createdAt: configurationOptions.createdAt,
        updatedAt: configurationOptions.updatedAt,
        groupCode: configurationGroups.code,
      })
      .from(configurationOptions)
      .innerJoin(configurationGroups, eq(configurationOptions.groupId, configurationGroups.id))
      .where(and(eq(configurationGroups.code, groupCode), eq(configurationOptions.code, optionCode)))
      .limit(1);
    return row ?? null;
  }

  async createOption(input: {
    id: string;
    groupId: string;
    code: string;
    label: string;
    sortOrder: number;
    metadata: Record<string, unknown>;
  }) {
    const [row] = await this.db
      .insert(configurationOptions)
      .values({
        id: input.id,
        groupId: input.groupId,
        code: input.code,
        label: input.label,
        sortOrder: input.sortOrder,
        metadata: input.metadata,
        isActive: true,
      })
      .returning();
    return row;
  }

  async updateOption(
    id: string,
    patch: Partial<Pick<ConfigurationOptionRow, "label" | "sortOrder" | "isActive" | "metadata" | "updatedAt">>,
  ) {
    const [row] = await this.db.update(configurationOptions).set(patch).where(eq(configurationOptions.id, id)).returning();
    return row;
  }

  async insertChange(input: {
    id: string;
    optionId: string;
    groupCode: string;
    optionCode: string;
    actorId: string;
    action: "CREATE" | "UPDATE" | "ACTIVATE" | "DEACTIVATE";
    before: Record<string, unknown> | null;
    after: Record<string, unknown> | null;
  }) {
    await this.db.insert(configurationOptionChanges).values(input);
  }

  async listChanges(groupCode: string, limit: number) {
    return this.db
      .select()
      .from(configurationOptionChanges)
      .where(eq(configurationOptionChanges.groupCode, groupCode))
      .orderBy(desc(configurationOptionChanges.createdAt))
      .limit(limit);
  }
}
