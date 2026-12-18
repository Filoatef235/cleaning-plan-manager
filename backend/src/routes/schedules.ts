import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { createSchedule, updateSchedule } from '../services/room-service.js';
import type { ApiDependencies } from '../services/contracts.js';
import { createScheduleBodySchema, emptyParamsSchema, emptyQuerySchema, roomScheduleParamsSchema, scheduleParamsSchema, updateScheduleBodySchema } from '../schemas/api.js';

export const scheduleRoutes: FastifyPluginAsync<ApiDependencies> = async (app, dependencies) => {
  const api = app.withTypeProvider<ZodTypeProvider>();

  api.get('/staff', {
    schema: { params: emptyParamsSchema, querystring: emptyQuerySchema },
    preHandler: [app.requireAuth, app.requireAdmin],
  }, async () => ({ staff: await dependencies.repository.listStaff() }));

  api.get('/schedules', {
    schema: { params: emptyParamsSchema, querystring: emptyQuerySchema },
    preHandler: [app.requireAuth, app.requireAdmin],
  }, async () => ({ schedules: await dependencies.repository.listSchedules() }));

  api.post('/rooms/:roomId/schedules', {
    schema: { body: createScheduleBodySchema, params: roomScheduleParamsSchema, querystring: emptyQuerySchema },
    preHandler: [app.requireAuth, app.requireAdmin],
  }, async (request, reply) => reply.code(201).send(
    await createSchedule(dependencies.repository, request.params.roomId, request.body),
  ));

  api.patch('/schedules/:id', {
    schema: { body: updateScheduleBodySchema, params: scheduleParamsSchema, querystring: emptyQuerySchema },
    preHandler: [app.requireAuth, app.requireAdmin],
  }, async (request) => updateSchedule(dependencies.repository, request.params.id, request.body));
};
