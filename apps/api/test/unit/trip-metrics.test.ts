import { describe, expect, it } from 'vitest';

import { calculateTripMetrics, type MetricPoint } from '../../src/domain/trips/trip-metrics.js';

const point = (overrides: Partial<MetricPoint> = {}): MetricPoint => ({
  clientPointId: crypto.randomUUID(),
  latitude: 0,
  longitude: 0,
  recordedAt: '2026-08-10T12:00:00.000Z',
  accuracyM: 5,
  speedMps: null,
  altitudeM: null,
  ...overrides,
});

describe('calculateTripMetrics', () => {
  it('returns exact zero values for no points and one point', () => {
    const zero = {
      distanceMeters: 0,
      totalDurationMs: 0,
      movingDurationMs: 0,
      stoppedDurationMs: 0,
      averageSpeedMps: 0,
      maximumSpeedMps: 0,
      stopCount: 0,
    };
    expect(calculateTripMetrics([]).metrics).toEqual(zero);
    expect(calculateTripMetrics([point()]).metrics).toEqual(zero);
  });

  it('calculates deterministic distance, durations and supplied maximum speed', () => {
    const result = calculateTripMetrics(
      [
        point({ clientPointId: '00000000-0000-4000-8000-000000000001', speedMps: 8 }),
        point({
          clientPointId: '00000000-0000-4000-8000-000000000002',
          longitude: 0.001,
          recordedAt: '2026-08-10T12:00:20.000Z',
          speedMps: 7,
        }),
      ],
      { stoppedDurationMs: 5_000, stopCount: 1 },
    );
    expect(result.metrics.distanceMeters).toBeCloseTo(111.195, 3);
    expect(result.metrics.totalDurationMs).toBe(20_000);
    expect(result.metrics.stoppedDurationMs).toBe(5_000);
    expect(result.metrics.movingDurationMs).toBe(15_000);
    expect(result.metrics.averageSpeedMps).toBeCloseTo(7.413, 3);
    expect(result.metrics.maximumSpeedMps).toBe(8);
    expect(result.metrics.stopCount).toBe(1);
  });

  it('uses derived speed when samples omit GPS speed', () => {
    const result = calculateTripMetrics([
      point(),
      point({ longitude: 0.001, recordedAt: '2026-08-10T12:00:20.000Z' }),
    ]);
    expect(result.metrics.maximumSpeedMps).toBeCloseTo(5.56, 2);
  });

  it('keeps stationary GPS jitter and reported walking-speed noise at zero', () => {
    const result = calculateTripMetrics([
      point({
        clientPointId: '00000000-0000-4000-8000-000000000011',
        speedMps: 1.19,
      }),
      point({
        clientPointId: '00000000-0000-4000-8000-000000000012',
        longitude: 0.00004,
        recordedAt: '2026-08-10T12:00:10.000Z',
        speedMps: 1.19,
      }),
      point({
        clientPointId: '00000000-0000-4000-8000-000000000013',
        longitude: -0.00003,
        recordedAt: '2026-08-10T12:00:20.000Z',
        speedMps: 1.19,
      }),
    ]);

    expect(result.metrics.distanceMeters).toBe(0);
    expect(result.metrics.maximumSpeedMps).toBe(0);
    expect(result.metrics.averageSpeedMps).toBe(0);
  });

  it('rejects low-accuracy points and impossible jumps without corrupting metrics', () => {
    const result = calculateTripMetrics([
      point({ clientPointId: '00000000-0000-4000-8000-000000000001' }),
      point({
        clientPointId: '00000000-0000-4000-8000-000000000002',
        longitude: 0.01,
        recordedAt: '2026-08-10T12:00:01.000Z',
      }),
      point({
        clientPointId: '00000000-0000-4000-8000-000000000003',
        longitude: 0.001,
        recordedAt: '2026-08-10T12:00:20.000Z',
        accuracyM: 51,
      }),
    ]);
    expect(result.acceptedPoints.map((item) => item.clientPointId)).toEqual([
      '00000000-0000-4000-8000-000000000001',
    ]);
    expect(result.rejectedPoints).toEqual([
      { clientPointId: '00000000-0000-4000-8000-000000000003', reason: 'LOW_ACCURACY' },
      { clientPointId: '00000000-0000-4000-8000-000000000002', reason: 'IMPLAUSIBLE_SPEED' },
    ]);
    expect(result.metrics.distanceMeters).toBe(0);
    expect(
      Object.values(result.metrics).every((value) => Number.isFinite(value) && value >= 0),
    ).toBe(true);
  });
});
