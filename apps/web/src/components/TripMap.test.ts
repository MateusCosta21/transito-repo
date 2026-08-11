import type { TripSnapshot } from '@trip/shared';
import { describe, expect, it } from 'vitest';

import { acceptedPointPath } from './TripMap.js';

describe('acceptedPointPath', () => {
  it('maps only persisted accepted points in server order', () => {
    const points: TripSnapshot['acceptedPoints'] = [
      {
        id: '2',
        clientPointId: '00000000-0000-4000-8000-000000000002',
        latitude: -3.72,
        longitude: -38.51,
        recordedAt: '2026-08-10T12:00:10.000Z',
        accuracyM: 8,
      },
      {
        id: '3',
        clientPointId: '00000000-0000-4000-8000-000000000003',
        latitude: -3.71,
        longitude: -38.5,
        recordedAt: '2026-08-10T12:00:20.000Z',
        accuracyM: 7,
      },
    ];
    expect(acceptedPointPath(points)).toEqual([
      [-3.72, -38.51],
      [-3.71, -38.5],
    ]);
  });
});
