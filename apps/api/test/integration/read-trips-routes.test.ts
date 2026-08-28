import pg from 'pg';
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
const location = (id: string, recordedAt: string, longitude = 0, speedMps: number | null = 0) => ({
  clientPointId: id,
  latitude: 0,
  longitude,
  recordedAt,
  accuracyM: 5,
  speedMps,
  altitudeM: null,
});

suite('trip history and detail routes', () => {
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

  async function createFinishedTrip(
    id: string,
    startedAt: string,
    withStop = false,
  ): Promise<string> {
    const first = location(id, startedAt, 0, 5);
    const started = await inject({
      method: 'POST',
      url: '/api/v1/trips',
      payload: {
        originLabel: `Origem ${id.at(-1)}`,
        destination: { label: `Destino ${id.at(-1)}`, latitude: 0, longitude: 0.001 },
        firstLocation: first,
      },
    });
    const tripId = started.json<{ tripId: string }>().tripId;
    if (withStop) {
      const base = Date.parse(startedAt);
      await inject({
        method: 'POST',
        url: `/api/v1/trips/${tripId}/locations`,
        payload: {
          locations: [
            location(crypto.randomUUID(), new Date(base + 60_000).toISOString(), 0.001, 5),
            location(crypto.randomUUID(), new Date(base + 120_000).toISOString(), 0.001),
            location(crypto.randomUUID(), new Date(base + 300_000).toISOString(), 0.001),
          ],
        },
      });
    }
    await inject({ method: 'POST', url: `/api/v1/trips/${tripId}/finish` });
    return tripId;
  }

  it('lists newest finished trips with exact card fields and cursor pagination', async () => {
    const olderId = await createFinishedTrip(
      '90000000-0000-4000-8000-000000000001',
      '2026-08-09T10:00:00.000Z',
    );
    const newerId = await createFinishedTrip(
      '90000000-0000-4000-8000-000000000002',
      '2026-08-10T10:00:00.000Z',
    );
    const firstPage = await inject({ method: 'GET', url: '/api/v1/trips?limit=1' });
    expect(firstPage.statusCode).toBe(200);
    const firstBody = firstPage.json<{
      items: Array<Record<string, unknown>>;
      nextCursor: string | null;
    }>();
    expect(firstBody.items).toEqual([
      {
        tripId: newerId,
        originLabel: 'Origem 2',
        destination: { label: 'Destino 2', latitude: 0, longitude: 0.001 },
        startedAt: '2026-08-10T10:00:00.000Z',
        finishedAt: '2026-08-10T10:00:00.000Z',
        metrics: {
          distanceMeters: 0,
          totalDurationMs: 0,
          movingDurationMs: 0,
          stoppedDurationMs: 0,
          averageSpeedMps: 0,
          // A single-point trip has no segment, and since stationary GPS noise is
          // suppressed a reported speed alone no longer raises the maximum.
          maximumSpeedMps: 0,
          stopCount: 0,
        },
      },
    ]);
    expect(typeof firstBody.nextCursor).toBe('string');
    const secondPage = await inject({
      method: 'GET',
      url: `/api/v1/trips?limit=1&cursor=${encodeURIComponent(firstBody.nextCursor ?? '')}`,
    });
    expect(secondPage.statusCode).toBe(200);
    expect(secondPage.json()).toEqual({
      items: [
        {
          tripId: olderId,
          originLabel: 'Origem 1',
          destination: { label: 'Destino 1', latitude: 0, longitude: 0.001 },
          startedAt: '2026-08-09T10:00:00.000Z',
          finishedAt: '2026-08-09T10:00:00.000Z',
          metrics: {
            distanceMeters: 0,
            totalDurationMs: 0,
            movingDurationMs: 0,
            stoppedDurationMs: 0,
            averageSpeedMps: 0,
            maximumSpeedMps: 0,
            stopCount: 0,
          },
        },
      ],
      nextCursor: null,
    });
  });

  it('returns an exact empty history page', async () => {
    const response = await inject({ method: 'GET', url: '/api/v1/trips' });
    expect(response.statusCode).toBe(200);
    expect(response.json()).toEqual({ items: [], nextCursor: null });
  });

  it('returns complete persisted detail sources for map and chronological timeline', async () => {
    const tripId = await createFinishedTrip(
      '90000000-0000-4000-8000-000000000003',
      '2026-08-10T10:00:00.000Z',
      true,
    );
    const response = await inject({ method: 'GET', url: `/api/v1/trips/${tripId}` });
    expect(response.statusCode).toBe(200);
    const body = response.json<{
      tripId: string;
      status: string;
      originLabel: string;
      acceptedPoints: Array<{
        id: string;
        clientPointId: string;
        recordedAt: string;
        latitude: number;
        longitude: number;
        accuracyM: number;
        speedMps: number | null;
        altitudeM: number | null;
      }>;
      stops: Array<{
        id: string;
        sequence: number;
        startedAt: string;
        endedAt: string;
        durationMs: number;
        latitude: number;
        longitude: number;
      }>;
      summary: { generator: string; content: string };
      metrics: Record<string, number>;
    }>();
    expect(body).toMatchObject({
      tripId,
      status: 'FINISHED',
      originLabel: 'Origem 3',
      destination: { label: 'Destino 3', latitude: 0, longitude: 0.001 },
      startedAt: '2026-08-10T10:00:00.000Z',
      finishedAt: '2026-08-10T10:05:00.000Z',
      metrics: {
        distanceMeters: expect.closeTo(111.195, 3) as number,
        totalDurationMs: 300_000,
        movingDurationMs: 60_000,
        stoppedDurationMs: 240_000,
        averageSpeedMps: expect.closeTo(1.85325, 5) as number,
        maximumSpeedMps: 5,
        stopCount: 1,
      },
      summary: {
        generator: 'deterministic-v1',
        content:
          'Viagem de Origem 3 até Destino 3. Distância de 111 m em 5 min. Em movimento por 1 min e parado por 4 min, com 1 parada. Velocidade média de 6,67 km/h e máxima de 18 km/h.',
      },
    });
    expect(body.acceptedPoints.map((item) => item.recordedAt)).toEqual([
      '2026-08-10T10:00:00.000Z',
      '2026-08-10T10:01:00.000Z',
      '2026-08-10T10:02:00.000Z',
      '2026-08-10T10:05:00.000Z',
    ]);
    expect(body.acceptedPoints.map((item) => item.longitude)).toEqual([0, 0.001, 0.001, 0.001]);
    expect(
      body.acceptedPoints.map(({ latitude, accuracyM, speedMps, altitudeM }) => ({
        latitude,
        accuracyM,
        speedMps,
        altitudeM,
      })),
    ).toEqual([
      { latitude: 0, accuracyM: 5, speedMps: 5, altitudeM: null },
      { latitude: 0, accuracyM: 5, speedMps: 5, altitudeM: null },
      { latitude: 0, accuracyM: 5, speedMps: 0, altitudeM: null },
      { latitude: 0, accuracyM: 5, speedMps: 0, altitudeM: null },
    ]);
    expect(
      body.acceptedPoints.every(
        (item) => typeof item.id === 'string' && typeof item.clientPointId === 'string',
      ),
    ).toBe(true);
    expect(body.stops).toEqual([
      {
        id: expect.any(String) as string,
        sequence: 0,
        startedAt: '2026-08-10T10:02:00.000Z',
        endedAt: '2026-08-10T10:05:00.000Z',
        durationMs: 180_000,
        latitude: 0,
        longitude: 0.001,
        kind: 'STOP',
      },
    ]);
  });

  it('returns 404 for missing detail and 400 for an invalid cursor', async () => {
    const missing = await inject({
      method: 'GET',
      url: '/api/v1/trips/ffffffff-ffff-4fff-8fff-ffffffffffff',
    });
    expect(missing.statusCode).toBe(404);
    expect(missing.json<{ error: { code: string } }>().error.code).toBe('TRIP_NOT_FOUND');
    const invalidCursor = await inject({
      method: 'GET',
      url: '/api/v1/trips?cursor=not-a-cursor',
    });
    expect(invalidCursor.statusCode).toBe(400);
    expect(invalidCursor.json<{ error: { code: string } }>().error.code).toBe('VALIDATION_ERROR');
  });
});
