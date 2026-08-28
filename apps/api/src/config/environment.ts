import { z } from 'zod';

/**
 * Compose renders an unset `${VAR:-}` as an empty string, not as an absent variable, so
 * an optional secret left blank would otherwise fail validation and stop the API from
 * starting at all. Blank means absent.
 */
const optionalSecret = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().min(1).optional(),
);

const environmentSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    API_HOST: z.string().min(1).default('0.0.0.0'),
    API_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    API_CORS_ORIGIN: z.string().url(),
    DATABASE_URL: z.string().url(),
    // Signs the session tokens. Rotating it signs everybody out, which is the intended
    // emergency lever; a short value would make forging one cheap.
    JWT_SECRET: z.string().min(32),
    SESSION_TTL: z.string().min(2).default('30d'),
    // Optional on purpose: without it the generated note is simply absent and every
    // other feature works exactly as before.
    ANTHROPIC_API_KEY: optionalSecret,
    DEEPSEEK_API_KEY: optionalSecret,
    DEEPSEEK_MODEL: z.preprocess(
      (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
      z.string().min(1).default('deepseek-v4-pro'),
    ),
    API_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(60),
    // Credential endpoints are the only place guessing pays off, so they get a much
    // tighter budget than ordinary traffic.
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
    API_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60_000),
  })
  .strip();

export type Environment = z.infer<typeof environmentSchema>;

export function loadEnvironment(values: NodeJS.ProcessEnv): Environment {
  return environmentSchema.parse(values);
}
