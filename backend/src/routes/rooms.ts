import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { ApiError } from '../lib/errors.js';
import { createRoom, getMyRooms, updateRoom } from '../services/room-service.js';
import type { ApiDependencies } from '../services/contracts.js';
import { createRoomBodySchema, emptyParamsSchema, emptyQuerySchema, roomParamsSchema, updateRoomBodySchema } from '../schemas/api.js';

export const roomRoutes: FastifyPluginAsync<ApiDependencies> = async (app, dependencies) => {
  const api = app.withTypeProvider<ZodTypeProvider>();

  api.get('/rooms/my', {
    schema: { params: emptyParamsSchema, querystring: emptyQuerySchema },
    preHandler: app.requireAuth,
  }, async (request) => {
    if (request.identity!.role !== 'staff') throw new ApiError(403, 'Forbidden', 'This route is for cleaning staff.');
    return { rooms: await getMyRooms(dependencies.repository, request.identity!.id, dependencies.clock?.() ?? new Date(), dependencies.config.BUSINESS_TIME_ZONE) };
  });

  api.get('/rooms', {
    schema: { params: emptyParamsSchema, querystring: emptyQuerySchema },
    preHandler: [app.requireAuth, app.requireAdmin],
  }, async () => ({ rooms: await dependencies.repository.listRooms() }));

  api.post('/rooms', {
    schema: { body: createRoomBodySchema, params: emptyParamsSchema, querystring: emptyQuerySchema },
    preHandler: [app.requireAuth, app.requireAdmin],
  }, async (request, reply) => reply.code(201).send(await createRoom(dependencies.repository, request.body)));

  api.patch('/rooms/:id', {
    schema: { body: updateRoomBodySchema, params: roomParamsSchema, querystring: emptyQuerySchema },
    preHandler: [app.requireAuth, app.requireAdmin],
  }, async (request) => updateRoom(dependencies.repository, request.params.id, request.body));
};
