import cors from '@fastify/cors';
import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyBaseLogger, type FastifyInstance } from 'fastify';
import type { DestinationStream } from 'pino';
import type pg from 'pg';

import type { Environment } from '../../config/environment.js';
import type { TripRepository } from '../../application/trips/trip-repository.js';
import { TripOperationError } from '../../application/trips/start-trip.js';
import { createDatabase, type Database } from '../../infrastructure/database/pool.js';
import { PostgresTripRepository } from '../../infrastructure/repositories/postgres-trip-repository.js';
import { registerTripRoutes } from './trip-routes.js';
import { registerAuthRoutes } from './auth-routes.js';
import { registerAuthentication } from './authentication.js';
import { createTripNarrator } from '../../infrastructure/ai/index.js';

export const LOGGER_REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'headers.authorization',
  'headers.cookie',
  'databaseUrl',
] as const;

interface BuildAppOptions {
  config: Environment;
  database?: Database;
  tripRepository?: TripRepository;
  loggerStream?: DestinationStream;
}

interface HttpErrorDetails {
  statusCode?: number;
  validation?: unknown;
}

function errorDetails(error: unknown): HttpErrorDetails {
  if (typeof error !== 'object' || error === null) return {};
  const candidate = error as Record<string, unknown>;
  return {
    ...(typeof candidate.statusCode === 'number' ? { statusCode: candidate.statusCode } : {}),
    ...(Array.isArray(candidate.validation) ? { validation: candidate.validation } : {}),
  };
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const ownsDatabase = options.database === undefined;
  const database = options.database ?? createDatabase(options.config.DATABASE_URL);
  const logger = {
    level: options.config.NODE_ENV === 'test' ? 'silent' : 'info',
    redact: { paths: [...LOGGER_REDACT_PATHS], censor: '[REDACTED]' },
    ...(options.loggerStream ? { stream: options.loggerStream } : {}),
  };
  const app = Fastify({ logger });

  await app.register(cors, { origin: options.config.API_CORS_ORIGIN });
  await app.register(helmet);
  await app.register(rateLimit, {
    max: options.config.API_RATE_LIMIT_MAX,
    timeWindow: options.config.API_RATE_LIMIT_WINDOW_MS,
    allowList: (request) => request.url.startsWith('/health/'),
  });

  await registerAuthentication(app, options.config);

  const tripRepository =
    options.tripRepository ??
    (database instanceof Object && 'connect' in database
      ? new PostgresTripRepository(database as pg.Pool)
      : undefined);
  if (tripRepository) {
    registerAuthRoutes(app, tripRepository, options.config);
    registerTripRoutes(app, tripRepository, createTripNarrator(options.config));
  }

  app.get('/health/live', () => ({ status: 'ok' }));
  app.get('/health/ready', async (_request, reply) => {
    try {
      const result = await database.query<{ version: string }>(
        'SELECT PostGIS_Version() AS version',
      );
      return { status: 'ready', postgis: result.rows[0]?.version ?? 'available' };
    } catch {
      return reply.status(503).send({
        error: {
          code: 'DEPENDENCY_UNAVAILABLE',
          message: 'O banco de dados não está disponível.',
          requestId: reply.request.id,
        },
      });
    }
  });

  app.setErrorHandler((error, request, reply) => {
    if (error instanceof TripOperationError) {
      request.log.warn({ code: error.code }, error.message);
      void reply.status(error.statusCode).send({
        error: { code: error.code, message: error.message, requestId: request.id },
      });
      return;
    }
    const details = errorDetails(error);
    const validationError = Array.isArray(details.validation);
    const statusCode = validationError ? 400 : (details.statusCode ?? 500);
    const code = validationError
      ? 'VALIDATION_ERROR'
      : statusCode === 429
        ? 'RATE_LIMITED'
        : 'INTERNAL_ERROR';
    request.log.error({ err: error, code }, 'request failed');
    void reply.status(statusCode).send({
      error: {
        code,
        message: validationError
          ? 'A requisição contém dados inválidos.'
          : statusCode === 429
            ? 'Muitas requisições. Tente novamente em instantes.'
            : 'Não foi possível concluir a requisição.',
        requestId: request.id,
        ...(validationError ? { details: details.validation } : {}),
      },
    });
  });

  if (ownsDatabase) {
    app.addHook('onClose', async () => database.end());
  }

  return app;
}

export type AppLogger = FastifyBaseLogger;
