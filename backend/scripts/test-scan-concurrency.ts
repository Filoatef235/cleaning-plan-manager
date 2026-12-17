import { randomUUID } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { config as loadEnv, parse as parseEnv } from 'dotenv';
import { Pool } from 'pg';
import { PostgresRepository } from '../src/repositories/postgres-repository.js';
import { verifyAuditEntries } from '../src/lib/audit-hash.js';
import { getBusinessDate } from '../src/lib/room-status.js';

const envPath = resolve(process.cwd(), '.env.test');
if (!existsSync(envPath)) throw new Error('Create backend/.env.test before running database integration checks.');
loadEnv({ path: envPath, override: true, quiet: true });

const databaseUrl = process.env['SUPABASE_TEST_DB_URL'];
const projectUrl = process.env['SUPABASE_TEST_URL'];
if (!databaseUrl || !projectUrl) throw new Error('Test project connection settings are missing.');
const projectHost = new URL(projectUrl).hostname;
const poolerUrl = new URL(databaseUrl);
const projectRef = projectHost.split('.')[0];
if (poolerUrl.username !== `postgres.${projectRef}`) throw new Error('The test project URL and pooler URI do not match.');

const developmentEnvPath = resolve(process.cwd(), '.env');
if (existsSync(developmentEnvPath)) {
  const developmentEnv = parseEnv(readFileSync(developmentEnvPath));
  const developmentUrl = developmentEnv['SUPABASE_URL'];
  if (developmentUrl && new URL(developmentUrl).hostname === projectHost) {
    throw new Error('Concurrency checks must use the separate test project.');
  }
}

poolerUrl.searchParams.set('uselibpqcompat', 'true');
const pool = new Pool({ connectionString: poolerUrl.toString(), max: 4, connectionTimeoutMillis: 10000 });
const existingAuditRows = await pool.query<{ count: string }>('select count(*)::text as count from public.audit_log');
if (existingAuditRows.rows[0]?.count !== '0') {
  await pool.end();
  throw new Error('The separate test project must have an empty audit log before the cleanup-based concurrency check.');
}
const userId = randomUUID();
const roomId = randomUUID();
const scheduleId = randomUUID();
const firstScanId = randomUUID();
const secondScanId = randomUUID();
const apiScanId = randomUUID();
const qrToken = randomUUID() + randomUUID();
const cleanupScanIds: string[] = [firstScanId, secondScanId, apiScanId];
const cleanupRoomIds: string[] = [roomId];
const cleanupScheduleIds: string[] = [scheduleId];
const firstClient = await pool.connect();
const secondClient = await pool.connect();
let firstTransactionOpen = false;
let secondTransactionOpen = false;
let secondScanQuery: Promise<{ rows: Array<{ id: string }> }> | undefined;

async function cleanup(): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('begin');
    await client.query('select pg_advisory_xact_lock(1262637391, 1)');
    await client.query('alter table public.audit_log disable trigger audit_log_prevent_update_delete');
    await client.query('delete from public.audit_log where scan_id = any($1::uuid[])', [cleanupScanIds]);
    await client.query('alter table public.audit_log enable trigger audit_log_prevent_update_delete');
    await client.query('delete from public.scans where id = any($1::uuid[])', [cleanupScanIds]);
    await client.query('delete from public.cleaning_schedules where id = any($1::uuid[])', [cleanupScheduleIds]);
    await client.query('delete from public.rooms where id = any($1::uuid[])', [cleanupRoomIds]);
    await client.query('delete from auth.users where id = $1', [userId]);
    await client.query('commit');
  } catch (error) {
    await client.query('rollback');
    throw error;
  } finally {
    client.release();
  }
}

try {
  await pool.query(
    `insert into auth.users (id, aud, role, email, encrypted_password, raw_app_meta_data, raw_user_meta_data, created_at, updated_at)
     values ($1, 'authenticated', 'authenticated', $2, 'test-password-hash', '{}'::jsonb, '{"name":"Phase 4 Concurrency Test"}'::jsonb, now(), now())`,
    [userId, `phase4-${userId}@cleaning.test`],
  );
  await pool.query(
    'insert into public.rooms (id, name, floor, qr_token) values ($1, $2, 1, $3)',
    [roomId, `Phase 4 Concurrency ${userId}`, qrToken],
  );
  await pool.query(
    `insert into public.cleaning_schedules (id, room_id, assigned_to, frequency, days_of_week, window_start, window_end)
     values ($1, $2, $3, 'daily', null, '00:00', '23:59')`,
    [scheduleId, roomId, userId],
  );

  await firstClient.query('begin');
  firstTransactionOpen = true;
  const scannedAt = new Date().toISOString();
  await firstClient.query('select * from public.record_scan($1, $2, $3, $4, null)', [firstScanId, qrToken, userId, scannedAt]);

  await secondClient.query('select set_config($1, $2, false)', ['application_name', `phase4-scan-${secondScanId}`]);
  const secondPid = await secondClient.query<{ pid: number }>('select pg_backend_pid() as pid');
  await secondClient.query('begin');
  secondTransactionOpen = true;
  secondScanQuery = secondClient.query<{ id: string }>(
    'select * from public.record_scan($1, $2, $3, $4, null)',
    [secondScanId, qrToken, userId, scannedAt],
  );

  let blockedByAdvisoryLock = false;
  const deadline = Date.now() + 10000;
  while (Date.now() < deadline) {
    const wait = await pool.query<{ wait_event_type: string | null }>(
      'select wait_event_type from pg_stat_activity where pid = $1',
      [secondPid.rows[0]?.pid],
    );
    if (wait.rows[0]?.wait_event_type === 'Lock') {
      blockedByAdvisoryLock = true;
      break;
    }
    await new Promise((resolvePromise) => setTimeout(resolvePromise, 20));
  }
  if (!blockedByAdvisoryLock) throw new Error('The second scan insert did not wait for the audit chain lock.');

  await firstClient.query('commit');
  firstTransactionOpen = false;
  const secondResult = await secondScanQuery;
  if (secondResult.rows[0]?.id !== secondScanId) throw new Error('The concurrent scan insert returned the wrong scan.');
  await secondClient.query('commit');
  secondTransactionOpen = false;

  const repository = new PostgresRepository(pool, 'Africa/Cairo');
  const duplicateResults = await Promise.all([
    repository.recordScan({ scan_id: apiScanId, qr_token: qrToken, scanned_at: scannedAt }, userId),
    repository.recordScan({ scan_id: apiScanId, qr_token: qrToken, scanned_at: scannedAt }, userId),
  ]);
  if (duplicateResults.filter((result) => result.created).length !== 1 || duplicateResults.some((result) => !result.audit_hash)) {
    throw new Error('The API repository did not return one created scan and one duplicate.');
  }

  const businessDate = getBusinessDate(new Date(scannedAt), 'Africa/Cairo');
  const [profile, room, rooms, todayRooms, myScans, scanPage, overdueSchedules, proofScans] = await Promise.all([
    repository.getProfile(userId),
    repository.getRoom(roomId),
    repository.listRooms(),
    repository.listMyRoomSchedules(userId, businessDate),
    repository.listMyScans(userId, 1, 10),
    repository.listScans({ room_id: roomId, staff_id: userId, page: 1, limit: 10 }),
    repository.listOverdueSchedules(businessDate),
    repository.listProofScans({ room_id: roomId, from: scannedAt, to: scannedAt }),
  ]);
  if (!profile || !room || !rooms.some((entry) => entry.id === roomId) || todayRooms.length !== 1 || myScans.total !== 3 || scanPage.total !== 3 || overdueSchedules.length !== 1 || proofScans.length !== 3) {
    throw new Error('A PostgreSQL repository read query returned unexpected results.');
  }

  const extraRoom = await repository.createRoom({ name: `Phase 4 Repository ${userId}`, floor: 2, qrToken: `${randomUUID()}${randomUUID()}` });
  cleanupRoomIds.push(extraRoom.id);
  const changedRoom = await repository.updateRoom(extraRoom.id, { floor: 3, is_active: false });
  if (changedRoom?.floor !== 3 || changedRoom.is_active) throw new Error('Room update integration check failed.');
  const extraSchedule = await repository.createSchedule({
    room_id: roomId,
    assigned_to: userId,
    frequency: 'custom',
    days_of_week: [1, 3, 5],
    window_start: '07:00',
    window_end: '08:00',
  });
  cleanupScheduleIds.push(extraSchedule.id);
  const changedSchedule = await repository.updateSchedule(extraSchedule.id, { is_active: false });
  if (changedSchedule?.is_active) throw new Error('Schedule update integration check failed.');

  const entries = await repository.listAuditEntries();
  const verification = verifyAuditEntries(entries);
  const testEntries = entries.filter((entry) => cleanupScanIds.includes(entry.scan_id));
  if (!verification.valid || testEntries.length !== 3 || testEntries[1]?.prev_hash !== testEntries[0]?.hash || testEntries[2]?.prev_hash !== testEntries[1]?.hash) {
    throw new Error(`Concurrent scan audit-chain check failed: ${JSON.stringify({ verification, testEntryCount: testEntries.length, linked: testEntries.slice(1).map((entry, index) => entry.prev_hash === testEntries[index]?.hash) })}`);
  }

  console.log('Concurrent scan insert and audit-chain integration check passed.');
} finally {
  if (firstTransactionOpen) await firstClient.query('rollback').catch(() => undefined);
  if (secondScanQuery) await secondScanQuery.catch(() => undefined);
  if (secondTransactionOpen) await secondClient.query('rollback').catch(() => undefined);
  firstClient.release();
  secondClient.release();
  await cleanup();
  await pool.end();
}
