import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { UserRole } from "../../lib/session";
import type { ProjectMemberRole } from "../projects/schemas/projects.schema";
import type { ProjectAccessContext } from "../projects/projects.authorization";
import {
  actsAsSupplier,
  hasAnyWritePermission,
  isReadOnlyProjectMember,
  resolveProjectPermissions,
  type ProjectPermission,
} from "./permission-matrix";
import { GLOBAL_ROLES, PROJECT_ROLES, ROLE_RESPONSIBILITIES } from "./roles";

function context(
  globalRole: UserRole,
  options?: { userId?: string; ownerId?: string; memberRoles?: ProjectMemberRole[] },
): ProjectAccessContext {
  return {
    globalRole,
    userId: options?.userId ?? "user-1",
    ownerId: options?.ownerId ?? "owner-1",
    memberRoles: options?.memberRoles ?? [],
  };
}

function granted(ctx: ProjectAccessContext): ProjectPermission[] {
  const map = resolveProjectPermissions(ctx);
  return (Object.keys(map) as ProjectPermission[]).filter((key) => map[key]);
}

describe("catálogo de papéis e responsabilidades", () => {
  it("lista os perfis globais e papéis de projeto oficiais", () => {
    assert.deepEqual([...GLOBAL_ROLES], ["ADMIN", "PMO", "COORDENADOR", "GESTOR", "FORNECEDOR", "COLABORADOR"]);
    assert.ok(PROJECT_ROLES.includes("PATROCINADOR"));
    assert.ok(PROJECT_ROLES.includes("RESPONSAVEL_TECNICO"));
    assert.ok(ROLE_RESPONSIBILITIES.some((role) => role.id === "PATROCINADOR"));
    assert.ok(ROLE_RESPONSIBILITIES.some((role) => role.id === "RESPONSAVEL_TECNICO"));
  });
});

describe("matriz de permissões — segregação", () => {
  it("patrocinador vinculado só consulta o projeto (sem escritas)", () => {
    const ctx = context("COLABORADOR", { memberRoles: ["PATROCINADOR"] });
    const map = resolveProjectPermissions(ctx);
    assert.equal(map.VIEW_PROJECT, true);
    assert.equal(map.EDIT_PROJECT, false);
    assert.equal(map.MANAGE_TEAM, false);
    assert.equal(map.MANAGE_EAP_STRUCTURE, false);
    assert.equal(map.CREATE_EAP_ITEMS, false);
    assert.equal(map.REGISTER_EVIDENCE, false);
    assert.equal(map.RESCHEDULE, false);
    assert.equal(map.HOMOLOGATE_MILESTONE_DEFAULT, false);
    assert.equal(map.SUBMIT_DELIVERY, false);
    assert.equal(map.CLOSE_PROJECT, false);
    assert.equal(isReadOnlyProjectMember(ctx.memberRoles), true);
    assert.equal(hasAnyWritePermission(ctx), false);
  });

  it("observador vinculado só consulta", () => {
    const ctx = context("COLABORADOR", { memberRoles: ["OBSERVADOR"] });
    const map = resolveProjectPermissions(ctx);
    assert.equal(map.VIEW_PROJECT, true);
    assert.equal(map.EDIT_PROJECT, false);
    assert.equal(map.CREATE_EAP_ITEMS, false);
    assert.equal(map.HOMOLOGATE_MILESTONE_DEFAULT, false);
    assert.equal(map.RESCHEDULE, false);
    assert.equal(isReadOnlyProjectMember(["OBSERVADOR"]), true);
  });

  it("responsável técnico contribui sem gestão automática", () => {
    const ctx = context("COLABORADOR", { memberRoles: ["RESPONSAVEL_TECNICO"] });
    const map = resolveProjectPermissions(ctx);
    assert.equal(map.VIEW_PROJECT, true);
    assert.equal(map.CREATE_EAP_ITEMS, true);
    assert.equal(map.REGISTER_EVIDENCE, true);
    assert.equal(map.SUBMIT_DELIVERY, true);
    assert.equal(map.MANAGE_TEAM, false);
    assert.equal(map.MANAGE_EAP_STRUCTURE, false);
    assert.equal(map.RESCHEDULE, false);
    assert.equal(map.HOMOLOGATE_MILESTONE_DEFAULT, false);
    assert.equal(map.CLOSE_PROJECT, false);
    assert.equal(map.EDIT_PROJECT, false);
  });

  it("fornecedor não homologa nem gerencia equipe/estrutura", () => {
    const ctx = context("FORNECEDOR", { memberRoles: ["FORNECEDOR"] });
    const map = resolveProjectPermissions(ctx);
    assert.equal(map.VIEW_PROJECT, true);
    assert.equal(map.CREATE_EAP_ITEMS, true);
    assert.equal(map.REGISTER_EVIDENCE, true);
    assert.equal(map.DELIVER_MILESTONE, true);
    assert.equal(map.SUBMIT_DELIVERY, true);
    assert.equal(map.HOMOLOGATE_MILESTONE_DEFAULT, false);
    assert.equal(map.MANAGE_TEAM, false);
    assert.equal(map.MANAGE_EAP_STRUCTURE, false);
    assert.equal(map.RESCHEDULE, false);
    assert.equal(map.VALIDATE_RESULTS, false);
    assert.equal(actsAsSupplier(ctx), true);
  });

  it("fornecedor com papel GESTOR no projeto ainda não homologa nem reprograma (perfil bloqueia)", () => {
    const ctx = context("FORNECEDOR", { memberRoles: ["GESTOR"] });
    const map = resolveProjectPermissions(ctx);
    assert.equal(map.HOMOLOGATE_MILESTONE_DEFAULT, false);
    assert.equal(map.RESCHEDULE, false);
    assert.equal(map.MANAGE_TEAM, false);
  });

  it("gestor vinculado gerencia o projeto na sua alçada", () => {
    const ctx = context("GESTOR", { memberRoles: ["GESTOR"] });
    const map = resolveProjectPermissions(ctx);
    assert.equal(map.VIEW_PROJECT, true);
    assert.equal(map.EDIT_PROJECT, true);
    assert.equal(map.MANAGE_TEAM, true);
    assert.equal(map.MANAGE_EAP_STRUCTURE, true);
    assert.equal(map.RESCHEDULE, true);
    assert.equal(map.HOMOLOGATE_MILESTONE_DEFAULT, true);
    assert.equal(map.CLOSE_PROJECT, true);
    assert.equal(map.VALIDATE_EXECUTIVE_SUMMARY, false);
    assert.equal(map.LIST_ALL_PROJECTS, false);
  });

  it("gestor global sem vínculo não gerencia o projeto", () => {
    const map = resolveProjectPermissions(context("GESTOR"));
    assert.equal(map.VIEW_PROJECT, false);
    assert.equal(map.EDIT_PROJECT, false);
    assert.equal(map.MANAGE_TEAM, false);
    assert.equal(map.RESCHEDULE, false);
  });

  it("PMO governa o portfólio e valida o resumo executivo", () => {
    const map = resolveProjectPermissions(context("PMO"));
    assert.equal(map.LIST_ALL_PROJECTS, true);
    assert.equal(map.CREATE_PROJECT, true);
    assert.equal(map.VIEW_PROJECT, true);
    assert.equal(map.EDIT_PROJECT, true);
    assert.equal(map.MANAGE_TEAM, true);
    assert.equal(map.RESCHEDULE, true);
    assert.equal(map.HOMOLOGATE_MILESTONE_DEFAULT, true);
    assert.equal(map.VALIDATE_EXECUTIVE_SUMMARY, true);
    assert.equal(map.MANAGE_DELIVERY_TEMPLATES, true);
    assert.equal(map.SUBMIT_DELIVERY, false);
  });

  it("coordenador supervisiona e homologa, mas não reprograma nem valida resumo", () => {
    const map = resolveProjectPermissions(context("COORDENADOR"));
    assert.equal(map.LIST_ALL_PROJECTS, true);
    assert.equal(map.VIEW_PROJECT, true);
    assert.equal(map.HOMOLOGATE_MILESTONE_DEFAULT, true);
    assert.equal(map.CLOSE_PROJECT, true);
    assert.equal(map.RESCHEDULE, false);
    assert.equal(map.VALIDATE_EXECUTIVE_SUMMARY, false);
    assert.equal(map.CREATE_PROJECT, false);
  });

  it("ADMIN administra a plataforma sem homologar só por ser admin", () => {
    const map = resolveProjectPermissions(context("ADMIN"));
    assert.equal(map.LIST_ALL_PROJECTS, true);
    assert.equal(map.CREATE_PROJECT, true);
    assert.equal(map.MANAGE_DELIVERY_TEMPLATES, true);
    assert.equal(map.HOMOLOGATE_MILESTONE_DEFAULT, false);
    assert.equal(map.VALIDATE_EXECUTIVE_SUMMARY, false);
    assert.equal(map.SUBMIT_DELIVERY, false);
  });

  it("usuário sem vínculo autorizado não acessa o projeto", () => {
    const colaborador = resolveProjectPermissions(context("COLABORADOR"));
    const fornecedor = resolveProjectPermissions(context("FORNECEDOR"));
    assert.equal(colaborador.VIEW_PROJECT, false);
    assert.equal(fornecedor.VIEW_PROJECT, false);
    assert.equal(colaborador.EDIT_PROJECT, false);
    assert.equal(colaborador.MANAGE_TEAM, false);
    assert.equal(fornecedor.MANAGE_TEAM, false);
    assert.equal(granted(context("COLABORADOR")).includes("VIEW_PROJECT"), false);
  });

  it("isReadOnlyProjectMember distingue consulta de papéis operacionais", () => {
    assert.equal(isReadOnlyProjectMember(["PATROCINADOR"]), true);
    assert.equal(isReadOnlyProjectMember(["OBSERVADOR", "PATROCINADOR"]), true);
    assert.equal(isReadOnlyProjectMember(["RESPONSAVEL_TECNICO"]), false);
    assert.equal(isReadOnlyProjectMember(["GESTOR"]), false);
    assert.equal(isReadOnlyProjectMember([]), false);
  });
});
