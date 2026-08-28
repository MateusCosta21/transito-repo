import pg from 'pg';
import { PassThrough } from 'node:stream';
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
  clientPointId: '70000000-0000-4000-8000-000000000001',
  latitude: 0,
  longitude: 0,
  recordedAt: '2026-08-10T10:00:00.000Z',
  accuracyM: 5,
  speedMps: null,
  altitudeM: null,
};
const sample = (id: string, seconds: number, longitude: number) => ({
  ...initial,
  clientPointId: id,
  longitude,
  recordedAt: new Date(Date.parse(initial.recordedAt) + seconds * 1000).toISOString(),
});

suite('location ingestion route', () => {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  let app: Awaited<ReturnType<typeof buildApp>>;
  let account: TestAccount;
  const inject = authenticatedInject(
    () => app,
    () => account,
  );
  let tripId: string;

  beforeAll(async () => {
    if (databaseUrl) await migrate(databaseUrl);
    app = await buildApp({
      config: testConfig,
      database: pool,
      tripRepository: new PostgresTripRepository(pool),
    });
    account = await registerAccount(app);
  });
  beforeEach(async () => {
    await pool.query('DELETE FROM trips');
    const started = await inject({
      method: 'POST',
      url: '/api/v1/trips',
      payload: { firstLocation: initial },
    });
    tripId = started.json<{ tripId: string }>().tripId;
  });
  afterAll(async () => {
    await pool.query('DELETE FROM trips');
    await app.close();
    await pool.end();
  });

  it('persists plausible points, rejects an outlier and returns exact snapshot values', async () => {
    const accepted = sample('70000000-0000-4000-8000-000000000002', 20, 0.001);
    const rejected = sample('70000000-0000-4000-8000-000000000003', 21, 0.1);
    const response = await inject({
      method: 'POST',
      url: `/api/v1/trips/${tripId}/locations`,
      payload: { locations: [accepted, rejected] },
    });
    expect(response.statusCode).toBe(200);
    const body = response.json<{
      acceptedClientPointIds: string[];
      rejectedClientPointIds: string[];
      snapshot: {
        tripId: string;
        status: string;
        metrics: { distanceMeters: number; totalDurationMs: number };
        acceptedPoints: Array<{ clientPointId: string }>;
      };
    }>();
    expect(body).toMatchObject({
      acceptedClientPointIds: [accepted.clientPointId],
      rejectedClientPointIds: [rejected.clientPointId],
      snapshot: {
        tripId,
        status: 'ACTIVE',
        metrics: { totalDurationMs: 20_000 },
        acceptedPoints: [
          { clientPointId: initial.clientPointId },
          { clientPointId: accepted.clientPointId },
        ],
      },
    });
    expect(body.snapshot.metrics.distanceMeters).toBeCloseTo(111.195, 3);
    expect(
      Number(
        (await pool.query<{ count: string }>('SELECT count(*) FROM trip_locations')).rows[0]?.count,
      ),
    ).toBe(2);
  });

  it('logs exact structured reasons for speed and low-accuracy rejection without coordinates', async () => {
    const stream = new PassThrough();
    let output = '';
    stream.on('data', (chunk: Buffer) => {
      output += chunk.toString();
    });
    const loggerApp = await buildApp({
      config: { ...testConfig, NODE_ENV: 'development' },
      database: pool,
      tripRepository: new PostgresTripRepository(pool),
      loggerStream: stream,
    });
    const accepted = sample('70000000-0000-4000-8000-000000000012', 20, 0.001);
    const speedOutlier = sample('70000000-0000-4000-8000-000000000013', 21, 0.1);
    const lowAccuracy = {
      ...sample('70000000-0000-4000-8000-000000000014', 22, 0.0011),
      accuracyM: 51,
    };

    expect(
      (
        await loggerApp.inject({
          method: 'POST',
          url: `/api/v1/trips/${tripId}/locations`,
          headers: account.headers,
          payload: { locations: [accepted, speedOutlier] },
        })
      ).statusCode,
    ).toBe(200);
    expect(
      (
        await loggerApp.inject({
          method: 'POST',
          url: `/api/v1/trips/${tripId}/locations`,
          headers: account.headers,
          payload: { locations: [lowAccuracy] },
        })
      ).statusCode,
    ).toBe(400);
    await loggerApp.close();

    const rejectionLogs = output
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line) as Record<string, unknown>)
      .filter((entry) => entry.event === 'location_rejected');
    expect(rejectionLogs).toEqual([
      expect.objectContaining({
        tripId,
        clientPointId: speedOutlier.clientPointId,
        event: 'location_rejected',
        reason: 'IMPLAUSIBLE_SPEED',
      }),
      expect.objectContaining({
        tripId,
        clientPointId: lowAccuracy.clientPointId,
        event: 'location_rejected',
        reason: 'LOW_ACCURACY',
      }),
    ]);
    expect(
      rejectionLogs.every(
        (entry) => !('latitude' in entry) && !('longitude' in entry) && !('locations' in entry),
      ),
    ).toBe(true);
    expect(
      Number(
        (await pool.query<{ count: string }>('SELECT count(*) FROM trip_locations')).rows[0]?.count,
      ),
    ).toBe(2);
  });

  it('treats an identical replay as success without another row', async () => {
    const next = sample('70000000-0000-4000-8000-000000000004', 20, 0.001);
    await inject({
      method: 'POST',
      url: `/api/v1/trips/${tripId}/locations`,
      payload: { locations: [next] },
    });
    const replay = await inject({
      method: 'POST',
      url: `/api/v1/trips/${tripId}/locations`,
      payload: { locations: [next] },
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toMatchObject({
      acceptedClientPointIds: [next.clientPointId],
      rejectedClientPointIds: [],
    });
    expect(
      Number(
        (await pool.query<{ count: string }>('SELECT count(*) FROM trip_locations')).rows[0]?.count,
      ),
    ).toBe(2);
  });

  it('accepts a replay whose timestamp is the same instant written differently', async () => {
    // The Android uploader and the WebView serialise the same fix from different runtimes.
    const replay = await inject({
      method: 'POST',
      url: `/api/v1/trips/${tripId}/locations`,
      payload: { locations: [{ ...initial, recordedAt: '2026-08-10T07:00:00.000-03:00' }] },
    });
    expect(replay.statusCode).toBe(200);
    expect(replay.json()).toMatchObject({
      acceptedClientPointIds: [initial.clientPointId],
      rejectedClientPointIds: [],
    });
    expect(
      Number(
        (await pool.query<{ count: string }>('SELECT count(*) FROM trip_locations')).rows[0]?.count,
      ),
    ).toBe(1);
  });

  it.each([
    ['divergent duplicate', [{ ...initial, longitude: 0.001 }]],
    ['out-of-order point', [sample('70000000-0000-4000-8000-000000000005', -1, 0.001)]],
  ])('rejects %s with 409 and no mutation', async (_name, locations) => {
    const response = await inject({
      method: 'POST',
      url: `/api/v1/trips/${tripId}/locations`,
      payload: { locations },
    });
    expect(response.statusCode).toBe(409);
    expect(response.json<{ error: { code: string } }>().error.code).toBe('TRIP_STATE_CONFLICT');
    expect(
      Number(
        (await pool.query<{ count: string }>('SELECT count(*) FROM trip_locations')).rows[0]?.count,
      ),
    ).toBe(1);
  });

  it('returns stable conflict for finished and missing trips', async () => {
    await pool.query(
      "UPDATE trips SET status='FINISHED', finished_at=started_at, end_location=start_location WHERE id=$1",
      [tripId],
    );
    for (const id of [tripId, 'ffffffff-ffff-4fff-8fff-ffffffffffff']) {
      const response = await inject({
        method: 'POST',
        url: `/api/v1/trips/${id}/locations`,
        payload: { locations: [sample(crypto.randomUUID(), 20, 0.001)] },
      });
      expect(response.statusCode).toBe(409);
      expect(response.json<{ error: { code: string } }>().error.code).toBe('TRIP_STATE_CONFLICT');
    }
  });

  it('returns 413 for an oversized batch and 400 for invalid coordinates without mutation', async () => {
    const oversized = Array.from({ length: 101 }, (_, index) =>
      sample(crypto.randomUUID(), index + 1, index / 100_000),
    );
    const tooLarge = await inject({
      method: 'POST',
      url: `/api/v1/trips/${tripId}/locations`,
      payload: { locations: oversized },
    });
    const invalid = await inject({
      method: 'POST',
      url: `/api/v1/trips/${tripId}/locations`,
      payload: { locations: [{ ...sample(crypto.randomUUID(), 20, 0.001), latitude: 91 }] },
    });
    expect(tooLarge.statusCode).toBe(413);
    expect(tooLarge.json<{ error: { code: string } }>().error.code).toBe(
      'LOCATION_BATCH_TOO_LARGE',
    );
    expect(invalid.statusCode).toBe(400);
    expect(invalid.json<{ error: { code: string } }>().error.code).toBe('LOCATION_INVALID');
    expect(
      Number(
        (await pool.query<{ count: string }>('SELECT count(*) FROM trip_locations')).rows[0]?.count,
      ),
    ).toBe(1);
  });
});
