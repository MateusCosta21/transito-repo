import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { migrate } from '../../src/infrastructure/database/migrate.js';
import { PostgresTripRepository } from '../../src/infrastructure/repositories/postgres-trip-repository.js';
import { buildApp } from '../../src/presentation/http/app.js';
import {
  authenticatedInject,
  registerAccount,
  testConfig,
  type TestAccount,
} from './support/authenticated.js';

const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const suite = databaseUrl ? describe : describe.skip;
const profile = {
  urbanKmPerLiter: 10,
  highwayKmPerLiter: 20,
  idleLitersPerHour: 1,
  fuelPricePerLiter: 6,
};
const KM_PER_DEGREE = (2 * Math.PI * 6371.0088) / 360;
const point = (seconds: number, km: number) => ({
  clientPointId: `b0000000-0000-4000-8000-${String(seconds).padStart(12, '0')}`,
  latitude: 0,
  longitude: km / KM_PER_DEGREE,
  recordedAt: new Date(Date.parse('2026-08-26T12:00:00.000Z') + seconds * 1_000).toISOString(),
  accuracyM: 5,
  speedMps: null,
  altitudeM: null,
});

suite('fuel estimate', () => {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  let app: Awaited<ReturnType<typeof buildApp>>;
  let account: TestAccount;
  const inject = authenticatedInject(
    () => app,
    () => account,
  );

  beforeAll(async () => {
    if (databaseUrl) await migrate(databaseUrl);
    app = await buildApp({
      config: testConfig,
      database: pool,
      tripRepository: new PostgresTripRepository(pool),
    });
    account = await registerAccount(app);
  });
  beforeEach(async () => {
    await pool.query('DELETE FROM trips');
    await pool.query('DELETE FROM vehicle_profiles');
  });
  afterAll(async () => {
    await pool.query('DELETE FROM trips');
    await pool.query('DELETE FROM vehicle_profiles');
    await app.close();
    await pool.end();
  });

  /** 5 urban km in 600 s, then 20 highway km in 720 s: 0.5 L + 1 L at R$ 6,00. */
  async function driveAndFinish() {
    const started = await inject({
      method: 'POST',
      url: '/api/v1/trips',
      payload: { destination: { label: 'Praia' }, firstLocation: point(0, 0) },
    });
    const tripId = started.json<{ tripId: string }>().tripId;
    await inject({
      method: 'POST',
      url: `/api/v1/trips/${tripId}/locations`,
      payload: { locations: [point(600, 5), point(1320, 25)] },
    });
    return inject({ method: 'POST', url: `/api/v1/trips/${tripId}/finish` });
  }

  it('stores and returns the vehicle profile', async () => {
    expect((await inject({ method: 'GET', url: '/api/v1/vehicle-profile' })).statusCode).toBe(204);

    const saved = await inject({
      method: 'PUT',
      url: '/api/v1/vehicle-profile',
      payload: profile,
    });

    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toEqual(profile);
    const read = await inject({ method: 'GET', url: '/api/v1/vehicle-profile' });
    expect(read.statusCode).toBe(200);
    expect(read.json()).toEqual(profile);
  });

  it('rejects an implausible profile without storing it', async () => {
    const response = await inject({
      method: 'PUT',
      url: '/api/v1/vehicle-profile',
      payload: { ...profile, urbanKmPerLiter: 0 },
    });

    expect(response.statusCode).toBe(400);
    expect((await inject({ method: 'GET', url: '/api/v1/vehicle-profile' })).statusCode).toBe(204);
  });

  it('freezes the estimate onto the trip when a profile exists', async () => {
    await inject({ method: 'PUT', url: '/api/v1/vehicle-profile', payload: profile });

    const finished = await driveAndFinish();

    expect(finished.statusCode).toBe(200);
    const fuel = finished.json<{ fuel: { liters: number; cost: number } }>().fuel;
    expect(fuel.liters).toBeCloseTo(1.5, 4);
    expect(fuel.cost).toBeCloseTo(9, 3);
  });

  it('keeps the recorded cost after the pump price changes', async () => {
    await inject({ method: 'PUT', url: '/api/v1/vehicle-profile', payload: profile });
    const finished = await driveAndFinish();
    const tripId = finished.json<{ tripId: string }>().tripId;

    await inject({
      method: 'PUT',
      url: '/api/v1/vehicle-profile',
      payload: { ...profile, fuelPricePerLiter: 12 },
    });

    const detail = await inject({ method: 'GET', url: `/api/v1/trips/${tripId}` });
    const fuel = detail.json<{ fuel: { cost: number; fuelPricePerLiter: number } }>().fuel;
    expect(fuel.cost).toBeCloseTo(9, 3);
    expect(fuel.fuelPricePerLiter).toBe(6);
  });

  it('reports no estimate for a trip finished without a profile', async () => {
    const finished = await driveAndFinish();

    expect(finished.statusCode).toBe(200);
    expect(finished.json<{ fuel: unknown }>().fuel).toBeNull();
  });
});
