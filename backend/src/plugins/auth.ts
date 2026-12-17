import type { FastifyInstance, FastifyPluginAsync, FastifyReply, FastifyRequest, preHandlerHookHandler } from 'fastify';
import fastifyPlugin from 'fastify-plugin';
import type { AuthGateway, Identity } from '../services/contracts.js';

declare module 'fastify' {
  interface FastifyRequest {
    identity: Identity | null;
  }

  interface FastifyInstance {
    requireAuth: preHandlerHookHandler;
    requireAdmin: preHandlerHookHandler;
  }
}

export function authPlugin(auth: AuthGateway): FastifyPluginAsync {
  return fastifyPlugin(async (app: FastifyInstance) => {
    app.decorateRequest('identity', null);
    app.decorate('requireAuth', async (request: FastifyRequest, reply: FastifyReply) => {
      const authorization = request.headers.authorization;
      if (!authorization?.startsWith('Bearer ')) {
        await reply.code(401).send({ statusCode: 401, error: 'Unauthorized', message: 'A valid bearer token is required.' });
        return;
      }
      request.identity = await auth.verifyAccessToken(authorization.slice(7));
    });
    app.decorate('requireAdmin', async (request: FastifyRequest, reply: FastifyReply) => {
      if (!request.identity) {
        await reply.code(401).send({ statusCode: 401, error: 'Unauthorized', message: 'Authentication is required.' });
        return;
      }
      if (request.identity.role !== 'admin') {
        await reply.code(403).send({ statusCode: 403, error: 'Forbidden', message: 'Administrator access is required.' });
      }
    });
  });
}
