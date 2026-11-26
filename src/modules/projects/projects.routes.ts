import type { FastifyPluginAsyncZod } from "fastify-type-provider-zod";
import { z } from "zod";

import { requireAuth } from "../../lib/session";
import type { ProjectsController } from "./projects.controller";
import {
  addProjectMemberBodySchema,
  archiveProjectBodySchema,
  createProjectBodySchema,
  errorResponses,
  projectArchiveResponseSchema,
  projectDetailResponseSchema,
  projectIdParamsSchema,
  projectListResponseSchema,
  memberCandidateListResponseSchema,
  projectMemberListResponseSchema,
  projectMemberParamsSchema,
  projectMemberSchema,
  updateProjectBodySchema,
  updateProjectMemberBodySchema,
} from "./schemas/projects.schema";

export function makeProjectsRoutes(
  controller: ProjectsController,
): FastifyPluginAsyncZod {
  return async (app) => {
    app.addHook("preHandler", requireAuth);

    app.post(
      "/projects",
      {
        schema: {
          operationId: "createProject",
          tags: ["Projetos"],
          summary: "Cadastrar projeto",
          security: [{ cookieAuth: [] }],
          body: createProjectBodySchema,
          response: {
            201: projectDetailResponseSchema,
            ...errorResponses,
          },
        },
      },
      (request, reply) => controller.create(request, reply),
    );

    app.get(
      "/projects",
      {
        schema: {
          operationId: "listProjects",
          tags: ["Projetos"],
          summary: "Listar projetos acessíveis",
          security: [{ cookieAuth: [] }],
          response: {
            200: projectListResponseSchema,
            401: errorResponses[401],
          },
        },
      },
      (request) => controller.list(request),
    );

    app.get(
      "/me/projects",
      {
        schema: {
          operationId: "listMyProjects",
          tags: ["Me"],
          summary: "Listar projetos do usuário autenticado",
          security: [{ cookieAuth: [] }],
          response: {
            200: projectListResponseSchema,
            401: errorResponses[401],
          },
        },
      },
      (request) => controller.listMine(request),
    );

    app.get(
      "/projects/:id",
      {
        schema: {
          operationId: "getProject",
          tags: ["Projetos"],
          summary: "Consultar detalhes do projeto",
          security: [{ cookieAuth: [] }],
          params: projectIdParamsSchema,
          response: {
            200: projectDetailResponseSchema,
            ...errorResponses,
          },
        },
      },
      (request) => controller.get(request),
    );

    app.patch(
      "/projects/:id",
      {
        schema: {
          operationId: "updateProject",
          tags: ["Projetos"],
          summary: "Atualizar projeto",
          security: [{ cookieAuth: [] }],
          params: projectIdParamsSchema,
          body: updateProjectBodySchema,
          response: {
            200: projectDetailResponseSchema,
            ...errorResponses,
          },
        },
      },
      (request) => controller.update(request),
    );

    app.post(
      "/projects/:id/archive",
      {
        schema: {
          operationId: "archiveProject",
          tags: ["Projetos"],
          summary: "Arquivar projeto",
          description:
            "Arquivamento soft com motivo e justificativa obrigatórios: o projeto sai das abas Ativos/Concluídos, sem apagar EAP, datas, evidências ou situação. Quem pode editar o cadastro também pode arquivar.",
          security: [{ cookieAuth: [] }],
          params: projectIdParamsSchema,
          body: archiveProjectBodySchema,
          response: {
            200: projectArchiveResponseSchema,
            ...errorResponses,
          },
        },
      },
      (request) => controller.archive(request),
    );

    app.post(
      "/projects/:id/unarchive",
      {
        schema: {
          operationId: "unarchiveProject",
          tags: ["Projetos"],
          summary: "Desarquivar projeto",
          description: "Remove o arquivamento soft; o projeto volta às abas conforme a situação.",
          security: [{ cookieAuth: [] }],
          params: projectIdParamsSchema,
          response: {
            204: z.undefined(),
            ...errorResponses,
          },
        },
      },
      (request, reply) => controller.unarchive(request, reply),
    );

    app.get(
      "/projects/:id/members",
      {
        schema: {
          operationId: "listProjectMembers",
          tags: ["Participantes"],
          summary: "Listar participantes do projeto",
          security: [{ cookieAuth: [] }],
          params: projectIdParamsSchema,
          response: {
            200: projectMemberListResponseSchema,
            ...errorResponses,
          },
        },
      },
      (request) => controller.listMembers(request),
    );

    app.get(
      "/projects/:id/member-candidates",
      {
        schema: {
          operationId: "listProjectMemberCandidates",
          tags: ["Participantes"],
          summary: "Usuários ativos que podem compor a equipe (somente quem gerencia participantes)",
          security: [{ cookieAuth: [] }],
          params: projectIdParamsSchema,
          response: {
            200: memberCandidateListResponseSchema,
            ...errorResponses,
          },
        },
      },
      (request) => controller.listMemberCandidates(request),
    );

    app.post(
      "/projects/:id/members",
      {
        schema: {
          operationId: "addProjectMember",
          tags: ["Participantes"],
          summary: "Adicionar participante",
          security: [{ cookieAuth: [] }],
          params: projectIdParamsSchema,
          body: addProjectMemberBodySchema,
          response: {
            201: projectMemberSchema,
            ...errorResponses,
          },
        },
      },
      (request, reply) => controller.addMember(request, reply),
    );

    app.patch(
      "/projects/:id/members/:memberId",
      {
        schema: {
          operationId: "updateProjectMember",
          tags: ["Participantes"],
          summary: "Alterar função do participante",
          security: [{ cookieAuth: [] }],
          params: projectMemberParamsSchema,
          body: updateProjectMemberBodySchema,
          response: {
            200: projectMemberSchema,
            ...errorResponses,
          },
        },
      },
      (request) => controller.updateMember(request),
    );

    app.delete(
      "/projects/:id/members/:memberId",
      {
        schema: {
          operationId: "removeProjectMember",
          tags: ["Participantes"],
          summary: "Remover participante",
          security: [{ cookieAuth: [] }],
          params: projectMemberParamsSchema,
          response: {
            204: z.undefined(),
            ...errorResponses,
          },
        },
      },
      (request, reply) => controller.removeMember(request, reply),
    );
  };
}
