import { describe, expect, it } from 'vitest';
import type { TripHistoryItem } from '@trip/shared';

import { hasCoordinates, matchDestinations, pastDestinations } from './destination-history.js';

const trip = (label: string | undefined, coords?: { latitude: number; longitude: number }) =>
  ({
    tripId: `10000000-0000-4000-8000-${label?.length.toString().padStart(12, '0') ?? '000000000000'}`,
    originLabel: null,
    destination: label ? { label, ...(coords ?? {}) } : null,
    startedAt: '2026-08-26T12:00:00.000Z',
    finishedAt: '2026-08-26T12:30:00.000Z',
    metrics: {
      distanceMeters: 0,
      totalDurationMs: 0,
      movingDurationMs: 0,
      stoppedDurationMs: 0,
      averageSpeedMps: 0,
      maximumSpeedMps: 0,
      stopCount: 0,
    },
  }) as TripHistoryItem;

describe('pastDestinations', () => {
  it('keeps the newest of each place and drops repeats', () => {
    const found = pastDestinations([
      trip('Livreiro edesio 259', { latitude: -3.7, longitude: -38.5 }),
      trip('Livreiro edesio 259'),
      trip('Olegario memoria 2495', { latitude: -3.8, longitude: -38.4 }),
    ]);

    expect(found.map((item) => item.label)).toEqual([
      'Livreiro edesio 259',
      'Olegario memoria 2495',
    ]);
    expect(found[0]?.latitude).toBe(-3.7);
  });

  it('treats the same place spelled with and without accents as one', () => {
    const found = pastDestinations([trip('Olegário Memória'), trip('Olegario memoria')]);

    expect(found).toHaveLength(1);
  });

  it('ignores trips with no destination at all', () => {
    expect(pastDestinations([trip(undefined), trip('   ')])).toEqual([]);
  });
});

describe('matchDestinations', () => {
  const visited = pastDestinations([
    trip('Olegario memoria 2495', { latitude: -3.8, longitude: -38.4 }),
    trip('Livreiro edesio 259', { latitude: -3.7, longitude: -38.5 }),
    trip('Av. Beira Mar, 3200 - Meireles', { latitude: -3.72, longitude: -38.49 }),
  ]);

  it('completes from the first letters, which is what a geocoder cannot do', () => {
    expect(matchDestinations(visited, 'oleg').map((item) => item.label)).toEqual([
      'Olegario memoria 2495',
    ]);
  });

  it('matches regardless of accents and case', () => {
    expect(matchDestinations(visited, 'OLEGÁRIO')).toHaveLength(1);
    expect(matchDestinations(visited, 'beira')).toHaveLength(1);
  });

  it('matches anywhere in the label, not only at the start', () => {
    expect(matchDestinations(visited, 'meireles')).toHaveLength(1);
    expect(matchDestinations(visited, '259')).toHaveLength(1);
  });

  it('offers nothing for an empty query or an unknown place', () => {
    expect(matchDestinations(visited, '   ')).toEqual([]);
    expect(matchDestinations(visited, 'lisboa')).toEqual([]);
  });

  it('caps how many it offers', () => {
    const many = pastDestinations(
      Array.from({ length: 12 }, (_, index) => trip(`Rua Teste ${index}`)),
    );

    expect(matchDestinations(many, 'teste')).toHaveLength(5);
  });
});

describe('hasCoordinates', () => {
  it('separates a remembered place that can skip geocoding from one that cannot', () => {
    expect(hasCoordinates({ label: 'a', latitude: -3.7, longitude: -38.5 })).toBe(true);
    expect(hasCoordinates({ label: 'a', latitude: Number.NaN, longitude: Number.NaN })).toBe(false);
  });
});
