import 'dotenv/config';
import { z } from 'zod';

const businessTimeZoneSchema = z.string().default('Africa/Cairo').refine((value) => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}, 'BUSINESS_TIME_ZONE must be a valid IANA time zone.');

const environmentSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  CORS_ORIGINS: z.string().default('http://localhost:5173').transform((value) =>
    value.split(',').map((origin) => origin.trim()).filter(Boolean),
  ),
  SUPABASE_URL: z.url(),
  SUPABASE_ANON_KEY: z.string().min(1),
  SUPABASE_SERVICE_ROLE_KEY: z.string().min(1),
  DATABASE_URL: z.url().refine((value) => value.startsWith('postgresql://') || value.startsWith('postgres://'), 'DATABASE_URL must be a PostgreSQL URI'),
  BUSINESS_TIME_ZONE: businessTimeZoneSchema,
  STORAGE_BUCKET: z.string().min(1).default('scan-photos'),
  AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
  AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60000),
});

export type Environment = z.output<typeof environmentSchema>;

export function parseEnvironment(input: NodeJS.ProcessEnv | Record<string, unknown>): Environment {
  return environmentSchema.parse(input);
}

export function safeParseEnvironment(input: NodeJS.ProcessEnv | Record<string, unknown>) {
  return environmentSchema.safeParse(input);
}
