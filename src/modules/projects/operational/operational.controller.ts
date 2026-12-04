import type { FastifyReply, FastifyRequest } from "fastify";

import { getAuthUser } from "../../../lib/session";
import type {
  DecidePauseBody,
  EscalatePauseBody,
  ExtendPauseBody,
  RegisterParalysisBody,
  RequestPauseBody,
  ResolveParalysisBody,
  RestoreOrphanOperationalBody,
  ResumePauseBody,
} from "./operational.schema";
import type {
  makeDecidePauseUseCase,
  makeEscalatePauseUseCase,
  makeExtendPauseUseCase,
  makeListOperationalEpisodesUseCase,
  makeRegisterParalysisUseCase,
  makeRequestPauseUseCase,
  makeResolveParalysisUseCase,
  makeRestoreOrphanOperationalStateUseCase,
  makeResumePauseUseCase,
} from "./operational.use-cases";

type OperationalUseCases = {
  list: ReturnType<typeof makeListOperationalEpisodesUseCase>;
  requestPause: ReturnType<typeof makeRequestPauseUseCase>;
  decidePause: ReturnType<typeof makeDecidePauseUseCase>;
  extendPause: ReturnType<typeof makeExtendPauseUseCase>;
  escalatePause: ReturnType<typeof makeEscalatePauseUseCase>;
  resumePause: ReturnType<typeof makeResumePauseUseCase>;
  registerParalysis: ReturnType<typeof makeRegisterParalysisUseCase>;
  resolveParalysis: ReturnType<typeof makeResolveParalysisUseCase>;
  restoreOrphan: ReturnType<typeof makeRestoreOrphanOperationalStateUseCase>;
};

export function makeOperationalController(useCases: OperationalUseCases) {
  return {
    async list(request: FastifyRequest<{ Params: { id: string } }>) {
      return useCases.list(getAuthUser(request), request.params.id);
    },

    async requestPause(
      request: FastifyRequest<{ Params: { id: string }; Body: RequestPauseBody }>,
      reply: FastifyReply,
    ) {
      const episode = await useCases.requestPause(getAuthUser(request), request.params.id, request.body);
      return reply.status(201).send(episode);
    },

    async decidePause(
      request: FastifyRequest<{ Params: { id: string; episodeId: string }; Body: DecidePauseBody }>,
    ) {
      return useCases.decidePause(
        getAuthUser(request),
        request.params.id,
        request.params.episodeId,
        request.body,
      );
    },

    async extendPause(
      request: FastifyRequest<{ Params: { id: string; episodeId: string }; Body: ExtendPauseBody }>,
    ) {
      return useCases.extendPause(
        getAuthUser(request),
        request.params.id,
        request.params.episodeId,
        request.body,
      );
    },

    async escalatePause(
      request: FastifyRequest<{ Params: { id: string; episodeId: string }; Body: EscalatePauseBody }>,
    ) {
      return useCases.escalatePause(
        getAuthUser(request),
        request.params.id,
        request.params.episodeId,
        request.body,
      );
    },

    async resumePause(
      request: FastifyRequest<{ Params: { id: string; episodeId: string }; Body: ResumePauseBody }>,
    ) {
      return useCases.resumePause(
        getAuthUser(request),
        request.params.id,
        request.params.episodeId,
        request.body,
      );
    },

    async registerParalysis(
      request: FastifyRequest<{ Params: { id: string }; Body: RegisterParalysisBody }>,
      reply: FastifyReply,
    ) {
      const episode = await useCases.registerParalysis(
        getAuthUser(request),
        request.params.id,
        request.body,
      );
      return reply.status(201).send(episode);
    },

    async resolveParalysis(
      request: FastifyRequest<{ Params: { id: string; episodeId: string }; Body: ResolveParalysisBody }>,
    ) {
      return useCases.resolveParalysis(
        getAuthUser(request),
        request.params.id,
        request.params.episodeId,
        request.body,
      );
    },

    async restoreOrphan(
      request: FastifyRequest<{ Params: { id: string }; Body: RestoreOrphanOperationalBody }>,
    ) {
      return useCases.restoreOrphan(getAuthUser(request), request.params.id, request.body);
    },
  };
}

export type OperationalController = ReturnType<typeof makeOperationalController>;
