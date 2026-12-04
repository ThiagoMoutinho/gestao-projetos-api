import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

import { user } from "./auth-schema";

/** Capacidades nominais de plataforma (só usuários com role ADMIN podem receber grants). */
export const ADMIN_CAPABILITY_CODES = [
  "VIEW_ADMIN_AREA",
  "MANAGE_USERS",
  "MANAGE_CALENDAR",
  "MANAGE_NOTIFICATIONS",
  "VIEW_CONFIGURATION",
  "MANAGE_CONFIGURATION",
  "VIEW_CONFIGURATION_AUDIT",
] as const;

export type AdminCapabilityCode = (typeof ADMIN_CAPABILITY_CODES)[number];

/**
 * Atribuição nominal de capacidade administrativa.
 * ADMIN sem grant não herda poderes de negócio (homologar, reprogramar, etc.).
 */
export const adminCapabilityGrants = pgTable(
  "admin_capability_grants",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    capability: text("capability").notNull(),
    grantedBy: text("granted_by")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    grantedAt: timestamp("granted_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("admin_capability_grants_user_cap_uidx").on(table.userId, table.capability),
    index("admin_capability_grants_user_idx").on(table.userId),
    check(
      "admin_capability_grants_capability_chk",
      sql`${table.capability} IN (
        'VIEW_ADMIN_AREA',
        'MANAGE_USERS',
        'MANAGE_CALENDAR',
        'MANAGE_NOTIFICATIONS',
        'VIEW_CONFIGURATION',
        'MANAGE_CONFIGURATION',
        'VIEW_CONFIGURATION_AUDIT'
      )`,
    ),
  ],
);

/** Auditoria append-only de concessão e revogação de capacidades nominais. */
export const adminCapabilityGrantChanges = pgTable(
  "admin_capability_grant_changes",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    capability: text("capability").notNull(),
    actorId: text("actor_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    action: text("action").notNull(),
    reason: text("reason").notNull(),
    before: jsonb("before").$type<Record<string, unknown> | null>(),
    after: jsonb("after").$type<Record<string, unknown> | null>(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("admin_capability_grant_changes_user_idx").on(table.userId, table.createdAt),
    index("admin_capability_grant_changes_actor_idx").on(table.actorId, table.createdAt),
    check("admin_capability_grant_changes_action_chk", sql`${table.action} IN ('GRANT', 'REVOKE')`),
    check(
      "admin_capability_grant_changes_capability_chk",
      sql`${table.capability} IN (
        'VIEW_ADMIN_AREA',
        'MANAGE_USERS',
        'MANAGE_CALENDAR',
        'MANAGE_NOTIFICATIONS',
        'VIEW_CONFIGURATION',
        'MANAGE_CONFIGURATION',
        'VIEW_CONFIGURATION_AUDIT'
      )`,
    ),
    check("admin_capability_grant_changes_reason_chk", sql`length(btrim(${table.reason})) > 0`),
  ],
);

/** Grupos de catálogo dinâmico (motivos, kinds cosméticos, etc.). */
export const configurationGroups = pgTable(
  "configuration_groups",
  {
    id: text("id").primaryKey(),
    code: text("code").notNull(),
    label: text("label").notNull(),
    description: text("description"),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("configuration_groups_code_uidx").on(table.code),
    check("configuration_groups_code_chk", sql`length(btrim(${table.code})) > 0`),
    check("configuration_groups_label_chk", sql`length(btrim(${table.label})) > 0`),
  ],
);

/** Opções administráveis de um grupo (código estável + rótulo; soft-deactivate). */
export const configurationOptions = pgTable(
  "configuration_options",
  {
    id: text("id").primaryKey(),
    groupId: text("group_id")
      .notNull()
      .references(() => configurationGroups.id, { onDelete: "restrict" }),
    code: text("code").notNull(),
    label: text("label").notNull(),
    sortOrder: integer("sort_order").default(0).notNull(),
    isActive: boolean("is_active").default(true).notNull(),
    /** Flags estruturais (ex.: protected, glpiValidator) — regras C permanecem no código. */
    metadata: jsonb("metadata").$type<Record<string, unknown>>().default({}).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("configuration_options_group_code_uidx").on(table.groupId, table.code),
    index("configuration_options_group_active_idx").on(table.groupId, table.isActive, table.sortOrder),
    check("configuration_options_code_chk", sql`length(btrim(${table.code})) > 0`),
    check("configuration_options_label_chk", sql`length(btrim(${table.label})) > 0`),
  ],
);

/** Auditoria append-only de alterações em opções de configuração. */
export const configurationOptionChanges = pgTable(
  "configuration_option_changes",
  {
    id: text("id").primaryKey(),
    optionId: text("option_id").notNull(),
    groupCode: text("group_code").notNull(),
    optionCode: text("option_code").notNull(),
    actorId: text("actor_id")
      .notNull()
      .references(() => user.id, { onDelete: "restrict" }),
    action: text("action").notNull(),
    before: jsonb("before").$type<Record<string, unknown> | null>(),
    after: jsonb("after").$type<Record<string, unknown> | null>(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    check(
      "configuration_option_changes_action_chk",
      sql`${table.action} IN ('CREATE', 'UPDATE', 'ACTIVATE', 'DEACTIVATE')`,
    ),
    index("configuration_option_changes_option_idx").on(table.optionId, table.createdAt),
    index("configuration_option_changes_group_idx").on(table.groupCode, table.createdAt),
  ],
);
