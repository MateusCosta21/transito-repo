import type { FastifyInstance, InjectOptions, LightMyRequestResponse } from 'fastify';

import type { Environment } from '../../../src/config/environment.js';

const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;

export const testConfig: Environment = {
  NODE_ENV: 'test',
  API_HOST: '0.0.0.0',
  API_PORT: 3000,
  API_CORS_ORIGIN: 'http://localhost:4310',
  DATABASE_URL: databaseUrl ?? 'postgresql://invalid',
  JWT_SECRET: 'test-secret-that-is-long-enough-to-sign-tokens',
  SESSION_TTL: '30d',
  API_RATE_LIMIT_MAX: 1000,
  AUTH_RATE_LIMIT_MAX: 1000,
  DEEPSEEK_MODEL: 'deepseek-v4-pro',
  API_RATE_LIMIT_WINDOW_MS: 60_000,
};

export interface TestAccount {
  userId: string;
  headers: { authorization: string };
}

let sequence = 0;

/** Registers a fresh account and returns the header every guarded route expects. */
export async function registerAccount(
  app: FastifyInstance,
  email = `piloto-${(sequence += 1)}-${Date.now()}@exemplo.test`,
): Promise<TestAccount> {
  const response = await app.inject({
    method: 'POST',
    url: '/api/v1/auth/register',
    payload: { email, password: 'senha-de-teste-2026', displayName: 'Piloto' },
  });
  if (response.statusCode !== 201) {
    throw new Error(`Could not register the test account: ${response.statusCode} ${response.body}`);
  }
  const body = response.json<{ token: string; account: { userId: string } }>();
  return { userId: body.account.userId, headers: { authorization: `Bearer ${body.token}` } };
}

/**
 * Injects as the signed-in account. Written once here because the alternative is repeating
 * the header on every call in every suite, where one omission reads as a product bug.
 */
export function authenticatedInject(
  app: () => FastifyInstance,
  account: () => TestAccount,
): (options: InjectOptions) => Promise<LightMyRequestResponse> {
  return (options) => app().inject({ ...options, headers: { ...account().headers } });
}
