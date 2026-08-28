import jwt from '@fastify/jwt';
import type { FastifyInstance, FastifyRequest } from 'fastify';

import { TripOperationError } from '../../application/trips/start-trip.js';
import type { Environment } from '../../config/environment.js';

declare module 'fastify' {
  interface FastifyRequest {
    /** Set by `requireAccount`; reading it on an unauthenticated route is a programming error. */
    accountId?: string;
  }
}

export async function registerAuthentication(
  app: FastifyInstance,
  config: Environment,
): Promise<void> {
  await app.register(jwt, {
    secret: config.JWT_SECRET,
    sign: { expiresIn: config.SESSION_TTL },
  });
}

/**
 * Resolves the caller from the bearer token. Every failure — missing header, malformed
 * token, bad signature, expired — reports the same thing, because the difference is only
 * useful to somebody probing the endpoint.
 */
export async function requireAccount(request: FastifyRequest): Promise<void> {
  try {
    const payload = await request.jwtVerify<{ sub?: unknown }>();
    if (typeof payload.sub !== 'string' || payload.sub.length === 0) throw new Error('no subject');
    request.accountId = payload.sub;
  } catch {
    throw new TripOperationError(401, 'UNAUTHENTICATED', 'Faça login para continuar.');
  }
}

/** The caller, for handlers that run behind `requireAccount`. */
export function accountId(request: FastifyRequest): string {
  const value = request.accountId;
  if (!value) throw new TripOperationError(401, 'UNAUTHENTICATED', 'Faça login para continuar.');
  return value;
}
