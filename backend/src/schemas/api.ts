import { z } from 'zod';

const uuid = z.uuid();
const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/, 'Time must use HH:MM or HH:MM:SS.');
const daySet = z.array(z.number().int().min(0).max(6)).min(1).max(7).refine((days) => new Set(days).size === days.length, 'Days must be unique.');

export const emptyQuerySchema = z.object({}).strict();
export const emptyParamsSchema = z.object({}).strict();

export const registerBodySchema = z.object({
  name: z.string().trim().min(1).max(100),
  email: z.email().max(254),
  password: z.string().min(8).max(128),
}).strict();

export const loginBodySchema = z.object({
  email: z.email().max(254),
  password: z.string().min(1).max(128),
}).strict();

export const refreshBodySchema = z.object({ refresh_token: z.string().min(1).max(4096) }).strict();

export const forgotPasswordBodySchema = z.object({ email: z.email().max(254) }).strict();

export const pushDeviceBodySchema = z.object({
  device_id: uuid,
  expo_push_token: z.string().regex(/^(Exponent|Expo)PushToken\[[^\]]+\]$/, 'A valid Expo push token is required.'),
  platform: z.enum(['android', 'ios']),
}).strict();
export const pushDeviceParamsSchema = z.object({ deviceId: uuid }).strict();

export const createRoomBodySchema = z.object({
  name: z.string().trim().min(1).max(120),
  floor: z.number().int().min(-5).max(300),
}).strict();

export const roomParamsSchema = z.object({ id: uuid }).strict();

export const updateRoomBodySchema = z.object({
  name: z.string().trim().min(1).max(120).optional(),
  floor: z.number().int().min(-5).max(300).optional(),
  is_active: z.boolean().optional(),
  regenerate_qr: z.boolean().optional(),
}).strict().refine((body) => Object.keys(body).length > 0, 'At least one field is required.');

const scheduleShape = {
  assigned_to: uuid,
  frequency: z.enum(['daily', 'weekly', 'custom']),
  days_of_week: daySet.nullable(),
  window_start: time,
  window_end: time,
};

function validScheduleDays(input: { frequency: 'daily' | 'weekly' | 'custom'; days_of_week: number[] | null }): boolean {
  if (input.frequency === 'daily') return input.days_of_week === null;
  if (input.frequency === 'weekly') return input.days_of_week?.length === 1;
  return input.days_of_week !== null;
}

export const createScheduleBodySchema = z.object(scheduleShape).strict().refine(
  (body) => validScheduleDays(body) && body.window_start < body.window_end,
  'Schedule days or time window are invalid.',
);

export const roomScheduleParamsSchema = z.object({ roomId: uuid }).strict();
export const scheduleParamsSchema = z.object({ id: uuid }).strict();

export const updateScheduleBodySchema = z.object({
  room_id: uuid.optional(),
  assigned_to: uuid.optional(),
  frequency: z.enum(['daily', 'weekly', 'custom']).optional(),
  days_of_week: daySet.nullable().optional(),
  window_start: time.optional(),
  window_end: time.optional(),
  is_active: z.boolean().optional(),
}).strict().refine((body) => Object.keys(body).length > 0, 'At least one field is required.');

export const scanBodySchema = z.object({
  scan_id: uuid,
  qr_token: z.string().min(20).max(256),
  scanned_at: z.iso.datetime({ offset: true }),
  checklist: z.array(z.unknown()).max(100).optional(),
}).strict();

export const syncBodySchema = z.object({ scans: z.array(scanBodySchema).min(1).max(100) }).strict();
export const scanParamsSchema = z.object({ id: uuid }).strict();

const paginationShape = {
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(25),
};

export const myScansQuerySchema = z.object(paginationShape).strict();

export const scansQuerySchema = z.object({
  ...paginationShape,
  room_id: uuid.optional(),
  staff_id: uuid.optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
}).strict().refine((query) => !query.from || !query.to || query.from <= query.to, 'The from value must be before to.');

export const overdueQuerySchema = z.object({
  date: z.iso.date().optional(),
}).strict();

export const proofQuerySchema = z.object({
  format: z.enum(['csv', 'pdf']),
  room_id: uuid.optional(),
  staff_id: uuid.optional(),
  from: z.iso.datetime({ offset: true }).optional(),
  to: z.iso.datetime({ offset: true }).optional(),
}).strict().refine((query) => !query.from || !query.to || query.from <= query.to, 'The from value must be before to.');

export type RegisterBody = z.infer<typeof registerBodySchema>;
export type LoginBody = z.infer<typeof loginBodySchema>;
export type CreateRoomBody = z.infer<typeof createRoomBodySchema>;
export type UpdateRoomBody = z.infer<typeof updateRoomBodySchema>;
export type CreateScheduleBody = z.infer<typeof createScheduleBodySchema>;
export type UpdateScheduleBody = z.infer<typeof updateScheduleBodySchema>;
export type ScanBody = z.infer<typeof scanBodySchema>;
export type SyncBody = z.infer<typeof syncBodySchema>;
export type MyScansQuery = z.infer<typeof myScansQuerySchema>;
export type ScansQuery = z.infer<typeof scansQuerySchema>;
export type OverdueQuery = z.infer<typeof overdueQuerySchema>;
export type ProofQuery = z.infer<typeof proofQuerySchema>;
