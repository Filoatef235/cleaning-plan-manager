import { describe, expect, it } from 'vitest';
import { parseEnvironment, safeParseEnvironment } from '../src/config/env.js';
import { auditGenesisHash, computeAuditHash, verifyAuditEntries } from '../src/lib/audit-hash.js';
import { generateQrToken } from '../src/lib/qr-token.js';
import { calculateCleaningStatus, isScheduleDueOn, type ScheduleForStatus } from '../src/lib/room-status.js';
import { getBusinessDate } from '../src/lib/room-status.js';
import { getOverdueReport } from '../src/services/report-service.js';
import { mapSignupError } from '../src/plugins/supabase.js';

const schedule: ScheduleForStatus = {
  room_id: 'room-1',
  room_name: 'Room 1',
  floor: 1,
  schedule_id: 'schedule-1',
  frequency: 'daily',
  days_of_week: null,
  window_start: '08:00:00',
  window_end: '10:00:00',
  is_active: true,
  assigned_to: 'staff-1',
  scan_id: null,
  scanned_at: null,
};

const environment = {
  NODE_ENV: 'test',
  PORT: '3000',
  CORS_ORIGINS: 'http://localhost:5173, https://admin.example.test',
  SUPABASE_URL: 'https://project.example.test',
  SUPABASE_ANON_KEY: 'anon-placeholder',
  SUPABASE_SERVICE_ROLE_KEY: 'service-placeholder',
  DATABASE_URL: 'postgresql://user:password@localhost:5432/cleaning',
};

describe('environment parsing', () => {
  it('parses defaults and comma-separated CORS origins', () => {
    const config = parseEnvironment(environment);
    expect(config.CORS_ORIGINS).toEqual(['http://localhost:5173', 'https://admin.example.test']);
    expect(config.STORAGE_BUCKET).toBe('scan-photos');
  });

  it('rejects an invalid database URI', () => {
    const result = safeParseEnvironment({ ...environment, DATABASE_URL: 'https://not-a-database.example' });
    expect(result.success).toBe(false);
  });
});

describe('QR token generation', () => {
  it('generates a unique URL-safe token with 256 bits of entropy', () => {
    const first = generateQrToken();
    const second = generateQrToken();
    expect(first).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(second).not.toBe(first);
  });
});

describe('signup error mapping', () => {
  it('preserves Supabase email rate limits', () => {
    expect(mapSignupError(429)).toMatchObject({
      statusCode: 429,
      error: 'Too Many Requests',
      message: 'Too many signup emails were requested. Wait before trying again.',
    });
  });

  it('keeps duplicate signup conflicts distinct', () => {
    expect(mapSignupError(409)).toMatchObject({ statusCode: 409, error: 'Conflict' });
  });
});

describe('audit hash chain', () => {
  it('matches the database serialization for a known timestamp', () => {
    expect(computeAuditHash({
      previousHash: auditGenesisHash,
      scanId: '00000000-0000-0000-0000-000000000001',
      actorId: '00000000-0000-0000-0000-000000000002',
      action: 'scan_recorded',
      createdAt: '2026-12-17T12:00:00.000000Z',
    })).toBe('acb167ba39c83812c13e5858e9346048dfaa42e470ff95a9ad9dd603f468df02');
  });

  it('accepts an intact chain and returns the first broken entry after tampering', () => {
    const first = {
      id: 1,
      scan_id: '00000000-0000-0000-0000-000000000001',
      actor_id: '00000000-0000-0000-0000-000000000002',
      action: 'scan_recorded',
      created_at: '2026-12-17T12:00:00.000000Z',
      prev_hash: auditGenesisHash,
      hash: '',
    };
    first.hash = computeAuditHash({
      previousHash: first.prev_hash,
      scanId: first.scan_id,
      actorId: first.actor_id,
      action: first.action,
      createdAt: first.created_at,
    });
    expect(verifyAuditEntries([first])).toEqual({ valid: true, checked: 1 });
    expect(verifyAuditEntries([{ ...first, hash: '0'.repeat(64) }])).toEqual({ valid: false, checked: 1, brokenAt: 1 });
  });
});

describe('schedule status calculation', () => {
  const before = new Date('2026-12-17T07:59:00.000Z');
  const inside = new Date('2026-12-17T09:00:00.000Z');
  const after = new Date('2026-12-17T10:00:01.000Z');

  it('reports due before and during the cleaning window', () => {
    expect(calculateCleaningStatus(schedule, before)).toBe('due');
    expect(calculateCleaningStatus(schedule, inside)).toBe('due');
  });

  it('reports overdue after the window and done after a scan', () => {
    expect(calculateCleaningStatus(schedule, after)).toBe('overdue');
    expect(calculateCleaningStatus({ ...schedule, scan_id: 'scan-1' }, after)).toBe('done');
  });

  it('matches recurring schedules to UTC weekdays', () => {
    const thursday = new Date('2026-12-17T12:00:00.000Z');
    expect(isScheduleDueOn(schedule, thursday)).toBe(true);
    expect(isScheduleDueOn({ ...schedule, frequency: 'weekly', days_of_week: [3] }, thursday)).toBe(false);
    expect(isScheduleDueOn({ ...schedule, frequency: 'custom', days_of_week: [4, 6] }, thursday)).toBe(true);
  });

  it('uses the configured business timezone for window status and report dates', () => {
    expect(getBusinessDate(new Date('2026-12-17T22:30:00.000Z'), 'Africa/Cairo')).toBe('2026-12-18');
    expect(calculateCleaningStatus(schedule, new Date('2026-12-17T08:00:01.000Z'), 'Africa/Cairo')).toBe('overdue');
  });
});

describe('overdue report schedule filtering', () => {
  it('includes an overdue active schedule and ignores a scanned or inactive schedule', async () => {
    const overdue = { ...schedule, assigned_to: 'staff-1' };
    const done = { ...schedule, schedule_id: 'schedule-done', scan_id: 'scan-1' };
    const inactive = { ...schedule, schedule_id: 'schedule-inactive', is_active: false };
    const report = await getOverdueReport(
      { listOverdueSchedules: async () => [overdue, done, inactive] },
      '2026-12-17',
      new Date('2026-12-17T12:00:00.000Z'),
    );
    expect(report.items.map((item) => item.schedule_id)).toEqual(['schedule-1']);
  });
});
