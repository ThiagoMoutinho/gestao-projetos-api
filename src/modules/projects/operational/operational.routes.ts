import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";

import { requireAuth } from "../../../lib/session";
import { errorResponses, projectIdParamsSchema } from "../schemas/projects.schema";
import {
  decidePauseBodySchema,
  escalatePauseBodySchema,
  extendPauseBodySchema,
  operationalEpisodeListSchema,
  operationalEpisodeSchema,
  registerParalysisBodySchema,
  requestPauseBodySchema,
  resolveParalysisBodySchema,
  restoreOrphanOperationalBodySchema,
  resumePauseBodySchema,
} from "./operational.schema";
import { projectOperationalStateSchema } from "../schemas/projects.schema";
import type { OperationalController } from "./operational.controller";

const episodeParamsSchema = z.object({
  id: z.string().min(1),
  episodeId: z.string().min(1),
});

export function makeOperationalRoutes(
  controller: OperationalController,
): FastifyPluginAsyncZod {
  return async (app) => {
    app.addHook("preHandler", requireAuth);

    app.get(
      "/projects/:id/operational-episodes",
      {
        schema: {
          operationId: "listOperationalEpisodes",
          tags: ["Operação do projeto"],
          summary: "Listar pausas e paralisações do projeto",
          security: [{ cookieAuth: [] }],
          params: projectIdParamsSchema,
          response: { 200: operationalEpisodeListSchema, ...errorResponses },
        },
      },
      (request) => controller.list(request),
    );

    app.post(
      "/projects/:id/pause-requests",
      {
        schema: {
          operationId: "requestProjectPause",
          tags: ["Operação do projeto"],
          summary: "Solicitar pausa formal do projeto",
          security: [{ cookieAuth: [] }],
          params: projectIdParamsSchema,
          body: requestPauseBodySchema,
          response: { 201: operationalEpisodeSchema, ...errorResponses },
        },
      },
      (request, reply) => controller.requestPause(request, reply),
    );

    app.post(
      "/projects/:id/pause-requests/:episodeId/decision",
      {
        schema: {
          operationId: "decideProjectPause",
          tags: ["Operação do projeto"],
          summary: "Aprovar ou rejeitar solicitação de pausa",
          security: [{ cookieAuth: [] }],
          params: episodeParamsSchema,
          body: decidePauseBodySchema,
          response: { 200: operationalEpisodeSchema, ...errorResponses },
        },
      },
      (request) => controller.decidePause(request),
    );

    app.post(
      "/projects/:id/pause-requests/:episodeId/extend",
      {
        schema: {
          operationId: "extendProjectPause",
          tags: ["Operação do projeto"],
          summary: "Prorrogar pausa com nova data de revisão",
          security: [{ cookieAuth: [] }],
          params: episodeParamsSchema,
          body: extendPauseBodySchema,
          response: { 200: operationalEpisodeSchema, ...errorResponses },
        },
      },
      (request) => controller.extendPause(request),
    );

    app.post(
      "/projects/:id/pause-requests/:episodeId/escalate",
      {
        schema: {
          operationId: "escalateProjectPause",
          tags: ["Operação do projeto"],
          summary: "Encaminhar pausa para deliberação do Coordenador",
          security: [{ cookieAuth: [] }],
          params: episodeParamsSchema,
          body: escalatePauseBodySchema,
          response: { 200: operationalEpisodeSchema, ...errorResponses },
        },
      },
      (request) => controller.escalatePause(request),
    );

    app.post(
      "/projects/:id/pause-requests/:episodeId/resume",
      {
        schema: {
          operationId: "resumeProjectPause",
          tags: ["Operação do projeto"],
          summary: "Retomar projeto após pausa",
          security: [{ cookieAuth: [] }],
          params: episodeParamsSchema,
          body: resumePauseBodySchema,
          response: { 200: operationalEpisodeSchema, ...errorResponses },
        },
      },
      (request) => controller.resumePause(request),
    );

    app.post(
      "/projects/:id/paralysis",
      {
        schema: {
          operationId: "registerProjectParalysis",
          tags: ["Operação do projeto"],
          summary: "Registrar paralisação operacional",
          security: [{ cookieAuth: [] }],
          params: projectIdParamsSchema,
          body: registerParalysisBodySchema,
          response: { 201: operationalEpisodeSchema, ...errorResponses },
        },
      },
      (request, reply) => controller.registerParalysis(request, reply),
    );

    app.post(
      "/projects/:id/paralysis/:episodeId/resolve",
      {
        schema: {
          operationId: "resolveProjectParalysis",
          tags: ["Operação do projeto"],
          summary: "Encerrar paralisação após remoção do impedimento",
          security: [{ cookieAuth: [] }],
          params: episodeParamsSchema,
          body: resolveParalysisBodySchema,
          response: { 200: operationalEpisodeSchema, ...errorResponses },
        },
      },
      (request) => controller.resolveParalysis(request),
    );

    app.post(
      "/projects/:id/operational-state/restore",
      {
        schema: {
          operationId: "restoreOrphanOperationalState",
          tags: ["Operação do projeto"],
          summary: "Restaurar execução normal quando não há episódio aberto (legado)",
          security: [{ cookieAuth: [] }],
          params: projectIdParamsSchema,
          body: restoreOrphanOperationalBodySchema,
          response: {
            200: z.object({
              operationalState: projectOperationalStateSchema,
              previousState: projectOperationalStateSchema,
            }),
            ...errorResponses,
          },
        },
      },
      (request) => controller.restoreOrphan(request),
    );
  };
}
