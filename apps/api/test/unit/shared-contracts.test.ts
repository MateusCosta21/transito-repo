import { describe, expect, it } from 'vitest';

import {
  GPS_MAX_ACCURACY_METERS,
  LOCATION_BATCH_LIMIT,
  destinationSchema,
  startTripRequestSchema,
  locationSampleSchema,
  paginationQuerySchema,
  recordLocationsRequestSchema,
} from '@trip/shared';

const validLocation = {
  clientPointId: 'da7d5741-b8e8-4971-ac75-68926757b2b3',
  latitude: -3.7319,
  longitude: -38.5267,
  recordedAt: '2026-08-10T14:00:00.000Z',
  accuracyM: 12,
  speedMps: null,
  altitudeM: null,
};

describe('locationSampleSchema', () => {
  it('accepts the real GPS payload and preserves nullable optional measurements', () => {
    expect(locationSampleSchema.parse(validLocation)).toEqual(validLocation);
  });

  it.each([
    ['latitude below -90', { latitude: -90.0001 }],
    ['latitude above 90', { latitude: 90.0001 }],
    ['longitude below -180', { longitude: -180.0001 }],
    ['longitude above 180', { longitude: 180.0001 }],
    ['invalid timestamp', { recordedAt: '10/08/2026 14:00' }],
    ['zero accuracy', { accuracyM: 0 }],
    ['accuracy above configured maximum', { accuracyM: GPS_MAX_ACCURACY_METERS + 0.1 }],
  ])('rejects %s', (_caseName, invalidField) => {
    expect(locationSampleSchema.safeParse({ ...validLocation, ...invalidField }).success).toBe(
      false,
    );
  });

  it('rejects fields outside the transport contract', () => {
    expect(locationSampleSchema.safeParse({ ...validLocation, synthetic: true }).success).toBe(
      false,
    );
  });
});

describe('startTripRequestSchema', () => {
  it('accepts a valid coarse initial reading without relaxing route-point validation', () => {
    const coarse = { ...validLocation, accuracyM: GPS_MAX_ACCURACY_METERS + 500 };

    expect(startTripRequestSchema.parse({ firstLocation: coarse }).firstLocation).toEqual(coarse);
    expect(locationSampleSchema.safeParse(coarse).success).toBe(false);
  });

  it.each([0, Number.NaN])('rejects invalid initial accuracy %s', (accuracyM) => {
    expect(
      startTripRequestSchema.safeParse({
        firstLocation: { ...validLocation, accuracyM },
      }).success,
    ).toBe(false);
  });
});

describe('destinationSchema', () => {
  it('accepts a user-facing place or address without coordinates', () => {
    expect(destinationSchema.parse({ label: 'Praia do Futuro, Fortaleza - CE' })).toEqual({
      label: 'Praia do Futuro, Fortaleza - CE',
    });
  });

  it('keeps coordinate destinations compatible and rejects incomplete destinations', () => {
    expect(destinationSchema.parse({ label: 'Praia', latitude: -3.71, longitude: -38.49 })).toEqual(
      { label: 'Praia', latitude: -3.71, longitude: -38.49 },
    );
    expect(destinationSchema.safeParse({}).success).toBe(false);
    expect(destinationSchema.safeParse({ label: '   ' }).success).toBe(false);
    expect(destinationSchema.safeParse({ latitude: -3.71 }).success).toBe(false);
  });
});

describe('recordLocationsRequestSchema', () => {
  it('accepts exactly the configured maximum batch size', () => {
    const locations = Array.from({ length: LOCATION_BATCH_LIMIT }, (_, index) => ({
      ...validLocation,
      clientPointId: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    }));

    expect(recordLocationsRequestSchema.parse({ locations }).locations).toHaveLength(
      LOCATION_BATCH_LIMIT,
    );
  });

  it('rejects an empty batch', () => {
    expect(recordLocationsRequestSchema.safeParse({ locations: [] }).success).toBe(false);
  });

  it('rejects a batch above the configured maximum', () => {
    const locations = Array.from({ length: LOCATION_BATCH_LIMIT + 1 }, () => validLocation);
    expect(recordLocationsRequestSchema.safeParse({ locations }).success).toBe(false);
  });
});

describe('paginationQuerySchema', () => {
  it('applies the specified default page size', () => {
    expect(paginationQuerySchema.parse({}).limit).toBe(20);
  });

  it.each([0, 101])('rejects page limit %s outside 1..100', (limit) => {
    expect(paginationQuerySchema.safeParse({ limit }).success).toBe(false);
  });
});
