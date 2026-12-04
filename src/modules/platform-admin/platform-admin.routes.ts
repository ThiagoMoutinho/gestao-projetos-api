import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";

import type { Database } from "../../db/types";
import { getAuthUser, requireAuth } from "../../lib/session";
import { DrizzlePlatformAdminRepository } from "./platform-admin.repository";
import {
  adminCapabilityCatalogSchema,
  adminGrantChangeListSchema,
  adminGrantListSchema,
  adminGrantSchema,
  configurationChangeListSchema,
  configurationGroupListSchema,
  configurationOptionListSchema,
  configurationOptionSchema,
  createOptionBodySchema,
  grantCapabilityBodySchema,
  groupCodeParamsSchema,
  listOptionsQuerySchema,
  myCapabilitiesResponseSchema,
  optionParamsSchema,
  platformAdminErrors,
  revokeCapabilityBodySchema,
  updateOptionBodySchema,
} from "./platform-admin.schema";
import { makePlatformAdminUseCases, type PlatformAdminUseCases } from "./platform-admin.use-cases";

const tags = ["Administração da plataforma"];
const security = [{ cookieAuth: [] }];

export function makePlatformAdminModule(database: Database) {
  return makePlatformAdminUseCases(new DrizzlePlatformAdminRepository(database));
}

export function makePlatformAdminRoutes(useCases: PlatformAdminUseCases): FastifyPluginAsyncZod {
  return async (app) => {
    app.addHook("preHandler", requireAuth);

    app.get(
      "/admin/capabilities",
      {
        schema: {
          operationId: "getMyAdminCapabilities",
          tags,
          summary: "Capacidades administrativas do usuário autenticado",
          security,
          response: { 200: myCapabilitiesResponseSchema, ...platformAdminErrors },
        },
      },
      (request) => useCases.myCapabilities(getAuthUser(request)),
    );

    app.get(
      "/admin/configuration/groups",
      {
        schema: {
          operationId: "listConfigurationGroups",
          tags,
          summary: "Listar grupos de configuração (VIEW_CONFIGURATION)",
          security,
          response: { 200: configurationGroupListSchema, ...platformAdminErrors },
        },
      },
      (request) => useCases.listGroups(getAuthUser(request)),
    );

    app.get(
      "/admin/configuration/:groupCode/options",
      {
        schema: {
          operationId: "listConfigurationOptions",
          tags,
          summary: "Listar opções de um grupo (ativas para todos; inativas com VIEW_CONFIGURATION)",
          security,
          params: groupCodeParamsSchema,
          querystring: listOptionsQuerySchema,
          response: { 200: configurationOptionListSchema, ...platformAdminErrors },
        },
      },
      (request) =>
        useCases.listOptions(
          getAuthUser(request),
          request.params.groupCode,
          request.query.includeInactive === "true",
        ),
    );

    app.post(
      "/admin/configuration/:groupCode/options",
      {
        schema: {
          operationId: "createConfigurationOption",
          tags,
          summary: "Criar opção de catálogo (MANAGE_CONFIGURATION)",
          security,
          params: groupCodeParamsSchema,
          body: createOptionBodySchema,
          response: { 201: configurationOptionSchema, ...platformAdminErrors },
        },
      },
      async (request, reply) =>
        reply.code(201).send(await useCases.createOption(getAuthUser(request), request.params.groupCode, request.body)),
    );

    app.patch(
      "/admin/configuration/:groupCode/options/:optionId",
      {
        schema: {
          operationId: "updateConfigurationOption",
          tags,
          summary: "Editar, ativar ou desativar opção (MANAGE_CONFIGURATION)",
          security,
          params: optionParamsSchema,
          body: updateOptionBodySchema,
          response: { 200: configurationOptionSchema, ...platformAdminErrors },
        },
      },
      (request) =>
        useCases.updateOption(getAuthUser(request), request.params.groupCode, request.params.optionId, request.body),
    );

    app.get(
      "/admin/configuration/:groupCode/changes",
      {
        schema: {
          operationId: "listConfigurationOptionChanges",
          tags,
          summary: "Auditoria de alterações do grupo (VIEW_CONFIGURATION_AUDIT)",
          security,
          params: groupCodeParamsSchema,
          response: { 200: configurationChangeListSchema, ...platformAdminErrors },
        },
      },
      (request) => useCases.listChanges(getAuthUser(request), request.params.groupCode),
    );

    app.get(
      "/admin/capability-catalog",
      {
        schema: {
          operationId: "listAdminCapabilityCatalog",
          tags,
          summary: "Catálogo de capacidades nominais (MANAGE_USERS)",
          security,
          response: { 200: adminCapabilityCatalogSchema, ...platformAdminErrors },
        },
      },
      (request) => useCases.listCapabilityCatalog(getAuthUser(request)),
    );

    app.get(
      "/admin/grants",
      {
        schema: {
          operationId: "listAdminCapabilityGrants",
          tags,
          summary: "Listar grants nominais (MANAGE_USERS)",
          security,
          response: { 200: adminGrantListSchema, ...platformAdminErrors },
        },
      },
      (request) => useCases.listGrants(getAuthUser(request)),
    );

    app.post(
      "/admin/grants",
      {
        schema: {
          operationId: "grantAdminCapability",
          tags,
          summary: "Conceder capacidade nominal (MANAGE_USERS); proíbe autoelevação",
          security,
          body: grantCapabilityBodySchema,
          response: { 201: adminGrantSchema, ...platformAdminErrors },
        },
      },
      async (request, reply) => reply.code(201).send(await useCases.grantCapability(getAuthUser(request), request.body)),
    );

    app.post(
      "/admin/grants/revoke",
      {
        schema: {
          operationId: "revokeAdminCapability",
          tags,
          summary: "Revogar capacidade nominal (MANAGE_USERS); proíbe autoelevação",
          security,
          body: revokeCapabilityBodySchema,
          response: { 200: z.object({ ok: z.literal(true) }), ...platformAdminErrors },
        },
      },
      (request) => useCases.revokeCapability(getAuthUser(request), request.body),
    );

    app.get(
      "/admin/grants/changes",
      {
        schema: {
          operationId: "listAdminCapabilityGrantChanges",
          tags,
          summary: "Histórico de concessões e revogações (MANAGE_USERS)",
          security,
          response: { 200: adminGrantChangeListSchema, ...platformAdminErrors },
        },
      },
      (request) => useCases.listGrantChanges(getAuthUser(request)),
    );
  };
}
