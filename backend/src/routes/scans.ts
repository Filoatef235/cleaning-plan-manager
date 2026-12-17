import { randomUUID } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { ApiError } from '../lib/errors.js';
import { recordScan, syncScans } from '../services/scan-service.js';
import type { ApiDependencies } from '../services/contracts.js';
import { emptyParamsSchema, emptyQuerySchema, myScansQuerySchema, scanParamsSchema, scanBodySchema, scansQuerySchema, syncBodySchema } from '../schemas/api.js';

const photoTypes: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

function matchesImageType(data: Buffer, contentType: string): boolean {
  if (contentType === 'image/jpeg') return data.length >= 3 && data[0] === 0xff && data[1] === 0xd8 && data[2] === 0xff;
  if (contentType === 'image/png') return data.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
  if (contentType === 'image/webp') return data.length >= 12 && data.toString('ascii', 0, 4) === 'RIFF' && data.toString('ascii', 8, 12) === 'WEBP';
  return false;
}

async function signedPhotos<T extends { photo_url: string | null }>(items: T[], dependencies: ApiDependencies) {
  return Promise.all(items.map(async (item) => ({
    ...item,
    photo_signed_url: item.photo_url ? await dependencies.photoStorage.createSignedUrl(item.photo_url) : null,
  })));
}

export const scanRoutes: FastifyPluginAsync<ApiDependencies> = async (app, dependencies) => {
  const api = app.withTypeProvider<ZodTypeProvider>();

  api.post('/scans', {
    schema: { body: scanBodySchema, params: emptyParamsSchema, querystring: emptyQuerySchema },
    preHandler: app.requireAuth,
  }, async (request, reply) => {
    const result = await recordScan(dependencies.repository, request.body, request.identity!.id, dependencies.clock?.() ?? new Date());
    return reply.code(result.created ? 201 : 200).send({ scan: result.scan, audit_hash: result.audit_hash, duplicate: !result.created });
  });

  api.post('/scans/sync', {
    schema: { body: syncBodySchema, params: emptyParamsSchema, querystring: emptyQuerySchema },
    preHandler: app.requireAuth,
  }, async (request) => syncScans(dependencies.repository, request.body.scans, request.identity!.id, dependencies.clock?.() ?? new Date()));

  api.post('/scans/:id/photo', {
    schema: { params: scanParamsSchema, querystring: emptyQuerySchema },
    preHandler: app.requireAuth,
  }, async (request) => {
    const scan = await dependencies.repository.getScan(request.params.id);
    if (!scan) throw new ApiError(404, 'Not Found', 'Scan was not found.');
    if (scan.user_id !== request.identity!.id && request.identity!.role !== 'admin') {
      throw new ApiError(403, 'Forbidden', 'You cannot attach a photo to this scan.');
    }
    const file = await request.file({ limits: { files: 1, fileSize: 5 * 1024 * 1024 } });
    if (!file) throw new ApiError(400, 'Bad Request', 'A photo file is required.');
    const extension = photoTypes[file.mimetype];
    if (!extension) throw new ApiError(415, 'Unsupported Media Type', 'Photo must be JPEG, PNG, or WebP.');
    const data = await file.toBuffer();
    if (data.length > 5 * 1024 * 1024) throw new ApiError(413, 'Payload Too Large', 'Photo must be 5 MiB or smaller.');
    if (!matchesImageType(data, file.mimetype)) throw new ApiError(415, 'Unsupported Media Type', 'The uploaded file does not match its image type.');
    const path = `${scan.id}/${randomUUID()}.${extension}`;
    await dependencies.photoStorage.upload(path, data, file.mimetype);
    const updated = await dependencies.repository.updateScanPhoto(scan.id, path);
    if (!updated) throw new ApiError(404, 'Not Found', 'Scan was not found.');
    return { scan: updated, photo_signed_url: await dependencies.photoStorage.createSignedUrl(path) };
  });

  api.get('/scans/my', {
    schema: { params: emptyParamsSchema, querystring: myScansQuerySchema },
    preHandler: app.requireAuth,
  }, async (request) => {
    if (request.identity!.role !== 'staff') throw new ApiError(403, 'Forbidden', 'This route is for cleaning staff.');
    const page = await dependencies.repository.listMyScans(request.identity!.id, request.query.page, request.query.limit);
    return { ...page, items: await signedPhotos(page.items, dependencies) };
  });

  api.get('/scans', {
    schema: { params: emptyParamsSchema, querystring: scansQuerySchema },
    preHandler: [app.requireAuth, app.requireAdmin],
  }, async (request) => {
    const page = await dependencies.repository.listScans(request.query);
    return { ...page, items: await signedPhotos(page.items, dependencies) };
  });
};
