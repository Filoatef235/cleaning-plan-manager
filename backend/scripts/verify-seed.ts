import 'dotenv/config';

const baseUrl = `http://localhost:${process.env['PORT'] ?? '3000'}`;
const adminEmail = process.env['SEED_ADMIN_EMAIL'];
const adminPassword = process.env['SEED_ADMIN_PASSWORD'];
const staffEmail = process.env['SEED_STAFF_EMAIL'];
const staffPassword = process.env['SEED_STAFF_PASSWORD'];

if (!adminEmail || !adminPassword || !staffEmail || !staffPassword) throw new Error('Seed credentials are required in backend/.env.');

async function json<T>(path: string, token?: string): Promise<T> {
  const response = await fetch(`${baseUrl}${path}`, { headers: token ? { Authorization: `Bearer ${token}` } : {} });
  const payload = await response.json() as T & { message?: string };
  if (!response.ok) throw new Error(payload.message ?? `Request failed: ${path}`);
  return payload;
}

async function login(email: string, password: string): Promise<string> {
  const response = await fetch(`${baseUrl}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const payload = await response.json() as { access_token?: string; message?: string };
  if (!response.ok || !payload.access_token) throw new Error(payload.message ?? 'Seed account login failed.');
  return payload.access_token;
}

async function main() {
  const [adminToken, staffToken] = await Promise.all([login(adminEmail!, adminPassword!), login(staffEmail!, staffPassword!)]);
  const adminProfile = await json<{ role: string }>('/auth/me', adminToken);
  const staffProfile = await json<{ role: string }>('/auth/me', staffToken);
  if (adminProfile.role !== 'admin' || staffProfile.role !== 'staff') throw new Error('Seed accounts do not have the expected server-assigned roles.');

  const [rooms, staffRooms, staffScans, audit] = await Promise.all([
    json<{ rooms: Array<{ id: string }> }>('/rooms', adminToken),
    json<{ rooms: Array<{ id: string }> }>('/rooms/my', staffToken),
    json<{ items: Array<{ scanned_at: string; synced_at: string }>; total: number }>('/scans/my?page=1&limit=100', staffToken),
    json<{ valid: boolean; checked: number }>('/audit/verify', adminToken),
  ]);

  const date = new Intl.DateTimeFormat('en-CA', { timeZone: process.env['BUSINESS_TIME_ZONE'] ?? 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(Date.now() - 24 * 60 * 60 * 1000));
  const overdue = await json<{ items: Array<{ room_id: string }>; total: number }>(`/reports/overdue?date=${date}`, adminToken);
  const failures: string[] = [];
  if (rooms.rooms.length < 10) failures.push(`Expected at least 10 rooms, received ${rooms.rooms.length}.`);
  if (staffRooms.rooms.length !== 10) failures.push(`Expected 10 assigned rooms, received ${staffRooms.rooms.length}.`);
  if (staffScans.total < 69) failures.push(`Expected at least 69 scans for the seeded week, received ${staffScans.total}.`);
  if (staffScans.items.some((scan) => !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(scan.scanned_at) || !Number.isFinite(Date.parse(scan.scanned_at)) || !Number.isFinite(Date.parse(scan.synced_at)))) failures.push('A scan timestamp was not returned as a valid ISO date.');
  if (overdue.total !== 1) failures.push(`Expected exactly one missed cleaning for ${date}, received ${overdue.total}.`);
  if (!audit.valid || audit.checked < 69) failures.push(`Audit verification failed or checked too few entries (${audit.checked}, broken at ${'brokenAt' in audit ? audit.brokenAt : 'unknown'}).`);
  if (failures.length) throw new Error(failures.join(' '));

  process.stdout.write(`Seed verification passed: admin and staff sign-in, ${rooms.rooms.length} rooms, ${staffRooms.rooms.length} assigned rooms, ${staffScans.total} scans, one overdue room for ${date}, and ${audit.checked} valid audit entries.\n`);
}

main().catch((error: unknown) => {
  process.stderr.write(`${error instanceof Error ? error.message : 'Seed verification failed.'}\n`);
  process.exitCode = 1;
});
