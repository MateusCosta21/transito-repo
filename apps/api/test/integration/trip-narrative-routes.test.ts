import pg from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { migrate } from '../../src/infrastructure/database/migrate.js';
import { PostgresTripRepository } from '../../src/infrastructure/repositories/postgres-trip-repository.js';
import { FinishTripService } from '../../src/application/trips/finish-trip.js';
import { DeterministicTripSummaryGenerator } from '../../src/application/trips/trip-summary-generator.js';
import { buildApp } from '../../src/presentation/http/app.js';
import type { TripNarrator } from '../../src/infrastructure/ai/index.js';
import type { NarrativeFacts } from '../../src/domain/trips/trip-narrative.js';
import { registerAccount, testConfig } from './support/authenticated.js';

const databaseUrl = process.env.TEST_DATABASE_URL ?? process.env.DATABASE_URL;
const suite = databaseUrl ? describe : describe.skip;
const KM_PER_DEGREE = (2 * Math.PI * 6371.0088) / 360;
const point = (seconds: number, km: number) => ({
  clientPointId: `c0000000-0000-4000-8000-${String(seconds).padStart(12, '0')}`,
  latitude: 0,
  longitude: km / KM_PER_DEGREE,
  recordedAt: new Date(Date.parse('2026-08-26T12:00:00.000Z') + seconds * 1_000).toISOString(),
  accuracyM: 5,
  speedMps: null,
  altitudeM: null,
});

suite('generated trip narrative', () => {
  const pool = new pg.Pool({ connectionString: databaseUrl });
  let app: Awaited<ReturnType<typeof buildApp>>;
  let account: Awaited<ReturnType<typeof registerAccount>>;
  const repository = () => new PostgresTripRepository(pool);

  beforeAll(async () => {
    if (databaseUrl) await migrate(databaseUrl);
    app = await buildApp({ config: testConfig, database: pool, tripRepository: repository() });
    account = await registerAccount(app);
  });
  beforeEach(async () => pool.query('DELETE FROM trips'));
  afterAll(async () => {
    await pool.query('DELETE FROM trips');
    await app.close();
    await pool.end();
  });

  /** Drives 5 km in 10 minutes with a 5-minute wait in the middle, then finishes. */
  async function driveAndFinish(narrator: TripNarrator) {
    const started = await app.inject({
      method: 'POST',
      url: '/api/v1/trips',
      headers: account.headers,
      payload: { destination: { label: 'Martins de araujo 501' }, firstLocation: point(0, 0) },
    });
    const tripId = started.json<{ tripId: string }>().tripId;
    await app.inject({
      method: 'POST',
      url: `/api/v1/trips/${tripId}/locations`,
      headers: account.headers,
      payload: { locations: [point(300, 2.5), point(600, 2.502), point(900, 5)] },
    });
    // The background runner is made synchronous so the note is written before we look.
    const pending: Promise<void>[] = [];
    const service = new FinishTripService(
      repository(),
      new DeterministicTripSummaryGenerator(),
      narrator,
      (work) => void pending.push(work()),
    );
    const detail = await service.execute(account.userId, tripId);
    await Promise.all(pending);
    return { tripId, detail };
  }

  it('stores the note beside the deterministic summary without replacing it', async () => {
    const narrate = vi.fn().mockResolvedValue('Você ficou 5 min parado nesse trajeto.');

    const { tripId } = await driveAndFinish({ narrate });

    const read = await app.inject({
      method: 'GET',
      url: `/api/v1/trips/${tripId}`,
      headers: account.headers,
    });
    const summary = read.json<{
      summary: { generator: string; content: string; narrative: string | null };
    }>().summary;
    expect(summary.generator).toBe('deterministic-v1');
    expect(summary.content).toContain('Distância de 5 km');
    expect(summary.narrative).toBe('Você ficou 5 min parado nesse trajeto.');
  });

  it('receives only measured figures, never coordinates', async () => {
    const narrate = vi.fn().mockResolvedValue('Nota qualquer.');

    await driveAndFinish({ narrate });

    const facts = narrate.mock.calls[0]?.[0] as NarrativeFacts;
    expect(facts.values['tempo parado']).toBe('5 min');
    expect(facts.values['percentual parado']).toBe('33%');
    expect(facts.destinationLabel).toBe('Martins de araujo 501');
    // Nothing in the payload may resemble a position.
    expect(JSON.stringify(facts)).not.toMatch(/latitude|longitude|-?\d+\.\d{4,}/);
  });

  it('discards a note that quotes a distance nobody measured', async () => {
    const narrate = vi.fn().mockResolvedValue('Foram 42,7 km de estrada.');
    const guarded: TripNarrator = {
      narrate: async (facts) => {
        const { narrativeQuotesOnlyKnownFacts } = await import(
          '../../src/domain/trips/trip-narrative.js'
        );
        const text = (await narrate(facts)) as string;
        return narrativeQuotesOnlyKnownFacts(text, facts) ? text : null;
      },
    };

    const { tripId } = await driveAndFinish(guarded);

    const read = await app.inject({
      method: 'GET',
      url: `/api/v1/trips/${tripId}`,
      headers: account.headers,
    });
    expect(read.json<{ summary: { narrative: string | null } }>().summary.narrative).toBeNull();
  });

  it('finishes the trip normally when the model is unavailable', async () => {
    const narrate = vi.fn().mockRejectedValue(new Error('sem chave'));
    const failing: TripNarrator = {
      narrate: async (facts) => {
        try {
          return (await narrate(facts)) as string;
        } catch {
          return null;
        }
      },
    };

    const { detail, tripId } = await driveAndFinish(failing);

    expect(detail.status).toBe('FINISHED');
    // 4998, not 5000: the two metres of drift while stopped fall under the movement floor.
    expect(detail.metrics.distanceMeters).toBeCloseTo(4_998, 0);
    const read = await app.inject({
      method: 'GET',
      url: `/api/v1/trips/${tripId}`,
      headers: account.headers,
    });
    const summary = read.json<{ summary: { content: string; narrative: string | null } }>().summary;
    expect(summary.narrative).toBeNull();
    expect(summary.content.length).toBeGreaterThan(0);
  });

  it('counts the stopped minutes the three-minute stop rule never saw', async () => {
    const { detail } = await driveAndFinish({ narrate: () => Promise.resolve(null) });

    // Five minutes standing still, in one stretch too short to be a mapped stop.
    expect(detail.metrics.stoppedDurationMs).toBe(300_000);
    expect(detail.metrics.stopCount).toBe(0);
  });
});
