import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { migrate } from '../../src/infrastructure/database/migrate.js';

const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const suite = databaseUrl ? describe : describe.skip;
const { Pool } = pg;

suite('database migrations', () => {
  const pool = new Pool({ connectionString: databaseUrl });

  beforeAll(async () => {
    if (!databaseUrl) return;
    await migrate(databaseUrl);
    await migrate(databaseUrl);
  });

  afterAll(async () => pool.end());

  it('applies once and remains repeatable', async () => {
    // Counted from the directory rather than hardcoded, so adding a migration cannot leave
    // this assertion asserting a number nobody rechecked.
    const directory = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      '../../../../infra/database/migrations',
    );
    const expected = (await readdir(directory)).filter((name) => name.endsWith('.sql')).length;

    const result = await pool.query<{ count: string }>('SELECT count(*) FROM schema_migrations');

    expect(expected).toBeGreaterThan(0);
    expect(Number(result.rows[0]?.count)).toBe(expected);
  });

  it('creates geographic point columns using SRID 4326', async () => {
    const result = await pool.query<{ type: string; srid: number }>(
      `SELECT postgis_typmod_type(a.atttypmod) AS type,
              postgis_typmod_srid(a.atttypmod) AS srid
       FROM pg_attribute a
       JOIN pg_class c ON c.oid = a.attrelid
       WHERE c.relname = 'trip_locations' AND a.attname = 'position'`,
    );
    expect(result.rows[0]).toEqual({ type: 'Point', srid: 4326 });
  });

  it('allows only one active trip per user', async () => {
    const first = await pool.query<{ id: string }>(
      `INSERT INTO trips (user_id, status, started_at, start_location)
       VALUES ('00000000-0000-4000-8000-000000000001', 'ACTIVE', now(), ST_SetSRID(ST_MakePoint(-38.5, -3.7), 4326))
       RETURNING id`,
    );

    await expect(
      pool.query(
        `INSERT INTO trips (user_id, status, started_at, start_location)
         VALUES ('00000000-0000-4000-8000-000000000001', 'ACTIVE', now(), ST_SetSRID(ST_MakePoint(-38.6, -3.8), 4326))`,
      ),
    ).rejects.toMatchObject({ code: '23505' });

    await pool.query('DELETE FROM trips WHERE id = $1', [first.rows[0]?.id]);
  });

  it('rejects duplicate client point ids within one trip', async () => {
    const trip = await pool.query<{ id: string }>(
      `INSERT INTO trips (user_id, status, started_at, start_location)
       VALUES ('00000000-0000-4000-8000-000000000001', 'ACTIVE', now(), ST_SetSRID(ST_MakePoint(-38.5, -3.7), 4326))
       RETURNING id`,
    );
    const tripId = trip.rows[0]?.id;
    const pointId = 'da7d5741-b8e8-4971-ac75-68926757b2b3';
    const insert = `INSERT INTO trip_locations
      (trip_id, client_point_id, recorded_at, position, accuracy_m)
      VALUES ($1, $2, now(), ST_SetSRID(ST_MakePoint(-38.5, -3.7), 4326), 12)`;

    await pool.query(insert, [tripId, pointId]);
    await expect(pool.query(insert, [tripId, pointId])).rejects.toMatchObject({ code: '23505' });
    const count = await pool.query<{ count: string }>(
      'SELECT count(*) FROM trip_locations WHERE trip_id = $1',
      [tripId],
    );
    expect(Number(count.rows[0]?.count)).toBe(1);
    await pool.query('DELETE FROM trips WHERE id = $1', [tripId]);
  });
});
