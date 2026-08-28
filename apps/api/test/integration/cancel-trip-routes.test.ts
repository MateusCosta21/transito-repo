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
const initial = {
  clientPointId: 'a0000000-0000-4000-8000-000000000001',
  latitude: 0,
  longitude: 0,
  recordedAt: '2026-08-10T10:00:00.000Z',
  accuracyM: 5,
  speedMps: 0,
  altitudeM: null,
};

suite('trip cancel route', () => {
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
  beforeEach(async () => pool.query('DELETE FROM trips'));
  afterAll(async () => {
    await pool.query('DELETE FROM trips');
    await app.close();
    await pool.end();
  });

  async function start(accuracyM = 5): Promise<string> {
    const response = await inject({
      method: 'POST',
      url: '/api/v1/trips',
      payload: {
        destination: { label: 'Praia' },
        firstLocation: { ...initial, accuracyM },
      },
    });
    return response.json<{ tripId: string }>().tripId;
  }

  const count = async (table: string) =>
    Number((await pool.query<{ count: string }>(`SELECT count(*) FROM ${table}`)).rows[0]?.count);

  it('deletes the active trip with its points and frees the active slot', async () => {
    const tripId = await start();
    expect(await count('trip_locations')).toBe(1);

    const response = await inject({ method: 'POST', url: `/api/v1/trips/${tripId}/cancel` });

    expect(response.statusCode).toBe(204);
    expect(await count('trips')).toBe(0);
    expect(await count('trip_locations')).toBe(0);
    const active = await inject({ method: 'GET', url: '/api/v1/trips/active' });
    expect(active.statusCode).toBe(204);
    const started = await inject({
      method: 'POST',
      url: '/api/v1/trips',
      payload: { destination: { label: 'Outra' }, firstLocation: initial },
    });
    expect(started.statusCode).toBe(201);
  });

  it('rescues a trip too imprecise to ever finish', async () => {
    // A trip opened indoors keeps no accepted point, and finish refuses it forever.
    const tripId = await start(120);
    expect(await count('trip_locations')).toBe(0);
    const finish = await inject({ method: 'POST', url: `/api/v1/trips/${tripId}/finish` });
    expect(finish.statusCode).toBe(409);

    const response = await inject({ method: 'POST', url: `/api/v1/trips/${tripId}/cancel` });

    expect(response.statusCode).toBe(204);
    expect(await count('trips')).toBe(0);
  });

  it('refuses to cancel a finished trip and keeps it intact', async () => {
    const tripId = await start();
    await inject({ method: 'POST', url: `/api/v1/trips/${tripId}/finish` });

    const response = await inject({ method: 'POST', url: `/api/v1/trips/${tripId}/cancel` });

    expect(response.statusCode).toBe(409);
    expect(response.json<{ error: { code: string } }>().error.code).toBe('TRIP_STATE_CONFLICT');
    expect(await count('trips')).toBe(1);
  });

  it('reports a missing trip without touching stored data', async () => {
    await start();

    const response = await inject({
      method: 'POST',
      url: '/api/v1/trips/ffffffff-ffff-4fff-8fff-ffffffffffff/cancel',
    });

    expect(response.statusCode).toBe(404);
    expect(response.json<{ error: { code: string } }>().error.code).toBe('TRIP_NOT_FOUND');
    expect(await count('trips')).toBe(1);
  });
});
