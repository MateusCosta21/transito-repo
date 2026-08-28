import { PassThrough } from 'node:stream';

import type { QueryResult, QueryResultRow } from 'pg';
import { afterEach, describe, expect, it } from 'vitest';

import { loadEnvironment, type Environment } from '../../src/config/environment.js';
import type { Database } from '../../src/infrastructure/database/pool.js';
import { buildApp } from '../../src/presentation/http/app.js';
import { testConfig } from './support/authenticated.js';

const baseConfig: Environment = {
  ...testConfig,
  DATABASE_URL: 'postgresql://trip_app:secret@db:5432/trip_journal',
  API_RATE_LIMIT_MAX: 2,
};

const apps: Array<Awaited<ReturnType<typeof buildApp>>> = [];

function queryResult<T extends QueryResultRow>(rows: T[]): QueryResult<T> {
  return { command: 'SELECT', rowCount: rows.length, oid: 0, fields: [], rows };
}

function database(query: Database['query']): Database {
  return { query, end: () => Promise.resolve() };
}

afterEach(async () => Promise.all(apps.splice(0).map(async (app) => app.close())));

describe('environment', () => {
  it('fails fast when a required environment value is invalid', () => {
    expect(() => loadEnvironment({ DATABASE_URL: 'not-a-url' })).toThrow();
  });

  it('accepts unrelated variables supplied by the operating system', () => {
    expect(
      loadEnvironment({
        DATABASE_URL: baseConfig.DATABASE_URL,
        API_CORS_ORIGIN: baseConfig.API_CORS_ORIGIN,
        JWT_SECRET: baseConfig.JWT_SECRET,
        PATH: '/usr/local/bin:/usr/bin',
        HOSTNAME: 'api-container',
      }),
    ).toMatchObject({
      DATABASE_URL: baseConfig.DATABASE_URL,
      API_CORS_ORIGIN: baseConfig.API_CORS_ORIGIN,
    });
  });
});

describe('Fastify runtime', () => {
  it('reports live and ready only when PostGIS responds', async () => {
    const app = await buildApp({
      config: baseConfig,
      database: database(<T extends QueryResultRow>() =>
        Promise.resolve(queryResult([{ version: '3.4' }] as unknown as T[])),
      ),
    });
    apps.push(app);

    const live = await app.inject({ method: 'GET', url: '/health/live' });
    const ready = await app.inject({ method: 'GET', url: '/health/ready' });
    expect(live.statusCode).toBe(200);
    expect(live.json()).toEqual({ status: 'ok' });
    expect(ready.statusCode).toBe(200);
    expect(ready.json()).toEqual({ status: 'ready', postgis: '3.4' });
  });

  it('reports a stable dependency error when PostGIS is unavailable', async () => {
    const app = await buildApp({
      config: baseConfig,
      database: database(() => Promise.reject(new Error('connection refused'))),
    });
    apps.push(app);

    const response = await app.inject({ method: 'GET', url: '/health/ready' });
    expect(response.statusCode).toBe(503);
    expect(response.json()).toEqual({
      error: {
        code: 'DEPENDENCY_UNAVAILABLE',
        message: 'O banco de dados não está disponível.',
        requestId: response.json<{ error: { requestId: string } }>().error.requestId,
      },
    });
  });

  it('wraps request validation failures in the stable error envelope', async () => {
    const app = await buildApp({
      config: baseConfig,
      database: database(() => Promise.resolve(queryResult([]))),
    });
    app.post(
      '/test-validation',
      {
        schema: {
          body: { type: 'object', required: ['name'], properties: { name: { type: 'string' } } },
        },
      },
      () => ({ ok: true }),
    );
    apps.push(app);

    const response = await app.inject({ method: 'POST', url: '/test-validation', payload: {} });
    expect(response.statusCode).toBe(400);
    expect(response.json<{ error: { code: string; requestId: string } }>().error.code).toBe(
      'VALIDATION_ERROR',
    );
    expect(response.json<{ error: { requestId: string } }>().error.requestId).toEqual(
      expect.any(String),
    );
  });

  it('rate limits writes with a stable error code', async () => {
    const app = await buildApp({
      config: baseConfig,
      database: database(() => Promise.resolve(queryResult([]))),
    });
    app.post('/test-write', () => ({ ok: true }));
    apps.push(app);

    await app.inject({ method: 'POST', url: '/test-write' });
    await app.inject({ method: 'POST', url: '/test-write' });
    const response = await app.inject({ method: 'POST', url: '/test-write' });
    expect(response.statusCode).toBe(429);
    expect(response.json<{ error: { code: string } }>().error.code).toBe('RATE_LIMITED');
  });

  it('redacts authorization, cookies and database URLs from structured logs', async () => {
    const stream = new PassThrough();
    let output = '';
    stream.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    const app = await buildApp({
      config: { ...baseConfig, NODE_ENV: 'development' },
      database: database(() => Promise.resolve(queryResult([]))),
      loggerStream: stream,
    });
    app.get('/test-log', (request) => {
      request.log.info(
        { headers: request.headers, databaseUrl: baseConfig.DATABASE_URL },
        'sensitive values',
      );
      return { ok: true };
    });
    apps.push(app);

    await app.inject({
      method: 'GET',
      url: '/test-log',
      headers: { authorization: 'Bearer top-secret', cookie: 'session=top-secret' },
    });
    expect(output).not.toContain('top-secret');
    expect(output).not.toContain(baseConfig.DATABASE_URL);
    expect(output).toContain('[REDACTED]');
  });

  it('refuses to start without a signing secret long enough to be worth having', () => {
    const withoutSecret = {
      DATABASE_URL: baseConfig.DATABASE_URL,
      API_CORS_ORIGIN: baseConfig.API_CORS_ORIGIN,
    };

    expect(() => loadEnvironment(withoutSecret)).toThrow();
    expect(() => loadEnvironment({ ...withoutSecret, JWT_SECRET: 'curto-demais' })).toThrow();
  });

  it('treats a blank optional secret as absent, the way Compose renders an unset var', () => {
    // `${ANTHROPIC_API_KEY:-}` reaches the process as an empty string, not as nothing. This
    // took production down: the API refused to start over a key nobody had configured.
    const base = {
      DATABASE_URL: baseConfig.DATABASE_URL,
      API_CORS_ORIGIN: baseConfig.API_CORS_ORIGIN,
      JWT_SECRET: baseConfig.JWT_SECRET,
    };

    const blank = loadEnvironment({
      ...base,
      ANTHROPIC_API_KEY: '',
      DEEPSEEK_API_KEY: '',
      DEEPSEEK_MODEL: '',
    });

    expect(blank.ANTHROPIC_API_KEY).toBeUndefined();
    expect(blank.DEEPSEEK_API_KEY).toBeUndefined();
    expect(blank.DEEPSEEK_MODEL).toBe('deepseek-v4-pro');
    expect(loadEnvironment({ ...base, DEEPSEEK_API_KEY: 'sk-real' }).DEEPSEEK_API_KEY).toBe(
      'sk-real',
    );
  });
});
