/**
 * Homologação operacional da tarefa 137 no banco local (gestao-projetos).
 * Não altera produção. Executa ciclo controlado de grants + checagens de catálogo.
 *
 * Uso: pnpm exec tsx src/scripts/homologation-138.ts
 */
import "dotenv/config";

import { sql } from "drizzle-orm";

import { db } from "../db";
import { HttpError } from "../lib/http-error";
import type { AuthUser } from "../lib/session";
import { DrizzlePlatformAdminRepository } from "../modules/platform-admin/platform-admin.repository";
import { makePlatformAdminUseCases } from "../modules/platform-admin/platform-admin.use-cases";

function ok(condition: boolean, message: string) {
  if (!condition) throw new Error(`FALHA: ${message}`);
  console.log(`OK  ${message}`);
}

async function main() {
  const repo = new DrizzlePlatformAdminRepository(db);
  const useCases = makePlatformAdminUseCases(repo);

  const admins = (
    await db.execute(sql`select id, name, email from "user" where role = 'ADMIN' and is_active = true order by email`)
  ).rows as Array<{ id: string; name: string; email: string }>;
  ok(admins.length >= 2, `há pelo menos 2 ADMIN ativos (encontrados: ${admins.length})`);

  const actorRow = admins[0]!;
  const targetRow = admins[1]!;
  const actor: AuthUser = {
    id: actorRow.id,
    name: actorRow.name,
    email: actorRow.email,
    role: "ADMIN",
  };

  // Capacidade de ensaio: VIEW_CONFIGURATION_AUDIT (menor risco operacional).
  const capability = "VIEW_CONFIGURATION_AUDIT" as const;
  const had = await repo.hasCapability(targetRow.id, capability);
  if (had) {
    await useCases.revokeCapability(actor, {
      userId: targetRow.id,
      capability,
      reason: "Homologação 138: revogação temporária controlada.",
    });
    ok(!(await repo.hasCapability(targetRow.id, capability)), "revogação remove autorização imediatamente");
  }

  await useCases.grantCapability(actor, {
    userId: targetRow.id,
    capability,
    reason: "Homologação 138: concessão controlada para auditoria.",
  });
  ok(await repo.hasCapability(targetRow.id, capability), "concessão aplica autorização imediatamente");

  try {
    await useCases.grantCapability(actor, {
      userId: actor.id,
      capability: "MANAGE_CALENDAR",
      reason: "Tentativa de autoelevação.",
    });
    throw new Error("autoelevação deveria falhar");
  } catch (error) {
    ok(error instanceof HttpError && error.code === "ADMIN_GRANT_SELF", "API rejeita autoelevação (ADMIN_GRANT_SELF)");
  }

  const changes = await useCases.listGrantChanges(actor);
  const recent = changes.data.filter((row) => row.userId === targetRow.id && row.capability === capability);
  ok(recent.some((row) => row.action === "GRANT"), "histórico registra GRANT com autor e alvo");
  if (had) {
    ok(recent.some((row) => row.action === "REVOKE"), "histórico registra REVOKE anterior");
  }
  ok(recent.every((row) => row.reason.trim().length > 0 && row.actorId === actor.id), "histórico tem justificativa e actorId");

  // Catálogo DELIVERY_EVIDENCE_KIND
  const options = await useCases.listOptions(actor, "DELIVERY_EVIDENCE_KIND", true);
  ok(options.data.length === 4, `DELIVERY_EVIDENCE_KIND tem 4 opções (há ${options.data.length})`);
  ok(
    options.data.every((row) => ["SHAREPOINT", "GITLAB_TAG", "GITLAB_RELEASE", "OUTRO"].includes(row.code)),
    "códigos de entrega batem com o seed estrutural",
  );
  try {
    await useCases.createOption(actor, "DELIVERY_EVIDENCE_KIND", { code: "ARBITRARIO", label: "Arbitrário" });
    throw new Error("criação estrutural deveria falhar");
  } catch (error) {
    ok(
      error instanceof HttpError && error.code === "CONFIGURATION_STRUCTURAL_GROUP",
      "não cria códigos arbitrários em DELIVERY_EVIDENCE_KIND",
    );
  }

  const eap = await useCases.listOptions(actor, "EAP_EVIDENCE_KIND", true);
  const glpi = eap.data.find((row) => row.code === "GLPI_TICKET");
  ok(Boolean(glpi?.protected && glpi.isActive), "GLPI_TICKET permanece protegido e ativo");
  if (glpi) {
    try {
      await useCases.updateOption(actor, "EAP_EVIDENCE_KIND", glpi.id, { isActive: false });
      throw new Error("desativar GLPI deveria falhar");
    } catch (error) {
      ok(error instanceof HttpError && error.code === "CONFIGURATION_OPTION_PROTECTED", "GLPI_TICKET não pode ser desativado");
    }
  }

  // Calendário / notificações: capability flags no repositório
  ok(await repo.hasCapability(actor.id, "MANAGE_CALENDAR"), "ator homologador possui MANAGE_CALENDAR");
  ok(await repo.hasCapability(actor.id, "MANAGE_NOTIFICATIONS"), "ator homologador possui MANAGE_NOTIFICATIONS");

  const table = (await db.execute(sql`select count(*)::int as n from admin_capability_grant_changes`)).rows as Array<{
    n: number;
  }>;
  ok(Number(table[0]?.n ?? 0) > 0, `admin_capability_grant_changes contém registros (${table[0]?.n ?? 0})`);

  console.log("\nHomologação 138 (banco local) concluída sem falhas.");
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
