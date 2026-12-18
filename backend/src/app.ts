import cors from '@fastify/cors';
import multipart from '@fastify/multipart';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance } from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import { ZodError } from 'zod';
import { ApiError, errorName } from './lib/errors.js';
import { translateDatabaseError } from './lib/database-errors.js';
import { authPlugin } from './plugins/auth.js';
import { authRoutes } from './routes/auth.js';
import { reportRoutes } from './routes/reports.js';
import { roomRoutes } from './routes/rooms.js';
import { scanRoutes } from './routes/scans.js';
import { scheduleRoutes } from './routes/schedules.js';
import { notificationRoutes } from './routes/notifications.js';
import type { ApiDependencies } from './services/contracts.js';
import { emptyParamsSchema, emptyQuerySchema } from './schemas/api.js';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';

function requestLogger() {
  return {
    level: process.env['NODE_ENV'] === 'test' ? 'silent' as const : 'info' as const,
    redact: {
      paths: [
        'req.headers.authorization',
        'req.headers.cookie',
        'req.body.password',
        'req.body.access_token',
        'req.body.refresh_token',
        'req.body.qr_token',
      ],
      censor: '[REDACTED]',
    },
  };
}

export function createApp(dependencies: ApiDependencies): FastifyInstance {
  const app = Fastify({ logger: requestLogger() });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  app.setErrorHandler((error, request, reply) => {
    const databaseError = translateDatabaseError(error);
    const handled = error instanceof ApiError ? error : databaseError;
    if (handled) {
      return reply.code(handled.statusCode).send({
        statusCode: handled.statusCode,
        error: handled.error,
        message: handled.message,
      });
    }
    const hasValidation = error instanceof Error && 'validation' in error;
    if (error instanceof ZodError || hasValidation) {
      const message = error instanceof ZodError
        ? error.issues[0]?.message ?? 'Request validation failed.'
        : error instanceof Error ? error.message : 'Request validation failed.';
      return reply.code(400).send({ statusCode: 400, error: 'Bad Request', message });
    }
    const errorStatus = error instanceof Error && 'statusCode' in error ? error.statusCode : undefined;
    const statusCode = typeof errorStatus === 'number' && errorStatus < 500
      ? errorStatus
      : 500;
    const message = statusCode < 500 && error instanceof Error ? error.message : 'An unexpected error occurred.';
    if (statusCode >= 500) {
      const errorCode = error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : undefined;
      request.log.error({ errorName: error instanceof Error ? error.name : 'Error', errorCode }, 'Request failed');
    }
    return reply.code(statusCode).send({
      statusCode,
      error: errorName(statusCode),
      message,
    });
  });

  app.setNotFoundHandler((_request, reply) => reply.code(404).send({
    statusCode: 404,
    error: 'Not Found',
    message: 'Route was not found.',
  }));

  app.register(cors, {
    origin: dependencies.config.CORS_ORIGINS,
    credentials: true,
    methods: ['GET', 'HEAD', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
  });
  app.register(rateLimit, { global: false });
  app.register(multipart, { limits: { files: 1, fileSize: 5 * 1024 * 1024, fields: 0 } });
  app.register(authPlugin(dependencies.auth));
  app.register(authRoutes, dependencies);
  app.register(roomRoutes, dependencies);
  app.register(scheduleRoutes, dependencies);
  app.register(scanRoutes, dependencies);
  app.register(reportRoutes, dependencies);
  app.register(notificationRoutes, dependencies);

  const api = app.withTypeProvider<ZodTypeProvider>();
  api.get('/health', {
    schema: { params: emptyParamsSchema, querystring: emptyQuerySchema },
  }, async () => {
    await dependencies.repository.healthCheck();
    return { status: 'ok' };
  });

  return app;
}
