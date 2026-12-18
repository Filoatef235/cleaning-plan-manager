import type { Pool } from 'pg';

type DeviceInput = { device_id: string; expo_push_token: string; platform: 'android' | 'ios' };
type ExpoTicket = { status: 'ok' | 'error'; id?: string; message?: string; details?: { error?: string } };

export class PushNotificationService {
  constructor(private readonly pool: Pool, private readonly timeZone: string) {}

  async registerDevice(userId: string, input: DeviceInput): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query('begin');
      await client.query('select pg_advisory_xact_lock(hashtext($1))', [`device:${userId}:${input.device_id}`]);
      await client.query('select pg_advisory_xact_lock(hashtext($1))', [`push-token:${input.expo_push_token}`]);
      await client.query('delete from public.staff_push_devices where (user_id=$1 and device_id=$2) or expo_push_token=$3',
        [userId, input.device_id, input.expo_push_token]);
      await client.query(`insert into public.staff_push_devices(user_id, device_id, expo_push_token, platform, is_active, updated_at)
        values ($1, $2, $3, $4, true, now())`, [userId, input.device_id, input.expo_push_token, input.platform]);
      await client.query('commit');
    } catch (error) {
      await client.query('rollback');
      throw error;
    } finally {
      client.release();
    }
  }

  async removeDevice(userId: string, deviceId: string): Promise<void> {
    await this.pool.query('delete from public.staff_push_devices where user_id = $1 and device_id = $2', [userId, deviceId]);
  }

  async sendOverdue(): Promise<{ queued: number; sent: number; failed: number }> {
    const queued = await this.pool.query(`
      insert into public.overdue_push_deliveries(schedule_id, business_date, assigned_to, device_id,
        expo_push_token, room_id, room_name)
      select s.id, (now() at time zone $1)::date, s.assigned_to, d.device_id, d.expo_push_token, r.id, r.name
      from public.cleaning_schedules s
      join public.rooms r on r.id = s.room_id and r.is_active
      join public.staff_push_devices d on d.user_id = s.assigned_to and d.is_active
      where s.is_active
        and (s.frequency = 'daily' or extract(dow from (now() at time zone $1))::int = any(s.days_of_week))
        and (now() at time zone $1)::time > s.window_end
        and not exists (select 1 from public.scans x where x.room_id = s.room_id and x.user_id = s.assigned_to
          and (x.scanned_at at time zone $1)::date = (now() at time zone $1)::date)
      on conflict (schedule_id, business_date, assigned_to, device_id) do nothing
      returning id`, [this.timeZone]);

    const batch = await this.pool.query(`with claimable as (
      select id from public.overdue_push_deliveries where status in ('pending','failed') and attempts < 4 and next_attempt_at <= now()
      order by id limit 100 for update skip locked
    ) update public.overdue_push_deliveries d set status='sending'
      from claimable c where d.id=c.id returning d.id, d.expo_push_token, d.room_id, d.room_name, d.schedule_id, d.attempts`);
    let sent = 0;
    let failed = 0;
    for (const item of batch.rows as Array<{id:number;expo_push_token:string;room_id:string;room_name:string;schedule_id:string;attempts:number}>) {
      try {
        const response = await fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST', headers: { Accept: 'application/json', 'Content-Type': 'application/json', 'Accept-Encoding': 'gzip, deflate' },
          body: JSON.stringify({ to: item.expo_push_token, title: 'Cleaning overdue', body: `${item.room_name} is overdue for cleaning.`, sound: 'default', channelId: 'overdue', data: { type: 'overdue', room_id: item.room_id, schedule_id: item.schedule_id } }),
        });
        if (!response.ok) throw new Error(`Expo returned HTTP ${response.status}`);
        const payload = await response.json() as { data?: ExpoTicket | ExpoTicket[] };
        const ticket = Array.isArray(payload.data) ? payload.data[0] : payload.data;
        if (!ticket || ticket.status === 'error') {
          if (ticket?.details?.error === 'DeviceNotRegistered') await this.deactivate(item.expo_push_token);
          throw new Error(ticket?.message ?? 'Expo rejected the push request.');
        }
        await this.pool.query(`update public.overdue_push_deliveries set status='sent', expo_ticket_id=$2, sent_at=now(), attempts=attempts+1, last_error=null where id=$1`, [item.id, ticket.id ?? null]);
        sent += 1;
      } catch (error) {
        const attempts = item.attempts + 1;
        await this.pool.query(`update public.overdue_push_deliveries set status='failed', attempts=$2,
          next_attempt_at=now() + ($3::text || ' minutes')::interval, last_error=$4 where id=$1`,
        [item.id, attempts, Math.min(60, 2 ** attempts), error instanceof Error ? error.message.slice(0, 300) : 'Push delivery failed']);
        failed += 1;
      }
    }
    return { queued: queued.rowCount ?? 0, sent, failed };
  }

  async checkReceipts(): Promise<void> {
    const pending = await this.pool.query(`select id, expo_ticket_id, expo_push_token from public.overdue_push_deliveries
      where status='sent' and expo_ticket_id is not null and receipt_checked_at is null and sent_at < now() - interval '15 minutes'
      and sent_at > now() - interval '3 days' limit 100`);
    const ids = pending.rows.map((row: {expo_ticket_id:string}) => row.expo_ticket_id);
    if (!ids.length) return;
    const response = await fetch('https://exp.host/--/api/v2/push/getReceipts', { method:'POST', headers:{'Content-Type':'application/json'}, body:JSON.stringify({ids}) });
    if (!response.ok) return;
    const result = await response.json() as { data?: Record<string, { status?:string; details?:{error?:string} }> };
    for (const row of pending.rows as Array<{id:number;expo_ticket_id:string;expo_push_token:string}>) {
      const receipt = result.data?.[row.expo_ticket_id];
      if (receipt?.details?.error === 'DeviceNotRegistered') await this.deactivate(row.expo_push_token);
      if (receipt) await this.pool.query('update public.overdue_push_deliveries set receipt_checked_at=now() where id=$1', [row.id]);
    }
  }

  private async deactivate(token: string): Promise<void> {
    await this.pool.query('update public.staff_push_devices set is_active=false, updated_at=now() where expo_push_token=$1', [token]);
  }
}
