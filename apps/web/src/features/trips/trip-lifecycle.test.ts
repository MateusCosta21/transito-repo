import type { LocationSample } from '@trip/shared';
import { describe, expect, it } from 'vitest';

import { confirmsArrival, confirmsVehicleMovement } from './trip-lifecycle.js';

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
