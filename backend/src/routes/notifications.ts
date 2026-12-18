import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { ApiDependencies } from '../services/contracts.js';
import { emptyParamsSchema, emptyQuerySchema, pushDeviceBodySchema, pushDeviceParamsSchema } from '../schemas/api.js';

export const notificationRoutes: FastifyPluginAsync<ApiDependencies> = async (app, dependencies) => {
  const api = app.withTypeProvider<ZodTypeProvider>();
  api.post('/notifications/devices', {
    schema: { body: pushDeviceBodySchema, params: emptyParamsSchema, querystring: emptyQuerySchema },
    preHandler: app.requireAuth,
  }, async (request, reply) => {
    if (!dependencies.pushNotifications) return reply.code(503).send({ message: 'Push notifications are unavailable.' });
    await dependencies.pushNotifications.registerDevice(request.identity!.id, request.body);
    return reply.code(204).send();
  });
  api.delete('/notifications/devices/:deviceId', {
    schema: { params: pushDeviceParamsSchema, querystring: emptyQuerySchema }, preHandler: app.requireAuth,
  }, async (request, reply) => {
    await dependencies.pushNotifications?.removeDevice(request.identity!.id, request.params.deviceId);
    return reply.code(204).send();
  });
  api.post('/notifications/overdue/run', {
    schema: { params: emptyParamsSchema, querystring: emptyQuerySchema },
    preHandler: [app.requireAuth, app.requireAdmin],
  }, async (_request, reply) => {
    if (!dependencies.pushNotifications) return reply.code(503).send({ message: 'Push notifications are unavailable.' });
    return dependencies.pushNotifications.sendOverdue();
  });
};
