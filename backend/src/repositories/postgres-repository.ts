import type { Pool } from 'pg';
import type { AuditEntry } from '../lib/audit-hash.js';
import type { ScheduleForStatus } from '../lib/room-status.js';
import type { ApiRepository, Page, Profile, Room, RoomPatch, Scan, ScanInput, ScanWithDetails, Schedule, SchedulePatch } from '../services/contracts.js';

export class PostgresRepository implements ApiRepository {
  constructor(private readonly pool: Pool, private readonly timeZone = 'UTC') {}

  async healthCheck(): Promise<void> {
    await this.pool.query('select 1');
  }

  async getProfile(userId: string): Promise<Profile | null> {
    const result = await this.pool.query<Profile>(
      'select id, name, role, created_at::text from public.profiles where id = $1',
      [userId],
    );
    return result.rows[0] ?? null;
  }

  async listRooms(): Promise<Room[]> {
    const result = await this.pool.query<Room>(
      'select id, name, floor, qr_token, is_active, created_at::text from public.rooms order by floor, name',
    );
    return result.rows;
  }

  async getRoom(roomId: string): Promise<Room | null> {
    const result = await this.pool.query<Room>(
      'select id, name, floor, qr_token, is_active, created_at::text from public.rooms where id = $1',
      [roomId],
    );
    return result.rows[0] ?? null;
  }

  async getRoomByQrToken(qrToken: string): Promise<Room | null> {
    const result = await this.pool.query<Room>(
      'select id, name, floor, qr_token, is_active, created_at::text from public.rooms where qr_token = $1',
      [qrToken],
    );
    return result.rows[0] ?? null;
  }

  async createRoom(input: { name: string; floor: number; qrToken: string }): Promise<Room> {
    const result = await this.pool.query<Room>(
      'insert into public.rooms (name, floor, qr_token) values ($1, $2, $3) returning id, name, floor, qr_token, is_active, created_at::text',
      [input.name, input.floor, input.qrToken],
    );
    return result.rows[0]!;
  }

  async updateRoom(roomId: string, input: RoomPatch): Promise<Room | null> {
    const entries = Object.entries(input).filter(([, value]) => value !== undefined);
    if (entries.length === 0) return this.getRoom(roomId);
    const columns = entries.map(([key], index) => `${key === 'qrToken' ? 'qr_token' : key} = $${index + 2}`);
    const values = entries.map(([, value]) => value);
    const result = await this.pool.query<Room>(
      `update public.rooms set ${columns.join(', ')} where id = $1 returning id, name, floor, qr_token, is_active, created_at::text`,
      [roomId, ...values],
    );
    return result.rows[0] ?? null;
  }

  async listStaff(): Promise<Profile[]> {
    const result = await this.pool.query<Profile>(
      "select id, name, role, created_at::text from public.profiles where role = 'staff' order by name",
    );
    return result.rows;
  }

  async listSchedules(): Promise<Schedule[]> {
    const result = await this.pool.query<Schedule>(
      `select id, room_id, assigned_to, frequency, days_of_week,
              window_start::text as window_start, window_end::text as window_end, is_active
       from public.cleaning_schedules order by room_id, window_start, id`,
    );
    return result.rows;
  }

  async listMyRoomSchedules(userId: string, date: string): Promise<ScheduleForStatus[]> {
    const result = await this.pool.query<ScheduleForStatus>(
      `select rooms.id as room_id, rooms.name as room_name, rooms.floor,
              schedules.id as schedule_id, schedules.frequency, schedules.days_of_week,
              schedules.window_start::text as window_start, schedules.window_end::text as window_end,
              schedules.is_active, schedules.assigned_to, today_scan.id as scan_id,
              today_scan.scanned_at as scanned_at
       from public.cleaning_schedules as schedules
       join public.rooms as rooms on rooms.id = schedules.room_id
       left join lateral (
         select scans.id, scans.scanned_at
         from public.scans as scans
         where scans.room_id = rooms.id
           and scans.user_id = schedules.assigned_to
           and scans.scanned_at >= ($2::date::timestamp at time zone $3)
           and scans.scanned_at < (($2::date + interval '1 day')::timestamp at time zone $3)
         order by scans.scanned_at desc, scans.id desc
         limit 1
       ) as today_scan on true
       where schedules.assigned_to = $1 and schedules.is_active and rooms.is_active
       order by rooms.floor, rooms.name`,
      [userId, date, this.timeZone],
    );
    return result.rows;
  }

  async hasExactActiveSchedule(schedule: Omit<Schedule, 'id' | 'is_active'>, excludingId?: string): Promise<boolean> {
    const result = await this.pool.query<{ exists: boolean }>(
      `select exists (
         select 1 from public.cleaning_schedules
         where room_id = $1 and assigned_to = $2
           and public.canonical_schedule_days(frequency, days_of_week)
             = public.canonical_schedule_days($3::text, $4::smallint[])
           and window_start = $5::time and window_end = $6::time and is_active
           and ($7::uuid is null or id <> $7)
       ) as exists`,
      [schedule.room_id, schedule.assigned_to, schedule.frequency, schedule.days_of_week, schedule.window_start, schedule.window_end, excludingId ?? null],
    );
    return result.rows[0]?.exists ?? false;
  }

  async createSchedule(input: Omit<Schedule, 'id' | 'is_active'>): Promise<Schedule> {
    const result = await this.pool.query<Schedule>(
      `insert into public.cleaning_schedules
       (room_id, assigned_to, frequency, days_of_week, window_start, window_end)
       values ($1, $2, $3, $4, $5, $6)
       returning id, room_id, assigned_to, frequency, days_of_week, window_start::text as window_start,
                 window_end::text as window_end, is_active`,
      [input.room_id, input.assigned_to, input.frequency, input.days_of_week, input.window_start, input.window_end],
    );
    return result.rows[0]!;
  }

  async getSchedule(scheduleId: string): Promise<Schedule | null> {
    const result = await this.pool.query<Schedule>(
      'select id, room_id, assigned_to, frequency, days_of_week, window_start::text as window_start, window_end::text as window_end, is_active from public.cleaning_schedules where id = $1',
      [scheduleId],
    );
    return result.rows[0] ?? null;
  }

  async updateSchedule(scheduleId: string, input: SchedulePatch): Promise<Schedule | null> {
    const entries = Object.entries(input).filter(([, value]) => value !== undefined);
    if (entries.length === 0) {
      const existing = await this.pool.query<Schedule>(
        'select id, room_id, assigned_to, frequency, days_of_week, window_start::text as window_start, window_end::text as window_end, is_active from public.cleaning_schedules where id = $1',
        [scheduleId],
      );
      return existing.rows[0] ?? null;
    }
    const columns = entries.map(([key], index) => `${key} = $${index + 2}`);
    const result = await this.pool.query<Schedule>(
      `update public.cleaning_schedules set ${columns.join(', ')} where id = $1
       returning id, room_id, assigned_to, frequency, days_of_week, window_start::text as window_start,
                 window_end::text as window_end, is_active`,
      [scheduleId, ...entries.map(([, value]) => value)],
    );
    return result.rows[0] ?? null;
  }

  async recordScan(input: ScanInput, userId: string): Promise<{ scan: Scan; audit_hash: string | null; created: boolean }> {
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      await client.query('select pg_advisory_xact_lock(1262637391, 1)');
      const previous = await client.query<{ id: string }>('select id from public.scans where id = $1', [input.scan_id]);
      const result = await client.query<Scan>(
        `select id, room_id, user_id,
                to_char(scanned_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as scanned_at,
                to_char(synced_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as synced_at,
                checklist, photo_url from public.record_scan($1, $2, $3, $4, $5)`,
        [input.scan_id, input.qr_token, userId, input.scanned_at, input.checklist === undefined ? null : JSON.stringify(input.checklist)],
      );
      const scan = result.rows[0]!;
      const audit = await client.query<{ hash: string }>(
        'select hash from public.audit_log where scan_id = $1 order by id limit 1',
        [scan.id],
      );
      await client.query('commit');
      return { scan, audit_hash: audit.rows[0]?.hash ?? null, created: previous.rowCount === 0 };
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }

  async getScan(scanId: string): Promise<Scan | null> {
    const result = await this.pool.query<Scan>(
      `select id, room_id, user_id,
              to_char(scanned_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as scanned_at,
              to_char(synced_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as synced_at,
              checklist, photo_url from public.scans where id = $1`,
      [scanId],
    );
    return result.rows[0] ?? null;
  }

  async updateScanPhoto(scanId: string, photoPath: string): Promise<Scan | null> {
    const result = await this.pool.query<Scan>(
      `update public.scans set photo_url = $2 where id = $1 returning id, room_id, user_id,
              to_char(scanned_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as scanned_at,
              to_char(synced_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as synced_at,
              checklist, photo_url`,
      [scanId, photoPath],
    );
    return result.rows[0] ?? null;
  }

  async listMyScans(userId: string, page: number, limit: number): Promise<Page<ScanWithDetails>> {
    const offset = (page - 1) * limit;
    const [count, result] = await Promise.all([
      this.pool.query<{ total: string }>('select count(*)::text as total from public.scans where user_id = $1', [userId]),
      this.pool.query<ScanWithDetails>(
      `select scans.id, scans.room_id, scans.user_id,
              to_char(scans.scanned_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as scanned_at,
              to_char(scans.synced_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as synced_at,
              scans.checklist, scans.photo_url,
              rooms.name as room_name, rooms.floor, profiles.name as staff_name,
              null::text as staff_email, audit.hash as audit_hash
       from public.scans as scans
       join public.rooms as rooms on rooms.id = scans.room_id
       join public.profiles as profiles on profiles.id = scans.user_id
       left join lateral (select hash from public.audit_log where scan_id = scans.id order by id limit 1) as audit on true
       where scans.user_id = $1
       order by scans.scanned_at desc, scans.id desc limit $2 offset $3`,
      [userId, limit, offset],
      ),
    ]);
    return { items: result.rows, page, limit, total: Number(count.rows[0]?.total ?? 0) };
  }

  async listScans(filters: { room_id?: string; staff_id?: string; from?: string; to?: string; page: number; limit: number }): Promise<Page<ScanWithDetails>> {
    const values: unknown[] = [];
    const conditions: string[] = [];
    if (filters.room_id) { values.push(filters.room_id); conditions.push(`scans.room_id = $${values.length}`); }
    if (filters.staff_id) { values.push(filters.staff_id); conditions.push(`scans.user_id = $${values.length}`); }
    if (filters.from) { values.push(filters.from); conditions.push(`scans.scanned_at >= $${values.length}`); }
    if (filters.to) { values.push(filters.to); conditions.push(`scans.scanned_at <= $${values.length}`); }
    const where = conditions.length ? `where ${conditions.join(' and ')}` : '';
    const count = await this.pool.query<{ total: string }>(
      `select count(*)::text as total from public.scans as scans ${where}`,
      values,
    );
    const total = Number(count.rows[0]?.total ?? 0);
    values.push(filters.limit, (filters.page - 1) * filters.limit);
    const result = await this.pool.query<ScanWithDetails>(
      `select scans.id, scans.room_id, scans.user_id,
              to_char(scans.scanned_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as scanned_at,
              to_char(scans.synced_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as synced_at,
              scans.checklist, scans.photo_url,
              rooms.name as room_name, rooms.floor, profiles.name as staff_name,
              auth_users.email as staff_email, audit.hash as audit_hash
       from public.scans as scans
       join public.rooms as rooms on rooms.id = scans.room_id
       join public.profiles as profiles on profiles.id = scans.user_id
       join auth.users as auth_users on auth_users.id = profiles.id
       left join lateral (select hash from public.audit_log where scan_id = scans.id order by id limit 1) as audit on true
       ${where}
       order by scans.scanned_at desc, scans.id desc limit $${values.length - 1} offset $${values.length}`,
      values,
    );
    return { items: result.rows, page: filters.page, limit: filters.limit, total };
  }

  async listOverdueSchedules(date: string): Promise<ScheduleForStatus[]> {
    const result = await this.pool.query<ScheduleForStatus>(
      `select rooms.id as room_id, rooms.name as room_name, rooms.floor,
              schedules.id as schedule_id, schedules.frequency, schedules.days_of_week,
              schedules.window_start::text as window_start, schedules.window_end::text as window_end,
              schedules.is_active, schedules.assigned_to, today_scan.id as scan_id,
              today_scan.scanned_at as scanned_at
       from public.cleaning_schedules as schedules
       join public.rooms as rooms on rooms.id = schedules.room_id
       left join lateral (
         select scans.id, scans.scanned_at
         from public.scans as scans
         where scans.room_id = rooms.id
           and scans.user_id = schedules.assigned_to
           and scans.scanned_at >= ($1::date::timestamp at time zone $2)
           and scans.scanned_at < (($1::date + interval '1 day')::timestamp at time zone $2)
         order by scans.scanned_at desc, scans.id desc
         limit 1
       ) as today_scan on true
       where schedules.is_active and rooms.is_active
       order by rooms.floor, rooms.name`,
      [date, this.timeZone],
    );
    return result.rows;
  }

  async listProofScans(filters: { room_id?: string; staff_id?: string; from?: string; to?: string }): Promise<ScanWithDetails[]> {
    const values: unknown[] = [];
    const conditions: string[] = [];
    if (filters.room_id) { values.push(filters.room_id); conditions.push(`scans.room_id = $${values.length}`); }
    if (filters.staff_id) { values.push(filters.staff_id); conditions.push(`scans.user_id = $${values.length}`); }
    if (filters.from) { values.push(filters.from); conditions.push(`scans.scanned_at >= $${values.length}`); }
    if (filters.to) { values.push(filters.to); conditions.push(`scans.scanned_at <= $${values.length}`); }
    const where = conditions.length ? `where ${conditions.join(' and ')}` : '';
    const result = await this.pool.query<ScanWithDetails>(
      `select scans.id, scans.room_id, scans.user_id,
              to_char(scans.scanned_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as scanned_at,
              to_char(scans.synced_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') as synced_at,
              scans.checklist, scans.photo_url,
              rooms.name as room_name, rooms.floor, profiles.name as staff_name,
              auth_users.email as staff_email, audit.hash as audit_hash
       from public.scans as scans
       join public.rooms as rooms on rooms.id = scans.room_id
       join public.profiles as profiles on profiles.id = scans.user_id
       join auth.users as auth_users on auth_users.id = profiles.id
       left join lateral (select hash from public.audit_log where scan_id = scans.id order by id limit 1) as audit on true
       ${where}
       order by scans.scanned_at, scans.id`,
      values,
    );
    return result.rows;
  }

  async listAuditEntries(): Promise<AuditEntry[]> {
    const result = await this.pool.query<Omit<AuditEntry, 'id'> & { id: string }>(
      `select id::text as id, scan_id, actor_id, action,
              to_char(created_at at time zone 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') as created_at,
              prev_hash, hash
       from public.audit_log order by audit_log.id`,
    );
    return result.rows.map((entry) => ({ ...entry, id: Number(entry.id) }));
  }
}
