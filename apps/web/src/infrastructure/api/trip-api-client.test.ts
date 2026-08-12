import type { LocationSample, TripSnapshot } from '@trip/shared';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError, TripApiClient } from './trip-api-client.js';

const point: LocationSample = {
  clientPointId: '00000000-0000-4000-8000-000000000001',
  latitude: -3.7319,
  longitude: -38.5267,
  recordedAt: '2026-08-10T12:00:00.000Z',
  accuracyM: 8,
  speedMps: 4,
  altitudeM: null,
};

const snapshot: TripSnapshot = {
  tripId: '10000000-0000-4000-8000-000000000001',
  status: 'ACTIVE',
  startedAt: point.recordedAt,
  finishedAt: null,
  metrics: {
    distanceMeters: 0,
    totalDurationMs: 0,
    movingDurationMs: 0,
    stoppedDurationMs: 0,
    averageSpeedMps: 0,
    maximumSpeedMps: 4,
    stopCount: 0,
  },
  acceptedPoints: [{ ...point, id: '1' }],
};

afterEach(() => vi.restoreAllMocks());

describe('TripApiClient', () => {
  it('sends the exact start payload and parses the trip snapshot', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(JSON.stringify(snapshot), {
        status: 201,
        headers: { 'content-type': 'application/json' },
      }),
    );
    const client = new TripApiClient('/api/v1', fetcher);
    const payload = {
      destination: {
        latitude: point.latitude,
        longitude: point.longitude,
        label: 'Praia do Futuro',
      },
      firstLocation: point,
    };

    await expect(client.startTrip(payload)).resolves.toEqual(snapshot);
    expect(fetcher).toHaveBeenCalledWith(
      '/api/v1/trips',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify(payload),
      }),
    );
  });

  it('maps an empty active response to null', async () => {
    const client = new TripApiClient(
      '/api/v1',
      vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 })),
    );
    await expect(client.getActiveTrip()).resolves.toBeNull();
  });

  it('propagates abort and preserves the request signal', async () => {
    const controller = new AbortController();
    const fetcher = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new DOMException('Aborted', 'AbortError'));
    const client = new TripApiClient('/api/v1', fetcher);
    await expect(client.listTrips(undefined, 20, controller.signal)).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(fetcher).toHaveBeenCalledWith(
      '/api/v1/trips?limit=20',
      expect.objectContaining({ signal: controller.signal }),
    );
  });

  it('returns stable server error fields', async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(
      new Response(
        JSON.stringify({
          error: {
            code: 'TRIP_STATE_CONFLICT',
            message: 'Já existe uma viagem ativa.',
            requestId: 'req-7',
          },
        }),
        { status: 409, headers: { 'content-type': 'application/json' } },
      ),
    );
    const client = new TripApiClient('/api/v1', fetcher);
    await expect(client.finishTrip(snapshot.tripId)).rejects.toEqual(
      new ApiError(409, 'TRIP_STATE_CONFLICT', 'Já existe uma viagem ativa.', 'req-7'),
    );
    expect(fetcher).toHaveBeenCalledWith(
      `/api/v1/trips/${snapshot.tripId}/finish`,
      expect.objectContaining({
        method: 'POST',
        body: '{}',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      }),
    );
  });

  it('rejects malformed success payloads', async () => {
    const client = new TripApiClient(
      '/api/v1',
      vi.fn<typeof fetch>().mockResolvedValue(
        new Response(JSON.stringify({ status: 'invented' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        }),
      ),
    );
    await expect(client.getActiveTrip()).rejects.toMatchObject({ code: 'DEPENDENCY_UNAVAILABLE' });
  });
});
