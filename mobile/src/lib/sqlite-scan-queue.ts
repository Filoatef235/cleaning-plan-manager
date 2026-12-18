import * as SQLite from 'expo-sqlite';
import type { QueuedScan } from './models';
import type { ScanQueueStore } from './scan-queue';

let databasePromise: Promise<SQLite.SQLiteDatabase> | null = null;

async function database(): Promise<SQLite.SQLiteDatabase> {
  databasePromise ??= (async () => {
    const db = await SQLite.openDatabaseAsync('cleaning-plan.db');
    await db.execAsync(`
      create table if not exists pending_scans (
        scan_id text primary key not null,
        user_id text,
        qr_token text not null,
        scanned_at text not null,
        checklist text not null,
        photo_uri text,
        status text not null,
        attempts integer not null,
        retry_at integer not null,
        error_message text
      );
    `);
    const columns = await db.getAllAsync<{ name: string }>('pragma table_info(pending_scans)');
    if (!columns.some((column) => column.name === 'user_id')) {
      await db.execAsync('alter table pending_scans add column user_id text');
    }
    await db.execAsync('create index if not exists pending_scans_user_status_idx on pending_scans(user_id, status, retry_at)');
    return db;
  })();
  return databasePromise;
}

export class SQLiteScanQueueStore implements ScanQueueStore {
  async insert(item: QueuedScan): Promise<void> {
    const db = await database();
    await db.runAsync(
      `insert or ignore into pending_scans
       (scan_id, user_id, qr_token, scanned_at, checklist, photo_uri, status, attempts, retry_at, error_message)
       values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      item.scan_id, item.user_id, item.qr_token, item.scanned_at, JSON.stringify(item.checklist), item.photo_uri,
      item.status, item.attempts, item.retry_at, item.error_message,
    );
  }

  async getAll(userId: string): Promise<QueuedScan[]> {
    const db = await database();
    const rows = await db.getAllAsync<{
      scan_id: string;
      user_id: string;
      qr_token: string;
      scanned_at: string;
      checklist: string;
      photo_uri: string | null;
      status: 'pending' | 'attention';
      attempts: number;
      retry_at: number;
      error_message: string | null;
    }>('select * from pending_scans where user_id = ? order by scanned_at asc', userId);
    return rows.map((row) => ({ ...row, checklist: JSON.parse(row.checklist) as QueuedScan['checklist'] }));
  }

  async claimUnowned(userId: string): Promise<void> {
    const db = await database();
    await db.runAsync('update pending_scans set user_id = ? where user_id is null', userId);
  }

  async update(item: QueuedScan): Promise<void> {
    const db = await database();
    await db.runAsync(
      `update pending_scans set qr_token = ?, scanned_at = ?, checklist = ?, photo_uri = ?,
       status = ?, attempts = ?, retry_at = ?, error_message = ? where scan_id = ? and user_id = ?`,
      item.qr_token, item.scanned_at, JSON.stringify(item.checklist), item.photo_uri,
      item.status, item.attempts, item.retry_at, item.error_message, item.scan_id, item.user_id,
    );
  }

  async remove(scanId: string, userId: string): Promise<void> {
    const db = await database();
    await db.runAsync('delete from pending_scans where scan_id = ? and user_id = ?', scanId, userId);
  }
}
