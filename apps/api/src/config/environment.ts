import { z } from 'zod';

const environmentSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_HOST: z.string().min(1).default('0.0.0.0'),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    API_CORS_ORIGIN: z.string().url(),
    DATABASE_URL: z.string().url(),
    API_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(60),
    API_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  })
  .strip();

export type Environment = z.infer<typeof environmentSchema>;

export function loadEnvironment(values: NodeJS.ProcessEnv): Environment {
  return environmentSchema.parse(values);
}
