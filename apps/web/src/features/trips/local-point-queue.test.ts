import 'fake-indexeddb/auto';

import type { LocationSample, RecordLocationsResponse, TripSnapshot } from '@trip/shared';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { ApiError, type TripApi } from '../../infrastructure/api/trip-api-client.js';
import { LocalPointQueue } from './local-point-queue.js';

const tripId = '10000000-0000-4000-8000-000000000001';
const sample = (id: string, second: number): LocationSample => ({
  clientPointId: id,
  latitude: -3.73,
  longitude: -38.52,
  recordedAt: `2026-08-10T12:00:${String(second).padStart(2, '0')}.000Z`,
  accuracyM: 7,
});
const snapshot: TripSnapshot = {
  tripId,
  status: 'ACTIVE',
  startedAt: '2026-08-10T12:00:00.000Z',
  finishedAt: null,
  metrics: {
    distanceMeters: 0,
    totalDurationMs: 0,
    movingDurationMs: 0,
    stoppedDurationMs: 0,
    averageSpeedMps: 0,
    maximumSpeedMps: 0,
    stopCount: 0,
  },
  acceptedPoints: [],
};

beforeEach(async () => {
  await new Promise<void>((resolve) => {
    const request = indexedDB.deleteDatabase('trip-point-queue-test');
    request.onsuccess = () => resolve();
    request.onerror = () => resolve();
    request.onblocked = () => resolve();
  });
});

describe('LocalPointQueue', () => {
  it('survives re-instantiation and keeps one copy per client ID', async () => {
    const first = new LocalPointQueue('trip-point-queue-test');
    await first.enqueue(tripId, sample('00000000-0000-4000-8000-000000000001', 10));
    await first.enqueue(tripId, sample('00000000-0000-4000-8000-000000000001', 10));
    const second = new LocalPointQueue('trip-point-queue-test');
    await expect(second.list(tripId)).resolves.toEqual([
      sample('00000000-0000-4000-8000-000000000001', 10),
    ]);
  });

  it('flushes in timestamp order and removes accepted and rejected acknowledgements only', async () => {
    const queue = new LocalPointQueue('trip-point-queue-test');
    const early = sample('00000000-0000-4000-8000-000000000001', 10);
    const late = sample('00000000-0000-4000-8000-000000000002', 20);
    const pending = sample('00000000-0000-4000-8000-000000000003', 30);
    await queue.enqueue(tripId, late);
    await queue.enqueue(tripId, early);
    await queue.enqueue(tripId, pending);
    const recordLocations = vi.fn().mockResolvedValue({
      acceptedClientPointIds: [early.clientPointId],
      rejectedClientPointIds: [late.clientPointId],
      snapshot,
    } satisfies RecordLocationsResponse);
    const result = await queue.flush(tripId, { recordLocations } as unknown as TripApi, 2);
    expect(recordLocations).toHaveBeenCalledWith(tripId, [early, late]);
    expect(result).toEqual({ status: 'flushed', acknowledged: 2, pending: 1 });
    await expect(queue.list(tripId)).resolves.toEqual([pending]);
  });

  it('keeps the batch intact after a transient error so retry does not duplicate', async () => {
    const queue = new LocalPointQueue('trip-point-queue-test');
    const point = sample('00000000-0000-4000-8000-000000000001', 10);
    await queue.enqueue(tripId, point);
    const recordLocations = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce({
        acceptedClientPointIds: [point.clientPointId],
        rejectedClientPointIds: [],
        snapshot: {},
      });
    await expect(queue.flush(tripId, { recordLocations } as unknown as TripApi)).resolves.toEqual({
      status: 'offline',
      acknowledged: 0,
      pending: 1,
    });
    await expect(queue.flush(tripId, { recordLocations } as unknown as TripApi)).resolves.toEqual({
      status: 'flushed',
      acknowledged: 1,
      pending: 0,
    });
    expect(recordLocations).toHaveBeenNthCalledWith(1, tripId, [point]);
    expect(recordLocations).toHaveBeenNthCalledWith(2, tripId, [point]);
  });

  it('drops the whole queue when the conflicting trip is no longer active', async () => {
    const queue = new LocalPointQueue('trip-point-queue-test');
    await queue.enqueue(tripId, sample('00000000-0000-4000-8000-000000000001', 10));
    await queue.enqueue(tripId, sample('00000000-0000-4000-8000-000000000002', 20));
    const api = {
      recordLocations: vi
        .fn()
        .mockRejectedValue(new ApiError(409, 'TRIP_STATE_CONFLICT', 'finalizada')),
      getActiveTrip: vi.fn().mockResolvedValue(null),
    } as unknown as TripApi;
    await expect(queue.flush(tripId, api)).resolves.toEqual({
      status: 'conflict',
      acknowledged: 0,
      pending: 0,
    });
    await expect(queue.list(tripId)).resolves.toEqual([]);
  });

  it('drops only the points the active trip already moved past so the queue drains', async () => {
    const queue = new LocalPointQueue('trip-point-queue-test');
    const stranded = sample('00000000-0000-4000-8000-000000000001', 10);
    const usable = sample('00000000-0000-4000-8000-000000000002', 40);
    await queue.enqueue(tripId, stranded);
    await queue.enqueue(tripId, usable);
    const recordLocations = vi
      .fn()
      .mockRejectedValueOnce(new ApiError(409, 'TRIP_STATE_CONFLICT', 'ordem inválida'))
      .mockResolvedValue({
        acceptedClientPointIds: [usable.clientPointId],
        rejectedClientPointIds: [],
        snapshot,
      } satisfies RecordLocationsResponse);
    const api = {
      recordLocations,
      getActiveTrip: vi.fn().mockResolvedValue({
        ...snapshot,
        acceptedPoints: [{ ...sample('00000000-0000-4000-8000-000000000009', 30), id: '9' }],
      }),
    } as unknown as TripApi;

    await expect(queue.flush(tripId, api)).resolves.toEqual({
      status: 'conflict',
      acknowledged: 0,
      pending: 1,
    });
    await expect(queue.list(tripId)).resolves.toEqual([usable]);
    await expect(queue.flush(tripId, api)).resolves.toEqual({
      status: 'flushed',
      acknowledged: 1,
      pending: 0,
    });
    expect(recordLocations).toHaveBeenNthCalledWith(2, tripId, [usable]);
  });

  it('discards the conflicting head when nothing else explains the rejection', async () => {
    const queue = new LocalPointQueue('trip-point-queue-test');
    const head = sample('00000000-0000-4000-8000-000000000001', 10);
    const rest = sample('00000000-0000-4000-8000-000000000002', 20);
    await queue.enqueue(tripId, head);
    await queue.enqueue(tripId, rest);
    const api = {
      recordLocations: vi
        .fn()
        .mockRejectedValue(new ApiError(409, 'TRIP_STATE_CONFLICT', 'dados divergentes')),
      getActiveTrip: vi.fn().mockResolvedValue(snapshot),
    } as unknown as TripApi;

    await expect(queue.flush(tripId, api)).resolves.toEqual({
      status: 'conflict',
      acknowledged: 0,
      pending: 1,
    });
    await expect(queue.list(tripId)).resolves.toEqual([rest]);
  });
});
