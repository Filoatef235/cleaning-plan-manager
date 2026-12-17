import { Pool } from 'pg';
import type { Environment } from './env.js';
import { PostgresRepository } from '../repositories/postgres-repository.js';
import { SupabaseGateway } from '../plugins/supabase.js';
import type { ApiDependencies } from '../services/contracts.js';

function postgresConnectionString(uri: string): string {
  const parsed = new URL(uri);
  if (parsed.searchParams.get('sslmode') === 'require' && !parsed.searchParams.has('uselibpqcompat')) {
    parsed.searchParams.set('uselibpqcompat', 'true');
  }
  return parsed.toString();
}

export function createRuntimeDependencies(config: Environment): ApiDependencies {
  const pool = new Pool({
    connectionString: postgresConnectionString(config.DATABASE_URL),
    max: 5,
    connectionTimeoutMillis: 10000,
    idleTimeoutMillis: 10000,
  });
  const gateway = new SupabaseGateway(config);
  const photoStorage = {
    upload: async (path: string, data: Buffer, contentType: string) => gateway.upload(path, data, contentType),
    createSignedUrl: async (path: string) => gateway.createSignedUrl(path),
  };
  return {
    config,
    repository: new PostgresRepository(pool, config.BUSINESS_TIME_ZONE),
    auth: gateway,
    photoStorage,
    close: async () => pool.end(),
  };
}
