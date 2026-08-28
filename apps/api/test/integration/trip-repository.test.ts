import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { migrate } from '../../src/infrastructure/database/migrate.js';
import { PostgresTripRepository } from '../../src/infrastructure/repositories/postgres-trip-repository.js';

const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const suite = databaseUrl ? describe : describe.skip;
const userId = '00000000-0000-4000-8000-000000000001';
const location = (id: string, recordedAt: string, longitude = -38.5) => ({
  clientPointId: id,
  latitude: -3.7,
  longitude,
  recordedAt,
  accuracyM: 8,
  speedMps: null,
  altitudeM: null,
});

suite('PostgresTripRepository', () => {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  const repository = new PostgresTripRepository(pool);

  beforeAll(async () => databaseUrl && migrate(databaseUrl));
  beforeEach(async () => pool.query('DELETE FROM trips'));
  afterAll(async () => pool.end());

  it('creates a trip and propagates the one-active-trip constraint', async () => {
    await repository.createTrip({
      userId,
      startedAt: '2026-08-10T10:00:00.000Z',
      firstLocation: location('10000000-0000-4000-8000-000000000001', '2026-08-10T10:00:00.000Z'),
    });
    await expect(
      repository.createTrip({
        userId,
        startedAt: '2026-08-10T11:00:00.000Z',
        firstLocation: location('10000000-0000-4000-8000-000000000002', '2026-08-10T11:00:00.000Z'),
      }),
    ).rejects.toMatchObject({ code: '23505' });
    expect(await repository.findActiveByUserId(userId)).toMatchObject({ status: 'ACTIVE' });
  });

  it('returns points chronologically and deduplicates exact retries', async () => {
    const trip = await repository.createTrip({
      userId,
      startedAt: '2026-08-10T10:00:00.000Z',
      firstLocation: location('20000000-0000-4000-8000-000000000001', '2026-08-10T10:00:00.000Z'),
    });
    const later = location(
      '20000000-0000-4000-8000-000000000002',
      '2026-08-10T10:02:00.000Z',
      -38.49,
    );
    const middle = location(
      '20000000-0000-4000-8000-000000000003',
      '2026-08-10T10:01:00.000Z',
      -38.495,
    );
    expect(await repository.insertLocations(trip.tripId, [later, middle])).toEqual({
      insertedClientPointIds: [later.clientPointId, middle.clientPointId],
      duplicateClientPointIds: [],
      divergentClientPointIds: [],
    });
    expect(await repository.insertLocations(trip.tripId, [middle])).toEqual({
      insertedClientPointIds: [],
      duplicateClientPointIds: [middle.clientPointId],
      divergentClientPointIds: [],
    });
    expect(
      (await repository.getLocations(trip.tripId)).map((point) => point.clientPointId),
    ).toEqual(['20000000-0000-4000-8000-000000000001', middle.clientPointId, later.clientPointId]);
  });

  it('detects a divergent duplicate without mutating the stored point', async () => {
    const initial = location('30000000-0000-4000-8000-000000000001', '2026-08-10T10:00:00.000Z');
    const trip = await repository.createTrip({
      userId,
      startedAt: initial.recordedAt,
      firstLocation: initial,
    });
    const result = await repository.insertLocations(trip.tripId, [{ ...initial, longitude: -39 }]);
    expect(result.divergentClientPointIds).toEqual([initial.clientPointId]);
    expect((await repository.getLocations(trip.tripId))[0]?.longitude).toBeCloseTo(-38.5, 6);
  });

  it('rolls back all writes when a transaction fails', async () => {
    await expect(
      repository.transaction(async (transaction) => {
        await transaction.createTrip({
          userId,
          startedAt: '2026-08-10T10:00:00.000Z',
          firstLocation: location(
            '40000000-0000-4000-8000-000000000001',
            '2026-08-10T10:00:00.000Z',
          ),
        });
        throw new Error('forced rollback');
      }),
    ).rejects.toThrow('forced rollback');
    expect(await repository.findActiveByUserId(userId)).toBeNull();
  });

  it('maps spatial detail and paginates finalized history newest first', async () => {
    const older = await repository.createTrip({
      userId,
      originLabel: 'Casa',
      destination: { label: 'Praia', latitude: -3.71, longitude: -38.49 },
      startedAt: '2026-08-10T10:00:00.000Z',
      firstLocation: location('50000000-0000-4000-8000-000000000001', '2026-08-10T10:00:00.000Z'),
    });
    await repository.saveFinalResult(older.tripId, {
      finishedAt: '2026-08-10T10:10:00.000Z',
      endLocation: { latitude: -3.71, longitude: -38.49 },
      metrics: {
        distanceMeters: 1000,
        totalDurationMs: 600000,
        movingDurationMs: 420000,
        stoppedDurationMs: 180000,
        averageSpeedMps: 2.38,
        maximumSpeedMps: 5,
        stopCount: 1,
      },
      stops: [
        {
          sequence: 0,
          startedAt: '2026-08-10T10:02:00.000Z',
          endedAt: '2026-08-10T10:05:00.000Z',
          durationMs: 180000,
          latitude: -3.7,
          longitude: -38.5,
          kind: 'STOP' as const,
        },
      ],
      summary: { generator: 'deterministic-v1', content: 'Resumo factual.' },
    });
    const newer = await repository.createTrip({
      userId,
      startedAt: '2026-08-10T12:00:00.000Z',
      firstLocation: location('50000000-0000-4000-8000-000000000002', '2026-08-10T12:00:00.000Z'),
    });
    await repository.saveFinalResult(newer.tripId, {
      finishedAt: '2026-08-10T12:01:00.000Z',
      endLocation: { latitude: -3.7, longitude: -38.5 },
      metrics: {
        distanceMeters: 0,
        totalDurationMs: 60000,
        movingDurationMs: 60000,
        stoppedDurationMs: 0,
        averageSpeedMps: 0,
        maximumSpeedMps: 0,
        stopCount: 0,
      },
      stops: [],
      summary: { generator: 'deterministic-v1', content: 'Sem deslocamento.' },
    });
    const firstPage = await repository.listFinished(userId, { limit: 1 });
    const secondPage = await repository.listFinished(userId, {
      limit: 1,
      cursor: firstPage.nextCursor ?? undefined,
    });
    expect(firstPage.items.map((trip) => trip.tripId)).toEqual([newer.tripId]);
    expect(secondPage.items.map((trip) => trip.tripId)).toEqual([older.tripId]);
    expect(await repository.getDetail(older.tripId)).toMatchObject({
      tripId: older.tripId,
      originLabel: 'Casa',
      destination: { label: 'Praia', latitude: -3.71, longitude: -38.49 },
      metrics: { distanceMeters: 1000, stopCount: 1 },
      stops: [{ sequence: 0, latitude: -3.7, longitude: -38.5 }],
      summary: { generator: 'deterministic-v1', content: 'Resumo factual.' },
    });
  });
});
