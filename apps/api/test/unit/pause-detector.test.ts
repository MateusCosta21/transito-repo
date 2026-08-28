import { describe, expect, it } from 'vitest';

import { MINIMUM_PAUSE_MS, detectPauses } from '../../src/domain/trips/pause-detector.js';
import type { MetricPoint } from '../../src/domain/trips/trip-metrics.js';

const KM_PER_DEGREE = (2 * Math.PI * 6371.0088) / 360;
const at = (seconds: number, km: number): MetricPoint => ({
  clientPointId: `00000000-0000-4000-8000-${String(seconds).padStart(12, '0')}`,
  latitude: 0,
  longitude: km / KM_PER_DEGREE,
  recordedAt: new Date(Date.parse('2026-08-26T12:00:00.000Z') + seconds * 1_000).toISOString(),
  accuracyM: 5,
});

describe('detectPauses', () => {
  it('finds a wait far shorter than a mapped stop', () => {
    // 70 seconds at a light: below the stop detector's three-minute floor.
    const pauses = detectPauses([at(0, 0), at(60, 0.5), at(130, 0.5005), at(200, 1)]);

    expect(pauses).toHaveLength(1);
    expect(pauses[0]?.durationMs).toBe(70_000);
    expect(pauses[0]?.startedAt).toBe(at(60, 0).recordedAt);
  });

  it('ignores a hesitation too brief to have cost anything', () => {
    expect(detectPauses([at(0, 0), at(60, 0.5), at(80, 0.5002), at(140, 1)])).toEqual([]);
  });

  it('separates two waits instead of merging them across the movement between', () => {
    const pauses = detectPauses([
      at(0, 0),
      at(60, 0.5), // rodando
      at(180, 0.5005), // parado 120 s
      at(240, 1), // rodando
      at(360, 1.0005), // parado 120 s
      at(420, 1.5),
    ]);

    expect(pauses.map((pause) => pause.durationMs)).toEqual([120_000, 120_000]);
  });

  it('closes a pause that runs to the end of the track', () => {
    const pauses = detectPauses([at(0, 0), at(60, 0.5), at(180, 0.5005)]);

    expect(pauses).toHaveLength(1);
    expect(pauses[0]?.endedAt).toBe(at(180, 0).recordedAt);
  });

  it('records where the vehicle waited', () => {
    const pauses = detectPauses([at(0, 0), at(60, 2), at(180, 2.0005), at(240, 3)]);

    expect(pauses[0]?.longitude).toBeCloseTo(2 / KM_PER_DEGREE, 9);
    expect(pauses[0]?.latitude).toBe(0);
  });

  it('reports nothing for a drive that never stopped', () => {
    expect(detectPauses([at(0, 0), at(60, 1), at(120, 2), at(180, 3)])).toEqual([]);
    expect(MINIMUM_PAUSE_MS).toBe(45_000);
  });
});
