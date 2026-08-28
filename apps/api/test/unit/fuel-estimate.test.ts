import { describe, expect, it } from 'vitest';

import { estimateFuel, type VehicleProfile } from '../../src/domain/trips/fuel-estimate.js';
import { classifySegments, idleDurationMs } from '../../src/domain/trips/segments.js';
import type { MetricPoint } from '../../src/domain/trips/trip-metrics.js';

const profile: VehicleProfile = {
  urbanKmPerLiter: 10,
  highwayKmPerLiter: 20,
  idleLitersPerHour: 1,
  fuelPricePerLiter: 6,
};

// A track along the equator converts cleanly from degrees to kilometres, which keeps the
// expected litres exact. Derived from the same earth radius the haversine uses, so the
// two cannot drift apart.
const KM_PER_DEGREE = (2 * Math.PI * 6371.0088) / 360;

const point = (seconds: number, longitudeDegrees: number): MetricPoint => ({
  clientPointId: `00000000-0000-4000-8000-${String(seconds).padStart(12, '0')}`,
  latitude: 0,
  longitude: longitudeDegrees,
  recordedAt: new Date(Date.parse('2026-08-26T12:00:00.000Z') + seconds * 1_000).toISOString(),
  accuracyM: 5,
});

/** Longitude offset that covers `km` at the equator. */
const east = (km: number) => km / KM_PER_DEGREE;

describe('estimateFuel', () => {
  it('charges an urban stretch at the urban rate', () => {
    // 5 km in 600 s = 8.33 m/s: above idle, below the highway threshold.
    const result = estimateFuel([point(0, 0), point(600, east(5))], profile);

    expect(result.urbanLiters).toBeCloseTo(0.5, 6);
    expect(result.highwayLiters).toBe(0);
    expect(result.idleLiters).toBe(0);
    expect(result.liters).toBeCloseTo(0.5, 6);
    expect(result.cost).toBeCloseTo(3, 6);
  });

  it('charges a highway stretch at the highway rate', () => {
    // 20 km in 720 s = 27.8 m/s.
    const result = estimateFuel([point(0, 0), point(720, east(20))], profile);

    expect(result.highwayLiters).toBeCloseTo(1, 6);
    expect(result.urbanLiters).toBe(0);
    expect(result.liters).toBeCloseTo(1, 6);
  });

  it('burns fuel while standing still and covers no distance for it', () => {
    // 3 m in 600 s = 0.005 m/s: GPS jitter at a red light, not travel.
    const result = estimateFuel([point(0, 0), point(600, east(0.003))], profile);

    expect(result.idleDurationMs).toBe(600_000);
    expect(result.idleLiters).toBeCloseTo(1 / 6, 6);
    expect(result.urbanLiters).toBe(0);
    expect(result.highwayLiters).toBe(0);
  });

  it('adds up a mixed trip segment by segment', () => {
    const result = estimateFuel(
      [
        point(0, 0),
        point(600, east(5)), // urban: 0.5 L
        point(1200, east(5.003)), // idle 600 s: 1/6 L
        point(1920, east(25.003)), // highway 20 km: 1 L
      ],
      profile,
    );

    expect(result.urbanLiters).toBeCloseTo(0.5, 6);
    expect(result.idleLiters).toBeCloseTo(1 / 6, 6);
    expect(result.highwayLiters).toBeCloseTo(1, 6);
    expect(result.liters).toBeCloseTo(0.5 + 1 / 6 + 1, 6);
    expect(result.cost).toBeCloseTo((0.5 + 1 / 6 + 1) * 6, 6);
  });

  it('sorts unordered points and ignores non-advancing timestamps', () => {
    const ordered = estimateFuel([point(0, 0), point(600, east(5))], profile);
    const shuffled = estimateFuel([point(600, east(5)), point(0, 0)], profile);

    expect(shuffled.liters).toBeCloseTo(ordered.liters, 9);
    expect(estimateFuel([point(0, 0), point(0, east(5))], profile).liters).toBe(0);
  });

  it('reports nothing for a trip with fewer than two points', () => {
    expect(estimateFuel([], profile).liters).toBe(0);
    expect(estimateFuel([point(0, 0)], profile).cost).toBe(0);
  });

  it('keeps the price it was given so a later price change cannot rewrite it', () => {
    const result = estimateFuel([point(0, 0), point(600, east(5))], profile);

    expect(result.fuelPricePerLiter).toBe(6);
  });
});

describe('classifySegments and idleDurationMs', () => {
  it('counts every stationary stretch, however short', () => {
    // Two 40-second waits: far below the stop detector's three-minute floor, and together
    // a fifth of the trip.
    const track = [
      point(0, 0),
      point(40, east(0.002)), // parado
      point(340, east(2.5)), // rodando
      point(380, east(2.502)), // parado
      point(680, east(5)), // rodando
    ];

    const segments = classifySegments(track);

    expect(segments.map((segment) => segment.kind)).toEqual(['idle', 'urban', 'idle', 'urban']);
    expect(idleDurationMs(segments)).toBe(80_000);
  });

  it('agrees with the litres the same track was charged', () => {
    const track = [point(0, 0), point(600, east(0.003)), point(1200, east(5))];

    const estimate = estimateFuel(track, profile);

    expect(estimate.idleDurationMs).toBe(idleDurationMs(classifySegments(track)));
  });
});
