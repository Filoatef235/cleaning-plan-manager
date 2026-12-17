import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { getAuditVerification, getOverdueReport, scansToCsv, scansToPdf } from '../services/report-service.js';
import type { ApiDependencies } from '../services/contracts.js';
import { getBusinessDate } from '../lib/room-status.js';
import { emptyParamsSchema, emptyQuerySchema, overdueQuerySchema, proofQuerySchema } from '../schemas/api.js';

export const reportRoutes: FastifyPluginAsync<ApiDependencies> = async (app, dependencies) => {
  const api = app.withTypeProvider<ZodTypeProvider>();

  api.get('/reports/overdue', {
    schema: { params: emptyParamsSchema, querystring: overdueQuerySchema },
    preHandler: [app.requireAuth, app.requireAdmin],
  }, async (request) => {
    const now = dependencies.clock?.() ?? new Date();
    const date = request.query.date ?? getBusinessDate(now, dependencies.config.BUSINESS_TIME_ZONE);
    return getOverdueReport(dependencies.repository, date, now, dependencies.config.BUSINESS_TIME_ZONE);
  });

  api.get('/reports/proof', {
    schema: { params: emptyParamsSchema, querystring: proofQuerySchema },
    preHandler: [app.requireAuth, app.requireAdmin],
  }, async (request, reply) => {
    const scans = await dependencies.repository.listProofScans(request.query);
    if (request.query.format === 'csv') {
      return reply
        .header('content-type', 'text/csv; charset=utf-8')
        .header('content-disposition', 'attachment; filename="cleaning-proof.csv"')
        .send(scansToCsv(scans));
    }
    const pdf = await scansToPdf(scans);
    return reply
      .header('content-type', 'application/pdf')
      .header('content-disposition', 'attachment; filename="cleaning-proof.pdf"')
      .send(pdf);
  });

  api.get('/audit/verify', {
    schema: { params: emptyParamsSchema, querystring: emptyQuerySchema },
    preHandler: [app.requireAuth, app.requireAdmin],
  }, async () => getAuditVerification(dependencies.repository));
};
