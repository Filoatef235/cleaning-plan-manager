import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { getCurrentProfile, requestPasswordReset } from '../services/auth-service.js';
import type { ApiDependencies } from '../services/contracts.js';
import { emptyParamsSchema, emptyQuerySchema, forgotPasswordBodySchema, loginBodySchema, refreshBodySchema, registerBodySchema } from '../schemas/api.js';

export const authRoutes: FastifyPluginAsync<ApiDependencies> = async (app, dependencies) => {
  const api = app.withTypeProvider<ZodTypeProvider>();
  const rateLimit = {
    max: dependencies.config.AUTH_RATE_LIMIT_MAX,
    timeWindow: dependencies.config.AUTH_RATE_LIMIT_WINDOW_MS,
  };

  api.post('/auth/register', {
    schema: { body: registerBodySchema, params: emptyParamsSchema, querystring: emptyQuerySchema },
    config: { rateLimit },
  }, async (request, reply) => reply.code(201).send(await dependencies.auth.register(request.body)));

  api.post('/auth/login', {
    schema: { body: loginBodySchema, params: emptyParamsSchema, querystring: emptyQuerySchema },
    config: { rateLimit },
  }, async (request) => dependencies.auth.login(request.body));

  api.post('/auth/refresh', {
    schema: { body: refreshBodySchema, params: emptyParamsSchema, querystring: emptyQuerySchema },
    config: { rateLimit },
  }, async (request) => dependencies.auth.refresh(request.body.refresh_token));

  api.post('/auth/forgot-password', {
    schema: { body: forgotPasswordBodySchema, params: emptyParamsSchema, querystring: emptyQuerySchema },
    config: { rateLimit },
  }, async (request, reply) => {
    await requestPasswordReset(dependencies.auth, request.body.email);
    return reply.code(202).send({ message: 'If an account exists for this email, password reset instructions will be sent.' });
  });

  api.get('/auth/me', {
    schema: { params: emptyParamsSchema, querystring: emptyQuerySchema },
    preHandler: app.requireAuth,
  }, async (request) => getCurrentProfile(dependencies.repository, request.identity!));
};
