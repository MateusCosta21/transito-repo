import pg from 'pg';
import type { LocationSample } from '@trip/shared';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { migrate } from '../../src/infrastructure/database/migrate.js';
import { PostgresTripRepository } from '../../src/infrastructure/repositories/postgres-trip-repository.js';
import { buildApp } from '../../src/presentation/http/app.js';
import {
  authenticatedInject,
  registerAccount,
  testConfig,
  type TestAccount,
} from './support/authenticated.js';

const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const suite = databaseUrl ? describe : describe.skip;
const initial = {
  clientPointId: '80000000-0000-4000-8000-000000000001',
  latitude: 0,
  longitude: 0,
  recordedAt: '2026-08-10T10:00:00.000Z',
  accuracyM: 5,
  speedMps: 5,
  altitudeM: 10,
};
const point = (id: string, seconds: number, longitude: number, speedMps: number | null = 0) => ({
  ...initial,
  clientPointId: id,
  longitude,
  speedMps,
  recordedAt: new Date(Date.parse(initial.recordedAt) + seconds * 1_000).toISOString(),
});

suite('trip finish route', () => {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  let app: Awaited<ReturnType<typeof buildApp>>;
  let account: TestAccount;
  const inject = authenticatedInject(
    () => app,
    () => account,
  );

  beforeAll(async () => {
    if (databaseUrl) await migrate(databaseUrl);
    app = await buildApp({
      config: testConfig,
      database: pool,
      tripRepository: new PostgresTripRepository(pool),
    });
    account = await registerAccount(app);
  });
  beforeEach(async () => pool.query('DELETE FROM trips'));
  afterAll(async () => {
    await pool.query('DELETE FROM trips');
    await app.close();
    await pool.end();
  });

  async function start(firstLocation: LocationSample = initial): Promise<string> {
    const response = await inject({
      method: 'POST',
      url: '/api/v1/trips',
      payload: {
        originLabel: 'Casa',
        destination: { label: 'Praia', latitude: 0, longitude: 0.001 },
        firstLocation,
      },
    });
    return response.json<{ tripId: string }>().tripId;
  }

  it('persists exact metrics, stop, final location and factual summary in one result', async () => {
    const tripId = await start();
    const locations = [
      point('80000000-0000-4000-8000-000000000002', 60, 0.001, 5),
      point('80000000-0000-4000-8000-000000000003', 120, 0.001),
      point('80000000-0000-4000-8000-000000000004', 300, 0.001),
    ];
    await inject({
      method: 'POST',
      url: `/api/v1/trips/${tripId}/locations`,
      payload: { locations },
    });

    const response = await inject({ method: 'POST', url: `/api/v1/trips/${tripId}/finish` });
    expect(response.statusCode).toBe(200);
    const body = response.json<{
      status: string;
      finishedAt: string;
      metrics: {
        distanceMeters: number;
        totalDurationMs: number;
        movingDurationMs: number;
        stoppedDurationMs: number;
        averageSpeedMps: number;
        maximumSpeedMps: number;
        stopCount: number;
      };
      stops: Array<{
        sequence: number;
        startedAt: string;
        endedAt: string;
        durationMs: number;
        latitude: number;
        longitude: number;
      }>;
      summary: { generator: string; content: string; narrative: string | null };
    }>();
    expect(body.status).toBe('FINISHED');
    expect(body.finishedAt).toBe(locations[2]?.recordedAt);
    // Stopped time now counts every stationary stretch, not only the stops long enough to
    // map. These points stop moving at t=60s, so 240s is what actually happened; the old
    // 180s came from the stop detector alone and missed the first stationary minute.
    expect(body.metrics).toMatchObject({
      totalDurationMs: 300_000,
      movingDurationMs: 60_000,
      stoppedDurationMs: 240_000,
      maximumSpeedMps: 5,
      stopCount: 1,
    });
    expect(body.metrics.distanceMeters).toBeCloseTo(111.195, 3);
    expect(body.metrics.averageSpeedMps).toBeCloseTo(1.85325, 5);
    expect(body.stops).toHaveLength(1);
    expect(body.stops[0]).toMatchObject({
      sequence: 0,
      startedAt: locations[1]?.recordedAt,
      endedAt: locations[2]?.recordedAt,
      durationMs: 180_000,
      latitude: 0,
      longitude: 0.001,
    });
    expect(body.summary).toMatchObject({
      generator: 'deterministic-v1',
      content:
        'Viagem de Casa até Praia. Distância de 111 m em 5 min. Em movimento por 1 min e parado por 4 min, com 1 parada. Velocidade média de 6,67 km/h e máxima de 18 km/h. Altitude máxima registrada de 10 m.',
    });
    const persisted = (
      await pool.query<{ status: string; end_latitude: number; end_longitude: number }>(
        'SELECT status, ST_Y(end_location::geometry) AS end_latitude, ST_X(end_location::geometry) AS end_longitude FROM trips WHERE id=$1',
        [tripId],
      )
    ).rows[0];
    expect(persisted).toEqual({ status: 'FINISHED', end_latitude: 0, end_longitude: 0.001 });
  });

  it('returns the identical persisted result when finish is repeated', async () => {
    const tripId = await start();
    const first = await inject({ method: 'POST', url: `/api/v1/trips/${tripId}/finish` });
    const repeated = await inject({ method: 'POST', url: `/api/v1/trips/${tripId}/finish` });
    expect(repeated.statusCode).toBe(200);
    expect(repeated.json()).toEqual(first.json());
    expect(
      Number(
        (
          await pool.query<{ count: string }>(
            'SELECT count(*) FROM trip_summaries WHERE trip_id=$1',
            [tripId],
          )
        ).rows[0]?.count,
      ),
    ).toBe(1);
    expect(
      Number(
        (
          await pool.query<{ count: string }>('SELECT count(*) FROM trip_stops WHERE trip_id=$1', [
            tripId,
          ])
        ).rows[0]?.count,
      ),
    ).toBe(0);
  });

  it('rolls back all final data and leaves the trip active when persistence fails', async () => {
    const tripId = await start();
    await pool.query(`CREATE OR REPLACE FUNCTION reject_test_finish() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN RAISE EXCEPTION 'forced finish failure'; END $$`);
    await pool.query(`CREATE TRIGGER reject_test_finish BEFORE UPDATE OF status ON trips
      FOR EACH ROW WHEN (NEW.status = 'FINISHED') EXECUTE FUNCTION reject_test_finish()`);
    try {
      const response = await inject({ method: 'POST', url: `/api/v1/trips/${tripId}/finish` });
      expect(response.statusCode).toBe(500);
      expect(
        (await pool.query<{ status: string }>('SELECT status FROM trips WHERE id=$1', [tripId]))
          .rows[0]?.status,
      ).toBe('ACTIVE');
      expect(
        Number(
          (
            await pool.query<{ count: string }>(
              'SELECT count(*) FROM trip_summaries WHERE trip_id=$1',
              [tripId],
            )
          ).rows[0]?.count,
        ),
      ).toBe(0);
    } finally {
      await pool.query('DROP TRIGGER reject_test_finish ON trips');
      await pool.query('DROP FUNCTION reject_test_finish()');
    }
  });

  it('finishes a one-point trip with zero distance and speeds without invented facts', async () => {
    const tripId = await start({ ...initial, speedMps: null, altitudeM: null });
    const response = await inject({ method: 'POST', url: `/api/v1/trips/${tripId}/finish` });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({
      status: 'FINISHED',
      metrics: {
        distanceMeters: 0,
        totalDurationMs: 0,
        movingDurationMs: 0,
        stoppedDurationMs: 0,
        averageSpeedMps: 0,
        maximumSpeedMps: 0,
        stopCount: 0,
      },
      stops: [],
      summary: {
        generator: 'deterministic-v1',
        content:
          'Viagem de Casa até Praia. Distância de 0 m em 0 min. Sem tempo parado registrado.',
      },
    });
  });

  it('returns a stable conflict for a missing trip', async () => {
    const response = await inject({
      method: 'POST',
      url: '/api/v1/trips/ffffffff-ffff-4fff-8fff-ffffffffffff/finish',
    });
    expect(response.statusCode).toBe(409);
    expect(response.json<{ error: { code: string; requestId: string } }>().error).toMatchObject({
      code: 'TRIP_STATE_CONFLICT',
      requestId: expect.any(String) as string,
    });
  });
});
