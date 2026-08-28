import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';

import { migrate } from '../../src/infrastructure/database/migrate.js';
import { PostgresTripRepository } from '../../src/infrastructure/repositories/postgres-trip-repository.js';
import { buildApp } from '../../src/presentation/http/app.js';
import { LEGACY_USER_ID } from '../../src/application/trips/trip-repository.js';
import { registerAccount, testConfig } from './support/authenticated.js';

const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const suite = databaseUrl ? describe : describe.skip;
const credentials = {
  email: 'Piloto@Exemplo.test',
  password: 'senha-bem-comprida-2026',
  displayName: 'Mateus',
};
const firstLocation = {
  clientPointId: 'e0000000-0000-4000-8000-000000000001',
  latitude: 0,
  longitude: 0,
  recordedAt: '2026-08-26T12:00:00.000Z',
  accuracyM: 5,
  speedMps: 0,
  altitudeM: null,
};

suite('authentication', () => {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    if (databaseUrl) await migrate(databaseUrl);
    app = await buildApp({
      config: testConfig,
      database: pool,
      tripRepository: new PostgresTripRepository(pool),
    });
  });
  beforeEach(async () => {
    await pool.query('DELETE FROM trips');
    await pool.query('DELETE FROM vehicle_profiles');
    // Return the database to its shipped state: only the credential-less legacy row.
    await pool.query('DELETE FROM users WHERE id <> $1', [LEGACY_USER_ID]);
    await pool.query(
      'UPDATE users SET email = NULL, password_hash = NULL, display_name = $2 WHERE id = $1',
      [LEGACY_USER_ID, 'Mateus'],
    );
  });
  afterAll(async () => {
    await pool.query('DELETE FROM trips');
    await app.close();
    await pool.end();
  });

  const register = (payload: Record<string, unknown>) =>
    app.inject({ method: 'POST', url: '/api/v1/auth/register', payload });
  const login = (payload: Record<string, unknown>) =>
    app.inject({ method: 'POST', url: '/api/v1/auth/login', payload });

  it('issues a token that identifies the account and normalises the address', async () => {
    const response = await register(credentials);

    expect(response.statusCode).toBe(201);
    const body = response.json<{ token: string; account: { email: string; userId: string } }>();
    expect(body.token.length).toBeGreaterThan(0);
    expect(body.account.email).toBe('piloto@exemplo.test');

    const me = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { authorization: `Bearer ${body.token}` },
    });
    expect(me.statusCode).toBe(200);
    expect(me.json()).toEqual({
      userId: body.account.userId,
      email: 'piloto@exemplo.test',
      displayName: 'Mateus',
    });
  });

  it('hands the trips recorded before accounts existed to the first registration', async () => {
    await pool.query(
      `INSERT INTO trips (user_id, status, started_at, start_location, finished_at, end_location)
       VALUES ($1, 'FINISHED', now(), ST_SetSRID(ST_MakePoint(0, 0), 4326)::geography,
               now(), ST_SetSRID(ST_MakePoint(0, 0), 4326)::geography)`,
      [LEGACY_USER_ID],
    );

    const response = await register(credentials);

    expect(response.json<{ account: { userId: string } }>().account.userId).toBe(LEGACY_USER_ID);
    const history = await app.inject({
      method: 'GET',
      url: '/api/v1/trips',
      headers: { authorization: `Bearer ${response.json<{ token: string }>().token}` },
    });
    expect(history.json<{ items: unknown[] }>().items).toHaveLength(1);
  });

  it('gives the second registration an account of its own, not the legacy one', async () => {
    const first = await register(credentials);
    const second = await register({ ...credentials, email: 'outro@exemplo.test' });

    expect(second.statusCode).toBe(201);
    const firstId = first.json<{ account: { userId: string } }>().account.userId;
    const secondId = second.json<{ account: { userId: string } }>().account.userId;
    expect(firstId).toBe(LEGACY_USER_ID);
    expect(secondId).not.toBe(firstId);
  });

  it('refuses a duplicate address regardless of casing', async () => {
    await register(credentials);

    const response = await register({ ...credentials, email: 'PILOTO@exemplo.TEST' });

    expect(response.statusCode).toBe(409);
    expect(response.json<{ error: { code: string } }>().error.code).toBe('EMAIL_TAKEN');
  });

  it('answers a wrong password and an unknown address identically', async () => {
    await register(credentials);

    const wrongPassword = await login({ email: credentials.email, password: 'senha-errada-2026' });
    const unknownAddress = await login({
      email: 'ninguem@exemplo.test',
      password: credentials.password,
    });

    // Compared without requestId, which is unique per request by design.
    const shape = (response: { json: <T>() => T }) => {
      const { code, message } = response.json<{ error: { code: string; message: string } }>().error;
      return { code, message };
    };
    expect(wrongPassword.statusCode).toBe(401);
    expect(unknownAddress.statusCode).toBe(401);
    expect(shape(wrongPassword)).toEqual(shape(unknownAddress));
  });

  it('never returns the stored password hash', async () => {
    const response = await register(credentials);

    expect(response.body).not.toMatch(/scrypt|password/i);
  });

  it.each([
    ['missing token', {}],
    ['malformed token', { authorization: 'Bearer not-a-token' }],
    ['wrong scheme', { authorization: 'Basic cGlsb3RvOnNlbmhh' }],
  ])('refuses trip data with a %s', async (_name, headers) => {
    const response = await app.inject({
      method: 'GET',
      url: '/api/v1/trips',
      headers: headers as Record<string, string>,
    });

    expect(response.statusCode).toBe(401);
    expect(response.json<{ error: { code: string } }>().error.code).toBe('UNAUTHENTICATED');
  });

  it("reports another account's trip as missing rather than forbidden", async () => {
    const mine = await registerAccount(app, 'dono@exemplo.test');
    const theirs = await registerAccount(app, 'intruso@exemplo.test');
    const started = await app.inject({
      method: 'POST',
      url: '/api/v1/trips',
      headers: mine.headers,
      payload: { destination: { label: 'Praia' }, firstLocation },
    });
    const tripId = started.json<{ tripId: string }>().tripId;

    for (const [method, url] of [
      ['GET', `/api/v1/trips/${tripId}`],
      ['POST', `/api/v1/trips/${tripId}/cancel`],
    ] as const) {
      const response = await app.inject({ method, url, headers: theirs.headers });
      expect(response.statusCode).toBe(404);
      expect(response.json<{ error: { code: string } }>().error.code).toBe('TRIP_NOT_FOUND');
    }
    // The trip survived every attempt.
    const stillMine = await app.inject({
      method: 'GET',
      url: `/api/v1/trips/${tripId}`,
      headers: mine.headers,
    });
    expect(stillMine.statusCode).toBe(200);
  });

  it('keeps each account to its own history, active trip and vehicle profile', async () => {
    const mine = await registerAccount(app, 'um@exemplo.test');
    const theirs = await registerAccount(app, 'dois@exemplo.test');
    await app.inject({
      method: 'POST',
      url: '/api/v1/trips',
      headers: mine.headers,
      payload: { destination: { label: 'Praia' }, firstLocation },
    });
    await app.inject({
      method: 'PUT',
      url: '/api/v1/vehicle-profile',
      headers: mine.headers,
      payload: {
        urbanKmPerLiter: 10,
        highwayKmPerLiter: 14,
        idleLitersPerHour: 0.8,
        fuelPricePerLiter: 6,
      },
    });

    // An active trip for one account must not block or leak into the other.
    const theirActive = await app.inject({
      method: 'GET',
      url: '/api/v1/trips/active',
      headers: theirs.headers,
    });
    const theirProfile = await app.inject({
      method: 'GET',
      url: '/api/v1/vehicle-profile',
      headers: theirs.headers,
    });
    const theirStart = await app.inject({
      method: 'POST',
      url: '/api/v1/trips',
      headers: theirs.headers,
      payload: {
        destination: { label: 'Outra' },
        firstLocation: { ...firstLocation, clientPointId: 'e0000000-0000-4000-8000-000000000002' },
      },
    });

    expect(theirActive.statusCode).toBe(204);
    expect(theirProfile.statusCode).toBe(204);
    expect(theirStart.statusCode).toBe(201);
    const myActive = await app.inject({
      method: 'GET',
      url: '/api/v1/trips/active',
      headers: mine.headers,
    });
    expect(myActive.json<{ tripId: string }>().tripId).not.toBe(
      theirStart.json<{ tripId: string }>().tripId,
    );
  });
});
