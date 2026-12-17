import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { config as loadEnv, parse as parseEnv } from 'dotenv';
import { readFileSync } from 'node:fs';

const envPath = resolve(process.cwd(), '.env.test');
if (!existsSync(envPath)) throw new Error('Create backend/.env.test from backend/.env.test.example before running integration tests.');
loadEnv({ path: envPath, override: true, quiet: true });

const databaseUrl = process.env['SUPABASE_TEST_DB_URL'];
const projectUrl = process.env['SUPABASE_TEST_URL'];
const anonKey = process.env['SUPABASE_TEST_ANON_KEY'];
const serviceRoleKey = process.env['SUPABASE_TEST_SERVICE_ROLE_KEY'];
if (!databaseUrl || !projectUrl || !anonKey || !serviceRoleKey || databaseUrl.includes('YOUR_TEST_') || projectUrl.includes('your-test-project-ref') || anonKey.startsWith('replace-') || serviceRoleKey.startsWith('replace-')) {
  throw new Error('Configure the test project URL, keys, and Session Pooler URI in backend/.env.test.');
}

const project = new URL(projectUrl);
const pooler = new URL(databaseUrl);
const projectRef = project.hostname.split('.')[0];
if (project.hostname === 'localhost' || pooler.username !== `postgres.${projectRef}`) {
  throw new Error('The test project URL and Session Pooler URI do not match.');
}

const developmentEnvPath = resolve(process.cwd(), '.env');
if (existsSync(developmentEnvPath)) {
  const developmentEnv = parseEnv(readFileSync(developmentEnvPath));
  const developmentUrl = developmentEnv['SUPABASE_URL'];
  if (developmentUrl && new URL(developmentUrl).hostname === project.hostname) {
    throw new Error('Integration checks must use a separate test project, never the development project.');
  }
}

const sqlPath = resolve(process.cwd(), 'supabase/tests/phase3_schema.sql');
const windowsPsql = resolve(process.env['ProgramFiles'] ?? 'C:\\Program Files', 'PostgreSQL', '17', 'bin', 'psql.exe');
const psqlPath = process.env['PSQL_PATH'] ?? (existsSync(windowsPsql) ? windowsPsql : 'psql');
const result = spawnSync(psqlPath, [databaseUrl, '-X', '-v', 'ON_ERROR_STOP=1', '-f', sqlPath], { stdio: 'inherit' });
if (result.error) throw new Error(`Could not start psql: ${result.error.message}`);
if (result.status !== 0) process.exitCode = result.status ?? 1;
