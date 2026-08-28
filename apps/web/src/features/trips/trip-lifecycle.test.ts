import type { LocationSample } from '@trip/shared';
import { describe, expect, it } from 'vitest';

import {
  STALE_TRIP_SILENCE_MS,
  confirmsArrival,
  confirmsVehicleMovement,
  isStaleTrip,
} from './trip-lifecycle.js';

const point = (
  longitude: number,
  seconds: number,
  speedMps: number | null = null,
): LocationSample => ({
  clientPointId: crypto.randomUUID(),
  latitude: 0,
  longitude,
  recordedAt: new Date(Date.UTC(2026, 7, 11, 12, 0, seconds)).toISOString(),
  accuracyM: 5,
  speedMps,
  altitudeM: null,
});

describe('native trip lifecycle', () => {
  it('does not start for stationary jitter or a false 4.3 km/h sensor reading', () => {
    expect(confirmsVehicleMovement(point(0, 0, 1.19), point(0.00004, 10, 1.19))).toBe(false);
  });

  it('starts after coherent vehicle displacement', () => {
    expect(confirmsVehicleMovement(point(0, 0), point(0.0003, 10))).toBe(true);
  });

  it('finishes only for a precise low-speed point within 60 metres', () => {
    const destination = { latitude: 0, longitude: 0 };
    expect(confirmsArrival(point(0.0003, 10, 1), destination)).toBe(true);
    expect(confirmsArrival(point(0.001, 10, 1), destination)).toBe(false);
    expect(confirmsArrival(point(0.0003, 10, 8), destination)).toBe(false);
    expect(confirmsArrival({ ...point(0.0003, 10, 1), accuracyM: 31 }, destination)).toBe(false);
  });
});

describe('isStaleTrip', () => {
  const now = Date.parse('2026-08-26T12:00:00.000Z');
  const trip = (startedAt: string, points: string[]) => ({
    startedAt,
    acceptedPoints: points.map((recordedAt) => ({ recordedAt })),
  });

  it('treats a trip still receiving points as live', () => {
    expect(isStaleTrip(trip('2026-08-26T09:00:00.000Z', ['2026-08-26T11:59:50.000Z']), now)).toBe(
      false,
    );
  });

  it('treats a just-started trip without points as live', () => {
    expect(isStaleTrip(trip('2026-08-26T11:59:00.000Z', []), now)).toBe(false);
  });

  it('flags a trip whose last point is older than the silence budget', () => {
    const lastPoint = new Date(now - STALE_TRIP_SILENCE_MS - 1_000).toISOString();
    expect(isStaleTrip(trip('2026-08-26T05:00:00.000Z', [lastPoint]), now)).toBe(true);
  });

  it('flags a trip left open for days with no point at all', () => {
    expect(isStaleTrip(trip('2026-08-12T20:17:05.172Z', []), now)).toBe(true);
  });
});
