import { config as loadEnv } from 'dotenv';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Pool } from 'pg';

const useTest = process.argv.includes('--test');
const envFile = resolve(process.cwd(), useTest ? '.env.test' : '.env');
loadEnv({ path: envFile, override: true });
const connectionString = useTest ? process.env['SUPABASE_TEST_DB_URL'] : process.env['DATABASE_URL'];
if (!connectionString || connectionString.includes('replace-with') || connectionString.includes('YOUR_')) {
  throw new Error(`${useTest ? 'SUPABASE_TEST_DB_URL' : 'DATABASE_URL'} is missing or still a placeholder in ${useTest ? '.env.test' : '.env'}.`);
}
const databaseUri = new URL(connectionString);
if (databaseUri.searchParams.get('sslmode') === 'require' && !databaseUri.searchParams.has('uselibpqcompat')) {
  databaseUri.searchParams.set('uselibpqcompat', 'true');
}
const migrationPath = resolve(process.cwd(), 'supabase/migrations/202612180004_overdue_push_notifications.sql');
const sql = await readFile(migrationPath, 'utf8');
const pool = new Pool({ connectionString: databaseUri.toString(), max: 1, connectionTimeoutMillis: 10000 });
try {
  await pool.query(sql);
  process.stdout.write(`Overdue push migration applied to ${useTest ? 'test' : 'development'} database.\n`);
} finally {
  await pool.end();
}
