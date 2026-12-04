import fastifyCors from "@fastify/cors";
import fastifySwagger from "@fastify/swagger";
import fastifyApiReference from "@scalar/fastify-api-reference";
import { fromNodeHeaders } from "better-auth/node";
import Fastify from "fastify";
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  ZodTypeProvider,
} from "fastify-type-provider-zod";
import z from "zod";

import { db } from "./db";
import { registerErrorHandler } from "./http/error-handler";
import { auth } from "./lib/auth";
import { makeDeliveryComplianceModule, makeDeliveryComplianceRoutes } from "./modules/eap/delivery-compliance.routes";
import { makeEapRoutes } from "./modules/eap/eap.routes";
import { makeEapModule } from "./modules/eap/factories/make-eap-controller";
import { makeProjectsModule } from "./modules/projects/factories/make-projects-controller";
import { makeOperationalModule } from "./modules/projects/operational/make-operational-module";
import { makeOperationalRoutes } from "./modules/projects/operational/operational.routes";
import { makeBusinessCalendarModule, makeBusinessCalendarRoutes } from "./modules/business-calendar/business-calendar.routes";
import { makeNotificationsModule, makeNotificationsRoutes } from "./modules/notifications/notifications.routes";
import { makeNotificationSchedulerPlugin } from "./modules/notifications/scheduler.plugin";
import { makeUserAdminModule, makeUserAdminRoutes } from "./modules/user-admin/user-admin.routes";
import { makePlatformAdminModule, makePlatformAdminRoutes } from "./modules/platform-admin/platform-admin.routes";
import { makeInstitutionalModule } from "./modules/institutional/factories/make-institutional-module";
import { makeInstitutionalRoutes } from "./modules/institutional/institutional.routes";
import { makeOverviewLayoutModule, makeOverviewLayoutRoutes } from "./modules/overview-layout/overview-layout.routes";
import { makeMemberFunctionsModule, makeMemberFunctionsRoutes } from "./modules/member-functions/member-functions.routes";
import { makeSearchModule, makeSearchRoutes } from "./modules/search/search.routes";
import { makeProjectsRoutes } from "./modules/projects/projects.routes";

export async function buildApp() {
  const app = Fastify({
    logger: true,
  }).withTypeProvider<ZodTypeProvider>();

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerErrorHandler(app);

  await app.register(fastifySwagger, {
    openapi: {
      info: {
        title: "Gestão de projetos API",
        description: "API para gestão de projetos",
        version: "1.0.0",
      },
      servers: [
        {
          url: "http://localhost:3000",
          description: "Servidor local",
        },
      ],
      tags: [
        { name: "Projetos", description: "Cadastro e consulta de projetos" },
        {
          name: "Participantes",
          description: "Participantes e funções do projeto",
        },
        { name: "EAP", description: "Estrutura analítica do projeto" },
        { name: "Me", description: "Recursos do usuário autenticado" },
      ],
      components: {
        securitySchemes: {
          cookieAuth: {
            type: "apiKey",
            in: "cookie",
            name: "better-auth.session_token",
          },
        },
      },
    },
    transform: jsonSchemaTransform,
  });

  await app.register(fastifyCors, {
    origin: ["http://localhost:3000", "http://localhost:3001"],
    credentials: true,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    allowedHeaders: ["Content-Type", "Authorization", "Cookie"],
  });

  app.route({
    method: ["GET", "POST"],
    url: "/api/auth/*",
    schema: {
      hide: true,
    },
    async handler(request, reply) {
      try {
        const url = new URL(request.url, `http://${request.headers.host}`);
        const headers = fromNodeHeaders(request.headers);
        const req = new Request(url.toString(), {
          method: request.method,
          headers,
          ...(request.body ? { body: JSON.stringify(request.body) } : {}),
        });
        const response = await auth.handler(req);
        reply.status(response.status);
        response.headers.forEach((value, key) => reply.header(key, value));
        return reply.send(response.body ? await response.text() : null);
      } catch (error) {
        app.log.error(error);
        return reply.status(500).send({
          error: "Internal authentication error",
          code: "AUTH_FAILURE",
        });
      }
    },
  });

  await app.register(fastifyApiReference, {
    routePrefix: "/docs",
    configuration: {
      sources: [
        {
          title: "Gestão de projetos API",
          slug: "gestao-de-projetos-api",
          url: "/swagger.json",
        },
        {
          title: "Auth API",
          slug: "auth-api",
          url: "/api/auth/open-api/generate-schema",
        },
      ],
    },
  });

  app.route({
    method: "GET",
    url: "/swagger.json",
    schema: {
      hide: true,
    },
    handler: () => {
      return app.swagger();
    },
  });

  app.route({
    method: "GET",
    url: "/",
    schema: {
      operationId: "getHelloWorld",
      description: "Hello World",
      tags: ["Hello World"],
      response: {
        200: z.object({
          message: z.string(),
        }),
      },
    },
    handler: () => {
      return { message: "Hello World" };
    },
  });

  app.get(
    "/admin",
    {
      schema: {
        hide: true,
      },
    },
    async (request, reply) => {
      const session = await auth.api.getSession({
        headers: fromNodeHeaders(request.headers),
      });

      if (!session) {
        return reply.status(401).send({
          message: "Você precisa estar autenticado.",
        });
      }

      if (session.user.isActive === false) {
        return reply.status(401).send({
          message: "Usuário inativo. Procure o administrador.",
        });
      }

      if (session.user.role !== "ADMIN") {
        return reply.status(403).send({
          message: "Você não tem permissão para acessar esta área.",
        });
      }

      return reply.send({
        message: "Bem-vindo à área administrativa!",
        usuario: session.user.name,
        perfil: session.user.role,
      });
    },
  );

  const projectsController = makeProjectsModule(db);
  await app.register(makeProjectsRoutes(projectsController));
  await app.register(makeOperationalRoutes(makeOperationalModule(db)));

  const eapController = makeEapModule(db);
  await app.register(makeEapRoutes(eapController));
  await app.register(makeDeliveryComplianceRoutes(makeDeliveryComplianceModule(db)));

  const institutionalController = makeInstitutionalModule(db);
  await app.register(makeInstitutionalRoutes(institutionalController));
  await app.register(makeOverviewLayoutRoutes(makeOverviewLayoutModule(db)));
  await app.register(makeSearchRoutes(makeSearchModule(db)));
  await app.register(makeMemberFunctionsRoutes(makeMemberFunctionsModule(db)));
  await app.register(makeBusinessCalendarRoutes(makeBusinessCalendarModule(db)));
  await app.register(makeNotificationsRoutes(makeNotificationsModule(db)));
  await app.register(makeUserAdminRoutes(makeUserAdminModule(db)));
  await app.register(makePlatformAdminRoutes(makePlatformAdminModule(db)));
  // Desligado por padrão (NOTIFICATIONS_SCHEDULER_IN_API=on para ligar); nunca depende de um terminal aberto.
  await app.register(makeNotificationSchedulerPlugin(db));

  return app;
}
