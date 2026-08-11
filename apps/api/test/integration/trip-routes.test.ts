import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import type { Environment } from '../../src/config/environment.js';
import { migrate } from '../../src/infrastructure/database/migrate.js';
import { PostgresTripRepository } from '../../src/infrastructure/repositories/postgres-trip-repository.js';
import { buildApp } from '../../src/presentation/http/app.js';

const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const suite = databaseUrl ? describe : describe.skip;
const config: Environment = {
  NODE_ENV: 'test',
  API_HOST: '0.0.0.0',
  API_PORT: 3000,
  API_CORS_ORIGIN: 'http://localhost:4310',
  DATABASE_URL: databaseUrl ?? 'postgresql://invalid',
  API_RATE_LIMIT_MAX: 100,
  API_RATE_LIMIT_WINDOW_MS: 60_000,
};
const firstLocation = {
  clientPointId: '60000000-0000-4000-8000-000000000001',
  latitude: -3.7,
  longitude: -38.5,
  recordedAt: '2026-08-10T10:00:00.000Z',
  accuracyM: 8,
  speedMps: null,
  altitudeM: 12,
};

suite('trip start and active routes', () => {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    if (databaseUrl) await migrate(databaseUrl);
    app = await buildApp({
      config,
      database: pool,
      tripRepository: new PostgresTripRepository(pool),
    });
  });
  beforeEach(async () => pool.query('DELETE FROM trips'));
  afterAll(async () => {
    await pool.query('DELETE FROM trips');
    await app.close();
    await pool.end();
  });

  it('starts atomically with the exact first real point', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/trips',
      payload: {
        originLabel: 'Casa',
        destination: { label: 'Praia', latitude: -3.71, longitude: -38.49 },
        firstLocation,
      },
    });
    expect(response.statusCode).toBe(201);
    const body = response.json<{
      status: string;
      startedAt: string;
      acceptedPoints: Array<typeof firstLocation & { id: string }>;
    }>();
    expect(body).toMatchObject({
      status: 'ACTIVE',
      startedAt: firstLocation.recordedAt,
      acceptedPoints: [{ ...firstLocation }],
    });
    expect(typeof body.acceptedPoints[0]?.id).toBe('string');
    expect(
      Number(
        (await pool.query<{ count: string }>('SELECT count(*) FROM trip_locations')).rows[0]?.count,
      ),
    ).toBe(1);
  });

  it('starts with a coarse reading without adding it to the accepted route', async () => {
    const coarseLocation = { ...firstLocation, accuracyM: 5_000 };
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/trips',
      payload: {
        destination: { label: 'Rua Olegário Memória, 2495, Fortaleza - CE' },
        firstLocation: coarseLocation,
      },
    });

    expect(response.statusCode).toBe(201);
    expect(response.json()).toMatchObject({
      status: 'ACTIVE',
      startedAt: coarseLocation.recordedAt,
      acceptedPoints: [],
    });
    const persisted = await pool.query<{
      location_count: string;
      start_latitude: number;
      start_longitude: number;
    }>(
      `SELECT
         (SELECT count(*) FROM trip_locations WHERE trip_id = t.id) AS location_count,
         ST_Y(t.start_location::geometry) AS start_latitude,
         ST_X(t.start_location::geometry) AS start_longitude
       FROM trips t
       WHERE t.id = $1`,
      [response.json<{ tripId: string }>().tripId],
    );
    expect(persisted.rows[0]).toEqual({
      location_count: '0',
      start_latitude: coarseLocation.latitude,
      start_longitude: coarseLocation.longitude,
    });
  });

  it('persists a user-facing destination address without requiring destination coordinates', async () => {
    const destination = { label: 'Praia do Futuro, Fortaleza - CE' };
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/trips',
      payload: { destination, firstLocation },
    });

    expect(response.statusCode).toBe(201);
    const persisted = (
      await pool.query<{
        destination_label: string;
        destination_is_null: boolean;
      }>(
        'SELECT destination_label, destination IS NULL AS destination_is_null FROM trips WHERE id=$1',
        [response.json<{ tripId: string }>().tripId],
      )
    ).rows[0];
    expect(persisted).toEqual({
      destination_label: destination.label,
      destination_is_null: true,
    });
    expect((await app.inject({ method: 'GET', url: '/api/v1/trips/active' })).json()).toMatchObject(
      {
        tripId: response.json<{ tripId: string }>().tripId,
      },
    );
  });

  it('returns a stable conflict for a second active trip', async () => {
    const payload = { firstLocation };
    expect((await app.inject({ method: 'POST', url: '/api/v1/trips', payload })).statusCode).toBe(
      201,
    );
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/trips',
      payload: {
        firstLocation: { ...firstLocation, clientPointId: '60000000-0000-4000-8000-000000000002' },
      },
    });
    expect(response.statusCode).toBe(409);
    const body = response.json<{ error: { code: string; requestId: string } }>();
    expect(body.error.code).toBe('TRIP_STATE_CONFLICT');
    expect(typeof body.error.requestId).toBe('string');
    expect(
      Number(
        (await pool.query<{ count: string }>("SELECT count(*) FROM trips WHERE status = 'ACTIVE'"))
          .rows[0]?.count,
      ),
    ).toBe(1);
  });

  it('rejects invalid initial coordinates without creating a trip', async () => {
    const response = await app.inject({
      method: 'POST',
      url: '/api/v1/trips',
      payload: {
        firstLocation: { ...firstLocation, latitude: 91 },
      },
    });
    expect(response.statusCode).toBe(400);
    const body = response.json<{ error: { code: string; requestId: string } }>();
    expect(body.error.code).toBe('LOCATION_INVALID');
    expect(typeof body.error.requestId).toBe('string');
    expect(
      Number((await pool.query<{ count: string }>('SELECT count(*) FROM trips')).rows[0]?.count),
    ).toBe(0);
  });

  it('returns 204 without an active trip and 200 with its persisted snapshot', async () => {
    expect((await app.inject({ method: 'GET', url: '/api/v1/trips/active' })).statusCode).toBe(204);
    await app.inject({ method: 'POST', url: '/api/v1/trips', payload: { firstLocation } });
    const response = await app.inject({ method: 'GET', url: '/api/v1/trips/active' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: 'ACTIVE',
      acceptedPoints: [{ clientPointId: firstLocation.clientPointId }],
    });
  });
});
