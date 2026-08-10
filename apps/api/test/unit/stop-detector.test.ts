import { describe, expect, it } from 'vitest';

import { RadiusDurationStopDetector } from '../../src/domain/trips/stop-detector.js';
import type { MetricPoint } from '../../src/domain/trips/trip-metrics.js';

const at = (seconds: number, longitude = 0, speedMps: number | null = 0): MetricPoint => ({
  clientPointId: crypto.randomUUID(),
  latitude: 0,
  longitude,
  recordedAt: new Date(Date.parse('2026-08-10T12:00:00.000Z') + seconds * 1_000).toISOString(),
  accuracyM: 5,
  speedMps,
  altitudeM: null,
});

const detector = new RadiusDurationStopDetector({
  minimumDurationMs: 180_000,
  radiusMeters: 35,
  maximumSpeedMps: 1.5,
});

describe('RadiusDurationStopDetector', () => {
  it('does not classify a 40-second traffic light as a stop', () => {
    expect(detector.detect([at(0), at(40, 0.00001)])).toEqual([]);
  });

  it('classifies three minutes inside the radius with exact bounds and center', () => {
    expect(detector.detect([at(0, 0), at(90, 0.0001), at(180, 0.0002)])).toEqual([
      {
        sequence: 0,
        startedAt: '2026-08-10T12:00:00.000Z',
        endedAt: '2026-08-10T12:03:00.000Z',
        durationMs: 180_000,
        latitude: 0,
        longitude: 0.0001,
      },
    ]);
  });

  it('breaks candidates on radius and explicit speed', () => {
    expect(detector.detect([at(0), at(180, 0.001), at(360, 0.0011)])).toEqual([]);
    expect(detector.detect([at(0), at(90, 0.00001, 2), at(270, 0.00001)])).toEqual([]);
  });

  it('returns multiple stops in chronological order with independent centers', () => {
    const stops = detector.detect([
      at(0, 0),
      at(180, 0.0001),
      at(181, 0.002, 20),
      at(240, 0.003),
      at(420, 0.0032),
    ]);
    expect(stops.map(({ sequence, durationMs }) => ({ sequence, durationMs }))).toEqual([
      { sequence: 0, durationMs: 180_000 },
      { sequence: 1, durationMs: 180_000 },
    ]);
    expect(stops.map(({ longitude }) => longitude)).toEqual([0.00005, 0.0031]);
    expect(stops.map(({ startedAt, endedAt }) => ({ startedAt, endedAt }))).toEqual([
      { startedAt: '2026-08-10T12:00:00.000Z', endedAt: '2026-08-10T12:03:00.000Z' },
      { startedAt: '2026-08-10T12:04:00.000Z', endedAt: '2026-08-10T12:07:00.000Z' },
    ]);
  });
});
