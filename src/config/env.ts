import 'dotenv/config';
import { z } from 'zod';

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  HOST: z.string().default('0.0.0.0'),
  DATABASE_URL: z.string().url(),
  DATABASE_LISTENER_URL: z.string().url().optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  WS_PATH: z.string().startsWith('/').default('/ws'),
  HEARTBEAT_MS: z.coerce.number().int().min(1_000).default(30_000),
  MAX_EVENTS_PER_SECOND: z.coerce.number().int().min(1).default(100),
  REPLAY_SIZE: z.coerce.number().int().min(1).max(1_000).default(20),
  APP_VERSION: z.string().default('1.0.0')
});

export type AppConfig = z.infer<typeof envSchema>;
export const config: AppConfig = envSchema.parse(process.env);
