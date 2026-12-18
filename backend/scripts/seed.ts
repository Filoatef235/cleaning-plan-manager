import { createHash, randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { Pool } from 'pg';
import { parseEnvironment } from '../src/config/env.js';

const config = parseEnvironment(process.env);
const adminEmail = process.env['SEED_ADMIN_EMAIL']?.trim().toLowerCase();
const adminPassword = process.env['SEED_ADMIN_PASSWORD'];
const staffEmail = process.env['SEED_STAFF_EMAIL']?.trim().toLowerCase();
const staffPassword = process.env['SEED_STAFF_PASSWORD'];

if (!adminEmail || !adminPassword || !staffEmail || !staffPassword) {
  throw new Error('Set SEED_ADMIN_EMAIL, SEED_ADMIN_PASSWORD, SEED_STAFF_EMAIL, and SEED_STAFF_PASSWORD in backend/.env before seeding.');
}
if (adminEmail === staffEmail) throw new Error('Seed admin and staff accounts must use different email addresses.');

const supabase = createClient(config.SUPABASE_URL, config.SUPABASE_SERVICE_ROLE_KEY, { auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false } });
const databaseUrl = new URL(config.DATABASE_URL);
if (databaseUrl.searchParams.get('sslmode') === 'require' && !databaseUrl.searchParams.has('uselibpqcompat')) databaseUrl.searchParams.set('uselibpqcompat', 'true');
const pool = new Pool({ connectionString: databaseUrl.toString(), max: 2, connectionTimeoutMillis: 10000 });

function deterministicUuid(value: string): string {
  const bytes = createHash('sha256').update(`cleaning-plan-seed:${value}`).digest().subarray(0, 16);
  bytes[6] = ((bytes[6] ?? 0) & 0x0f) | 0x50;
  bytes[8] = ((bytes[8] ?? 0) & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function businessDate(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: config.BUSINESS_TIME_ZONE, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(date);
  const values = Object.fromEntries(parts.map((part) => [part.type, part.value]));
  return `${values['year']}-${values['month']}-${values['day']}`;
}

function shiftDate(date: string, amount: number): string {
  const value = new Date(`${date}T12:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + amount);
  return value.toISOString().slice(0, 10);
}

function localTimestamp(date: string, hour: number, minute: number): string {
  const local = new Date(`${date}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00.000Z`);
  const offset = new Intl.DateTimeFormat('en-US', { timeZone: config.BUSINESS_TIME_ZONE, timeZoneName: 'longOffset' }).formatToParts(local).find((part) => part.type === 'timeZoneName')?.value.replace('GMT', '') ?? '+00:00';
  return new Date(`${date}T${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}:00${offset}`).toISOString();
}

async function findUser(email: string) {
  for (let page = 1; ; page += 1) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: 100 });
    if (error) throw new Error('Could not inspect existing seed accounts.');
    const user = data.users.find((entry) => entry.email?.toLowerCase() === email);
    if (user) return user;
    if (data.users.length < 100) return null;
  }
}

async function ensureAccount(email: string, password: string, name: string, role: 'admin' | 'staff'): Promise<string> {
  let user = await findUser(email);
  if (!user) {
    const { data, error } = await supabase.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { name } });
    if (error || !data.user) throw new Error(`Could not create the seed ${role} account.`);
    user = data.user;
  }
  await pool.query(
    'insert into public.profiles (id, name, role) values ($1, $2, $3) on conflict (id) do update set name = excluded.name, role = excluded.role',
    [user.id, name, role],
  );
  return user.id;
}

const roomDefinitions = [
  { name: 'Training Room 101', floor: 1 }, { name: 'Training Room 102', floor: 1 },
  { name: 'Training Room 103', floor: 1 }, { name: 'Training Room 104', floor: 1 },
  { name: 'Training Room 105', floor: 1 }, { name: 'Training Room 201', floor: 2 },
  { name: 'Training Room 202', floor: 2 }, { name: 'Training Room 203', floor: 2 },
  { name: 'Training Room 204', floor: 2 }, { name: 'Training Room 205', floor: 2 },
];

async function main() {
  await ensureAccount(adminEmail!, adminPassword!, 'Demo Administrator', 'admin');
  const staffId = await ensureAccount(staffEmail!, staffPassword!, 'Demo Staff', 'staff');
  const rooms: Array<{ id: string; qr_token: string; name: string; floor: number }> = [];

  for (const definition of roomDefinitions) {
    const existing = await pool.query<{ id: string; qr_token: string }>(
      'select id, qr_token from public.rooms where name = $1 and floor = $2 order by created_at limit 1',
      [definition.name, definition.floor],
    );
    const row = existing.rows[0];
    if (row) {
      const updated = await pool.query<{ id: string; qr_token: string }>(
        'update public.rooms set is_active = true where id = $1 returning id, qr_token', [row.id],
      );
      rooms.push({ ...updated.rows[0]!, ...definition });
    } else {
      const created = await pool.query<{ id: string; qr_token: string }>(
        'insert into public.rooms (name, floor, qr_token) values ($1, $2, $3) returning id, qr_token',
        [definition.name, definition.floor, randomBytes(32).toString('base64url')],
      );
      rooms.push({ ...created.rows[0]!, ...definition });
    }
  }

  for (const room of rooms) {
    const schedule = await pool.query<{ id: string }>(
      'select id from public.cleaning_schedules where room_id = $1 and assigned_to = $2 order by id limit 1',
      [room.id, staffId],
    );
    if (schedule.rows[0]) {
      await pool.query("update public.cleaning_schedules set frequency = 'daily', days_of_week = null, window_start = '08:00', window_end = '18:00', is_active = true where id = $1", [schedule.rows[0].id]);
    } else {
      await pool.query("insert into public.cleaning_schedules (room_id, assigned_to, frequency, days_of_week, window_start, window_end) values ($1, $2, 'daily', null, '08:00', '18:00')", [room.id, staffId]);
    }
  }

  const today = businessDate(new Date());
  const missedDate = shiftDate(today, -1);
  const missedRoom = rooms[rooms.length - 1]!;
  let createdScans = 0;
  for (let daysAgo = 7; daysAgo >= 1; daysAgo -= 1) {
    const date = shiftDate(today, -daysAgo);
    for (const room of rooms) {
      if (date === missedDate && room.id === missedRoom.id) continue;
      const scanId = deterministicUuid(`${room.id}:${date}`);
      const result = await pool.query(
        'select * from public.record_scan($1, $2, $3, $4, $5::jsonb)',
        [scanId, room.qr_token, staffId, localTimestamp(date, 10, 15), JSON.stringify([{ item: 'Surfaces cleaned', clean: true }, { item: 'Floor cleaned', clean: true }])],
      );
      if (result.rowCount) createdScans += 1;
    }
  }

  const verification = await pool.query<{ valid: boolean; checked: number }>("select (verification.result ->> 'valid')::boolean as valid, (verification.result ->> 'checked')::integer as checked from (select public.verify_audit_chain() as result) as verification");
  if (!verification.rows[0]?.valid) throw new Error('Seed data was written, but the audit chain did not verify.');
  process.stdout.write(`Seed complete: ${rooms.length} rooms across two floors, ${createdScans} seeded scan records, one intentionally missed cleaning dated ${missedDate}.\n`);
  process.stdout.write(`Admin account: ${adminEmail}\nStaff account: ${staffEmail}\nCredentials are read from backend/.env and were not printed.\n`);
  process.stdout.write(`Audit chain valid; ${verification.rows[0].checked} entries checked.\n`);
  await pool.end();
}

main().catch(async (error: unknown) => {
  await pool.end();
  process.stderr.write(`${error instanceof Error ? error.message : 'Seed failed.'}\n`);
  process.exitCode = 1;
});
