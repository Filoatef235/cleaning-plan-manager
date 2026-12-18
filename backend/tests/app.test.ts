import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { createApp } from '../src/app.js';
import { parseEnvironment } from '../src/config/env.js';
import { ApiError } from '../src/lib/errors.js';
import type {
  ApiRepository,
  AuthGateway,
  AuthSession,
  Identity,
  Page,
  PhotoStorage,
  Profile,
  Room,
  Scan,
  ScanInput,
  ScanWithDetails,
  Schedule,
} from '../src/services/contracts.js';
import type { AuditEntry } from '../src/lib/audit-hash.js';
import type { ScheduleForStatus } from '../src/lib/room-status.js';

const staffId = 'a0000000-0000-4000-8000-000000000001';
const adminId = 'a0000000-0000-4000-8000-000000000002';
const roomId = 'a0000000-0000-4000-8000-000000000003';
const scheduleId = 'a0000000-0000-4000-8000-000000000004';
const scanId = 'a0000000-0000-4000-8000-000000000005';
const qrToken = 'valid-qr-token-for-testing-000001';
const fixedNow = new Date('2026-12-17T12:00:00.000Z');

const staffProfile: Profile = { id: staffId, name: 'Test Staff', role: 'staff', created_at: '2026-12-17T00:00:00.000Z' };
const adminProfile: Profile = { id: adminId, name: 'Test Admin', role: 'admin', created_at: '2026-12-17T00:00:00.000Z' };

class MemoryRepository implements ApiRepository {
  rooms: Room[] = [];
  schedules: Schedule[] = [];
  scans = new Map<string, Scan>();

  reset(): void {
    this.rooms = [{ id: roomId, name: 'Room One', floor: 1, qr_token: qrToken, is_active: true, created_at: '2026-12-17T00:00:00.000Z' }];
    this.schedules = [{ id: scheduleId, room_id: roomId, assigned_to: staffId, frequency: 'daily', days_of_week: null, window_start: '08:00:00', window_end: '10:00:00', is_active: true }];
    this.scans = new Map();
  }

  async healthCheck(): Promise<void> {}

  async getProfile(userId: string): Promise<Profile | null> {
    return userId === staffId ? staffProfile : userId === adminId ? adminProfile : null;
  }

  async listRooms(): Promise<Room[]> {
    return this.rooms;
  }

  async getRoom(id: string): Promise<Room | null> {
    return this.rooms.find((room) => room.id === id) ?? null;
  }

  async getRoomByQrToken(token: string): Promise<Room | null> {
    return this.rooms.find((room) => room.qr_token === token) ?? null;
  }

  async createRoom(input: { name: string; floor: number; qrToken: string }): Promise<Room> {
    const room = { id: randomUUID(), name: input.name, floor: input.floor, qr_token: input.qrToken, is_active: true, created_at: fixedNow.toISOString() };
    this.rooms.push(room);
    return room;
  }

  async updateRoom(id: string, input: { name?: string | undefined; floor?: number | undefined; is_active?: boolean | undefined; qrToken?: string | undefined }): Promise<Room | null> {
    const room = this.rooms.find((item) => item.id === id);
    if (!room) return null;
    if (input.name !== undefined) room.name = input.name;
    if (input.floor !== undefined) room.floor = input.floor;
    if (input.is_active !== undefined) room.is_active = input.is_active;
    if (input.qrToken !== undefined) room.qr_token = input.qrToken;
    return room;
  }

  async listStaff(): Promise<Profile[]> {
    return [staffProfile];
  }

  async listSchedules(): Promise<Schedule[]> {
    return this.schedules;
  }

  async listMyRoomSchedules(userId: string): Promise<ScheduleForStatus[]> {
    return this.schedules.filter((schedule) => schedule.assigned_to === userId && schedule.is_active).map((schedule) => {
      const room = this.rooms.find((item) => item.id === schedule.room_id)!;
      const scan = [...this.scans.values()].find((item) => item.room_id === room.id && item.user_id === userId && item.scanned_at.slice(0, 10) === fixedNow.toISOString().slice(0, 10));
      return {
        room_id: room.id,
        room_name: room.name,
        floor: room.floor,
        schedule_id: schedule.id,
        frequency: schedule.frequency,
        days_of_week: schedule.days_of_week,
        window_start: schedule.window_start,
        window_end: schedule.window_end,
        is_active: schedule.is_active,
        assigned_to: schedule.assigned_to,
        scan_id: scan?.id ?? null,
        scanned_at: scan?.scanned_at ?? null,
      };
    });
  }

  async hasExactActiveSchedule(input: Omit<Schedule, 'id' | 'is_active'>, excludingId?: string): Promise<boolean> {
    const recurrenceDays = (frequency: Schedule['frequency'], days: number[] | null) => frequency === 'daily'
      ? [0, 1, 2, 3, 4, 5, 6]
      : [...(days ?? [])].sort((a, b) => a - b);
    return this.schedules.some((schedule) => schedule.is_active && schedule.id !== excludingId
      && schedule.room_id === input.room_id
      && schedule.assigned_to === input.assigned_to
      && JSON.stringify(recurrenceDays(schedule.frequency, schedule.days_of_week))
        === JSON.stringify(recurrenceDays(input.frequency, input.days_of_week))
      && schedule.window_start === input.window_start
      && schedule.window_end === input.window_end);
  }

  async createSchedule(input: Omit<Schedule, 'id' | 'is_active'>): Promise<Schedule> {
    const schedule: Schedule = { ...input, id: randomUUID(), is_active: true };
    this.schedules.push(schedule);
    return schedule;
  }

  async getSchedule(id: string): Promise<Schedule | null> {
    return this.schedules.find((schedule) => schedule.id === id) ?? null;
  }

  async updateSchedule(id: string, input: Partial<Omit<Schedule, 'id'>>): Promise<Schedule | null> {
    const schedule = this.schedules.find((item) => item.id === id);
    if (!schedule) return null;
    Object.assign(schedule, input);
    return schedule;
  }

  async recordScan(input: ScanInput, userId: string): Promise<{ scan: Scan; audit_hash: string | null; created: boolean }> {
    const room = this.rooms.find((item) => item.qr_token === input.qr_token && item.is_active);
    if (!room) throw { code: 'P0001', message: 'unknown_or_inactive_qr_token' };
    if (!this.schedules.some((item) => item.room_id === room.id && item.assigned_to === userId && item.is_active)) {
      throw { code: '42501', message: 'staff_not_assigned_to_room' };
    }
    const existing = this.scans.get(input.scan_id);
    if (existing) {
      if (existing.user_id !== userId) throw { code: 'P0001', message: 'scan_id_conflict' };
      return { scan: existing, audit_hash: 'a'.repeat(64), created: false };
    }
    const scan: Scan = {
      id: input.scan_id,
      room_id: room.id,
      user_id: userId,
      scanned_at: input.scanned_at,
      synced_at: fixedNow.toISOString(),
      checklist: input.checklist ?? null,
      photo_url: null,
    };
    this.scans.set(scan.id, scan);
    return { scan, audit_hash: 'a'.repeat(64), created: true };
  }

  async getScan(id: string): Promise<Scan | null> {
    return this.scans.get(id) ?? null;
  }

  async updateScanPhoto(id: string, path: string): Promise<Scan | null> {
    const scan = this.scans.get(id);
    if (!scan) return null;
    scan.photo_url = path;
    return scan;
  }

  async listMyScans(userId: string, page: number, limit: number): Promise<Page<ScanWithDetails>> {
    const items = [...this.scans.values()].filter((scan) => scan.user_id === userId).map((scan) => this.details(scan));
    return { items, page, limit, total: items.length };
  }

  async listScans(filters: { page: number; limit: number; room_id?: string | undefined; staff_id?: string | undefined; from?: string | undefined; to?: string | undefined }): Promise<Page<ScanWithDetails>> {
    const all = [...this.scans.values()].filter((scan) => !filters.room_id || scan.room_id === filters.room_id).filter((scan) => !filters.staff_id || scan.user_id === filters.staff_id).map((scan) => this.details(scan));
    return { items: all, page: filters.page, limit: filters.limit, total: all.length };
  }

  async listOverdueSchedules(): Promise<ScheduleForStatus[]> {
    return this.listMyRoomSchedules(staffId);
  }

  async listProofScans(): Promise<ScanWithDetails[]> {
    return [...this.scans.values()].map((scan) => this.details(scan));
  }

  async listAuditEntries(): Promise<AuditEntry[]> {
    return [];
  }

  private details(scan: Scan): ScanWithDetails {
    const room = this.rooms.find((item) => item.id === scan.room_id)!;
    return {
      ...scan,
      room_name: room.name,
      floor: room.floor,
      staff_name: staffProfile.name,
      staff_email: 'staff@example.test',
      audit_hash: 'a'.repeat(64),
    };
  }
}

class MemoryAuth implements AuthGateway {
  async register(input: { name: string; email: string }): Promise<AuthSession> {
    return { user_id: staffId, email: input.email, access_token: null, refresh_token: null, expires_in: null, expires_at: null };
  }

  async login(): Promise<AuthSession> {
    return { user_id: staffId, email: 'staff@example.test', access_token: 'access', refresh_token: 'refresh', expires_in: 3600, expires_at: 1800000000 };
  }

  async refresh(): Promise<AuthSession> {
    return { user_id: staffId, email: 'staff@example.test', access_token: 'refreshed-access', refresh_token: 'refreshed-refresh', expires_in: 3600, expires_at: 1800003600 };
  }

  async forgotPassword(email: string): Promise<void> {
    if (email === 'missing@example.test') throw new Error('Provider detail must not be returned');
  }

  async verifyAccessToken(token: string): Promise<Identity> {
    if (token === 'staff-token') return { id: staffId, email: 'staff@example.test', role: 'staff' };
    if (token === 'admin-token') return { id: adminId, email: 'admin@example.test', role: 'admin' };
    throw new ApiError(401, 'Unauthorized', 'The access token is invalid or expired.');
  }
}

class MemoryPhotos implements PhotoStorage {
  uploadedPath: string | null = null;
  async upload(path: string): Promise<void> { this.uploadedPath = path; }
  async createSignedUrl(path: string): Promise<string> { return `https://storage.example.test/${path}`; }
}

const repository = new MemoryRepository();
const dependencies = {
  config: parseEnvironment({
    NODE_ENV: 'test',
    SUPABASE_URL: 'https://project.example.test',
    SUPABASE_ANON_KEY: 'anon-placeholder',
    SUPABASE_SERVICE_ROLE_KEY: 'service-placeholder',
    DATABASE_URL: 'postgresql://user:password@localhost:5432/cleaning',
  }),
  repository,
  auth: new MemoryAuth(),
  photoStorage: new MemoryPhotos(),
  clock: () => fixedNow,
};

let app: FastifyInstance;

function authorization(token = 'staff-token') {
  return { authorization: `Bearer ${token}` };
}

function scanPayload(id = scanId, token = qrToken) {
  return { scan_id: id, qr_token: token, scanned_at: '2026-12-17T09:30:00.000Z', checklist: [{ item: 'surfaces', clean: true }] };
}

function multipart(contentType: string, data: Buffer) {
  const boundary = 'phase4-test-boundary';
  const start = Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="photo"; filename="photo.bin"\r\nContent-Type: ${contentType}\r\n\r\n`);
  const end = Buffer.from(`\r\n--${boundary}--\r\n`);
  return { boundary, payload: Buffer.concat([start, data, end]) };
}

beforeAll(async () => {
  app = createApp(dependencies);
  await app.ready();
});

beforeEach(() => repository.reset());

afterAll(async () => app.close());

describe('authentication routes', () => {
  it('checks PostgreSQL availability through the health endpoint', async () => {
    const response = await app.inject({ method: 'GET', url: '/health' });
    expect(response.json()).toEqual({ status: 'ok' });
  });

  it('registers an account and returns the auth result', async () => {
    const response = await app.inject({ method: 'POST', url: '/auth/register', payload: { name: 'A Staff Member', email: 'staff@example.test', password: 'safe-password-123' } });
    expect(response.statusCode).toBe(201);
    expect(response.json<{ user_id: string }>().user_id).toBe(staffId);
  });

  it('rejects invalid registration bodies using the shared error shape', async () => {
    const response = await app.inject({ method: 'POST', url: '/auth/register', payload: { name: '', email: 'bad', password: 'short' } });
    expect(response.statusCode).toBe(400);
    expect(response.json()).toMatchObject({ statusCode: 400, error: 'Bad Request' });
    expect(Object.keys(response.json()).sort()).toEqual(['error', 'message', 'statusCode']);
  });

  it('returns login tokens', async () => {
    const response = await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'staff@example.test', password: 'safe-password-123' } });
    expect(response.statusCode).toBe(200);
    expect(response.json<{ access_token: string }>().access_token).toBe('access');
  });

  it('refreshes an expired session through the API', async () => {
    const response = await app.inject({ method: 'POST', url: '/auth/refresh', payload: { refresh_token: 'refresh' } });
    expect(response.statusCode).toBe(200);
    expect(response.json<{ access_token: string }>().access_token).toBe('refreshed-access');
  });

  it('validates login and forgot-password request bodies', async () => {
    const login = await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'invalid', password: '' } });
    const forgot = await app.inject({ method: 'POST', url: '/auth/forgot-password', payload: { email: 'invalid' } });
    expect(login.json()).toMatchObject({ statusCode: 400, error: 'Bad Request' });
    expect(forgot.json()).toMatchObject({ statusCode: 400, error: 'Bad Request' });
  });

  it('returns one forgot-password response for existing and missing accounts', async () => {
    const existing = await app.inject({ method: 'POST', url: '/auth/forgot-password', payload: { email: 'staff@example.test' } });
    const missing = await app.inject({ method: 'POST', url: '/auth/forgot-password', payload: { email: 'missing@example.test' } });
    expect(existing.statusCode).toBe(202);
    expect(missing.statusCode).toBe(existing.statusCode);
    expect(missing.body).toBe(existing.body);
  });

  it('requires a token for the current profile and returns its role', async () => {
    const denied = await app.inject({ method: 'GET', url: '/auth/me' });
    const allowed = await app.inject({ method: 'GET', url: '/auth/me', headers: authorization() });
    expect(denied.json()).toMatchObject({ statusCode: 401, error: 'Unauthorized' });
    expect(allowed.json<{ role: string }>().role).toBe('staff');
  });

  it('rate limits repeated login attempts with the shared error shape', async () => {
    const responses = [];
    for (let index = 0; index < 12; index += 1) {
      responses.push(await app.inject({ method: 'POST', url: '/auth/login', payload: { email: 'staff@example.test', password: 'safe-password-123' } }));
    }
    const limited = responses.find((response) => response.statusCode === 429);
    expect(limited?.json()).toMatchObject({ statusCode: 429, error: 'Too Many Requests' });
  });
});

describe('room and schedule routes', () => {
  it('returns today’s assigned room and computed status', async () => {
    const response = await app.inject({ method: 'GET', url: '/rooms/my', headers: authorization() });
    expect(response.statusCode).toBe(200);
    expect(response.json<{ rooms: Array<{ status: string; floor: number }> }>().rooms[0]).toMatchObject({ status: 'overdue', floor: 1 });
    const admin = await app.inject({ method: 'GET', url: '/rooms/my', headers: authorization('admin-token') });
    expect(admin.json()).toMatchObject({ statusCode: 403, error: 'Forbidden' });
  });

  it('protects the room list and provides QR tokens to admins', async () => {
    const staff = await app.inject({ method: 'GET', url: '/rooms', headers: authorization() });
    const invalid = await app.inject({ method: 'GET', url: '/rooms', headers: authorization('invalid-token') });
    const admin = await app.inject({ method: 'GET', url: '/rooms', headers: authorization('admin-token') });
    expect(staff.json()).toMatchObject({ statusCode: 403, error: 'Forbidden' });
    expect(invalid.json()).toMatchObject({ statusCode: 401, error: 'Unauthorized' });
    expect(admin.json<{ rooms: Room[] }>().rooms[0]?.qr_token).toBe(qrToken);
  });

  it('creates rooms with high-entropy QR tokens and regenerates them on request', async () => {
    const created = await app.inject({ method: 'POST', url: '/rooms', headers: authorization('admin-token'), payload: { name: 'New Room', floor: 2 } });
    const createdRoom = created.json<Room>();
    const updated = await app.inject({ method: 'PATCH', url: `/rooms/${createdRoom.id}`, headers: authorization('admin-token'), payload: { regenerate_qr: true } });
    expect(created.statusCode).toBe(201);
    expect(createdRoom.qr_token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(updated.json<Room>().qr_token).not.toBe(createdRoom.qr_token);
  });

  it('validates room updates and returns not found for missing rooms', async () => {
    const invalid = await app.inject({ method: 'PATCH', url: `/rooms/${roomId}`, headers: authorization('admin-token'), payload: {} });
    const missing = await app.inject({ method: 'PATCH', url: '/rooms/a0000000-0000-4000-8000-000000000099', headers: authorization('admin-token'), payload: { name: 'Changed' } });
    expect(invalid.json()).toMatchObject({ statusCode: 400, error: 'Bad Request' });
    expect(missing.json()).toMatchObject({ statusCode: 404, error: 'Not Found' });
  });

  it('creates a schedule and rejects invalid recurrence days', async () => {
    const payload = { assigned_to: staffId, frequency: 'weekly', days_of_week: [4], window_start: '07:00', window_end: '08:00' };
    const created = await app.inject({ method: 'POST', url: `/rooms/${roomId}/schedules`, headers: authorization('admin-token'), payload });
    const invalid = await app.inject({ method: 'POST', url: `/rooms/${roomId}/schedules`, headers: authorization('admin-token'), payload: { ...payload, days_of_week: [4, 5] } });
    expect(created.statusCode).toBe(201);
    expect(invalid.json()).toMatchObject({ statusCode: 400, error: 'Bad Request' });
  });

  it('updates schedules and returns not found for missing schedules', async () => {
    const updated = await app.inject({ method: 'PATCH', url: `/schedules/${scheduleId}`, headers: authorization('admin-token'), payload: { is_active: false } });
    const missing = await app.inject({ method: 'PATCH', url: '/schedules/a0000000-0000-4000-8000-000000000099', headers: authorization('admin-token'), payload: { is_active: false } });
    expect(updated.json<Schedule>().is_active).toBe(false);
    expect(missing.json()).toMatchObject({ statusCode: 404, error: 'Not Found' });
  });
});

describe('scan routes', () => {
  it('records a scan once and returns the stored scan for a duplicate ID', async () => {
    const first = await app.inject({ method: 'POST', url: '/scans', headers: authorization(), payload: scanPayload() });
    const second = await app.inject({ method: 'POST', url: '/scans', headers: authorization(), payload: scanPayload() });
    expect(first.statusCode).toBe(201);
    expect(second.statusCode).toBe(200);
    expect(second.json<{ duplicate: boolean }>().duplicate).toBe(true);
    expect(repository.scans.size).toBe(1);
  });

  it('serializes concurrent duplicate scan requests into one stored scan', async () => {
    const requests = await Promise.all([
      app.inject({ method: 'POST', url: '/scans', headers: authorization(), payload: scanPayload() }),
      app.inject({ method: 'POST', url: '/scans', headers: authorization(), payload: scanPayload() }),
    ]);
    expect(requests.map((response) => response.statusCode).sort()).toEqual([200, 201]);
    expect(repository.scans.size).toBe(1);
  });

  it('rejects unknown QR tokens and implausible future timestamps', async () => {
    const unknown = await app.inject({ method: 'POST', url: '/scans', headers: authorization(), payload: scanPayload(randomUUID(), 'unknown-qr-token-that-is-long-enough') });
    const future = await app.inject({ method: 'POST', url: '/scans', headers: authorization(), payload: { ...scanPayload(randomUUID()), scanned_at: '2026-12-18T12:00:00.000Z' } });
    expect(unknown.json()).toMatchObject({ statusCode: 400, error: 'Bad Request' });
    expect(future.json()).toMatchObject({ statusCode: 400, error: 'Bad Request' });
  });

  it('syncs a mix of new, duplicate, and rejected scans per item', async () => {
    const payload = scanPayload();
    const response = await app.inject({ method: 'POST', url: '/scans/sync', headers: authorization(), payload: { scans: [payload, payload, scanPayload(randomUUID(), 'unknown-qr-token-that-is-long-enough')] } });
    const results = response.json<{ results: Array<{ status: string }> }>().results;
    expect(response.statusCode).toBe(200);
    expect(results.map((result) => result.status)).toEqual(['created', 'duplicate', 'rejected']);
  });

  it('paginates staff history and denies admin reporting access to staff', async () => {
    await app.inject({ method: 'POST', url: '/scans', headers: authorization(), payload: scanPayload() });
    const mine = await app.inject({ method: 'GET', url: '/scans/my?page=1&limit=10', headers: authorization() });
    const adminList = await app.inject({ method: 'GET', url: '/scans', headers: authorization() });
    const adminHistory = await app.inject({ method: 'GET', url: '/scans/my', headers: authorization('admin-token') });
    expect(mine.json<{ total: number }>().total).toBe(1);
    expect(adminList.json()).toMatchObject({ statusCode: 403, error: 'Forbidden' });
    expect(adminHistory.json()).toMatchObject({ statusCode: 403, error: 'Forbidden' });
    const fullList = await app.inject({ method: 'GET', url: `/scans?room_id=${roomId}&page=1&limit=10`, headers: authorization('admin-token') });
    expect(fullList.json<{ total: number }>().total).toBe(1);
  });

  it('rejects a photo with an unsupported MIME type and an oversized photo', async () => {
    await app.inject({ method: 'POST', url: '/scans', headers: authorization(), payload: scanPayload() });
    const unsupported = multipart('image/svg+xml', Buffer.from('<svg/>'));
    const badType = await app.inject({
      method: 'POST', url: `/scans/${scanId}/photo`, headers: { ...authorization(), 'content-type': `multipart/form-data; boundary=${unsupported.boundary}` }, payload: unsupported.payload,
    });
    const oversized = multipart('image/jpeg', Buffer.alloc(5 * 1024 * 1024 + 1));
    const tooLarge = await app.inject({
      method: 'POST', url: `/scans/${scanId}/photo`, headers: { ...authorization(), 'content-type': `multipart/form-data; boundary=${oversized.boundary}` }, payload: oversized.payload,
    });
    expect(badType.json()).toMatchObject({ statusCode: 415, error: 'Unsupported Media Type' });
    expect(tooLarge.json()).toMatchObject({ statusCode: 413, error: 'Payload Too Large' });
  });

  it('rejects an image whose bytes do not match its declared MIME type and stores valid image evidence', async () => {
    await app.inject({ method: 'POST', url: '/scans', headers: authorization(), payload: scanPayload() });
    const mismatched = multipart('image/png', Buffer.from('not-a-png'));
    const mismatch = await app.inject({
      method: 'POST', url: `/scans/${scanId}/photo`, headers: { ...authorization(), 'content-type': `multipart/form-data; boundary=${mismatched.boundary}` }, payload: mismatched.payload,
    });
    const valid = multipart('image/png', Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]));
    const uploaded = await app.inject({
      method: 'POST', url: `/scans/${scanId}/photo`, headers: { ...authorization(), 'content-type': `multipart/form-data; boundary=${valid.boundary}` }, payload: valid.payload,
    });
    expect(mismatch.json()).toMatchObject({ statusCode: 415, error: 'Unsupported Media Type' });
    expect(uploaded.statusCode).toBe(200);
    expect(repository.scans.get(scanId)?.photo_url).toMatch(new RegExp(`^${scanId}/`));
  });
});

describe('admin reporting routes', () => {
  it('returns overdue schedules and an intact audit verification result', async () => {
    const overdue = await app.inject({ method: 'GET', url: '/reports/overdue', headers: authorization('admin-token') });
    const verified = await app.inject({ method: 'GET', url: '/audit/verify', headers: authorization('admin-token') });
    expect(overdue.json<{ total: number }>().total).toBe(1);
    expect(verified.json()).toEqual({ valid: true, checked: 0 });
  });

  it('exports CSV with proof fields and a valid PDF document', async () => {
    await app.inject({ method: 'POST', url: '/scans', headers: authorization(), payload: scanPayload() });
    const csv = await app.inject({ method: 'GET', url: `/reports/proof?format=csv&room_id=${roomId}`, headers: authorization('admin-token') });
    const pdf = await app.inject({ method: 'GET', url: `/reports/proof?format=pdf&room_id=${roomId}`, headers: authorization('admin-token') });
    expect(csv.headers['content-type']).toContain('text/csv');
    expect(csv.body).toContain('audit_hash');
    expect(csv.body).toContain('Room One');
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.body.startsWith('%PDF-')).toBe(true);
  });

  it('returns a shared 404 error shape for unknown routes', async () => {
    const response = await app.inject({ method: 'GET', url: '/missing-route' });
    expect(response.json()).toEqual({ statusCode: 404, error: 'Not Found', message: 'Route was not found.' });
  });

  it('validates overdue and proof report query parameters', async () => {
    const overdue = await app.inject({ method: 'GET', url: '/reports/overdue?date=next-week', headers: authorization('admin-token') });
    const proof = await app.inject({ method: 'GET', url: '/reports/proof?format=xlsx', headers: authorization('admin-token') });
    expect(overdue.json()).toMatchObject({ statusCode: 400, error: 'Bad Request' });
    expect(proof.json()).toMatchObject({ statusCode: 400, error: 'Bad Request' });
  });

  it('requires admin access on every admin route', async () => {
    const routes = [
      { method: 'GET' as const, url: '/rooms' },
      { method: 'GET' as const, url: '/staff' },
      { method: 'GET' as const, url: '/schedules' },
      { method: 'POST' as const, url: '/rooms', payload: { name: 'New room', floor: 1 } },
      { method: 'PATCH' as const, url: `/rooms/${roomId}`, payload: { name: 'Changed' } },
      { method: 'POST' as const, url: `/rooms/${roomId}/schedules`, payload: { assigned_to: staffId, frequency: 'daily', days_of_week: null, window_start: '08:00', window_end: '10:00' } },
      { method: 'PATCH' as const, url: `/schedules/${scheduleId}`, payload: { is_active: false } },
      { method: 'GET' as const, url: '/scans' },
      { method: 'GET' as const, url: '/reports/overdue' },
      { method: 'GET' as const, url: '/reports/proof?format=csv' },
      { method: 'GET' as const, url: '/audit/verify' },
    ];
    for (const route of routes) {
      const missing = await app.inject({ ...route, headers: {} });
      const staff = await app.inject({ ...route, headers: authorization() });
      expect(missing.statusCode, route.url).toBe(401);
      expect(staff.statusCode, route.url).toBe(403);
    }
  });
});
