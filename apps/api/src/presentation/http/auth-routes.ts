import { credentialsSchema, registrationSchema } from '@trip/shared';
import type { FastifyInstance } from 'fastify';

import { AuthenticationService } from '../../application/accounts/authenticate.js';
import type { Environment } from '../../config/environment.js';
import { TripOperationError } from '../../application/trips/start-trip.js';
import type { TripRepository } from '../../application/trips/trip-repository.js';
import { accountId, requireAccount } from './authentication.js';

/**
 * Sign-in and registration are the only unauthenticated write endpoints, so they carry a
 * tighter limit than the rest of the API: the global one bounds traffic, not guessing.
 */
export function registerAuthRoutes(
  app: FastifyInstance,
  repository: TripRepository,
  config: Environment,
): void {
  const authentication = new AuthenticationService(repository);
  const throttled = {
    config: {
      rateLimit: { max: config.AUTH_RATE_LIMIT_MAX, timeWindow: config.API_RATE_LIMIT_WINDOW_MS },
    },
  };

  app.post('/api/v1/auth/register', throttled, async (request, reply) => {
    const parsed = registrationSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new TripOperationError(
        400,
        'VALIDATION_ERROR',
        'Informe nome, e-mail válido e senha de ao menos 10 caracteres.',
      );
    }
    const account = await authentication.register(parsed.data);
    return reply.status(201).send({ token: app.jwt.sign({ sub: account.userId }), account });
  });

  app.post('/api/v1/auth/login', throttled, async (request, reply) => {
    const parsed = credentialsSchema.safeParse(request.body);
    if (!parsed.success) {
      throw new TripOperationError(401, 'INVALID_CREDENTIALS', 'E-mail ou senha incorretos.');
    }
    const account = await authentication.signIn(parsed.data);
    return reply.status(200).send({ token: app.jwt.sign({ sub: account.userId }), account });
  });

  app.get('/api/v1/auth/me', { preHandler: requireAccount }, async (request, reply) => {
    const account = await repository.findAccountById(accountId(request));
    // The token verified but the account is gone: treat it as signed out, not as an error.
    if (!account) {
      throw new TripOperationError(401, 'UNAUTHENTICATED', 'Faça login para continuar.');
    }
    return reply.status(200).send(account);
  });
}
