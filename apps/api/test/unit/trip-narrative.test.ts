import { describe, expect, it } from 'vitest';

import {
  buildNarrativeFacts,
  narrativeQuotesOnlyKnownFacts,
} from '../../src/domain/trips/trip-narrative.js';

// The real 12 km trip recorded on 2026-08-26, as the metrics come out of the finish path.
const metrics = {
  distanceMeters: 12_042.400828712987,
  totalDurationMs: 1_923_138,
  stoppedDurationMs: 468_000,
  movingDurationMs: 1_455_138,
  averageSpeedMps: 8.276,
  maximumSpeedMps: 15.428,
  stopCount: 0,
};

describe('buildNarrativeFacts', () => {
  it('formats every figure the narrative may quote', () => {
    const facts = buildNarrativeFacts(metrics, { destinationLabel: 'Martins de araujo 501' });

    expect(facts.destinationLabel).toBe('Martins de araujo 501');
    expect(facts.values).toMatchObject({
      distância: '12,04 km',
      'duração total': '32 min',
      'tempo parado': '8 min',
      'percentual parado': '24%',
      'velocidade média em movimento': '29,8 km/h',
    });
  });

  it('omits what did not happen instead of offering a zero', () => {
    const facts = buildNarrativeFacts({
      ...metrics,
      stoppedDurationMs: 0,
      movingDurationMs: metrics.totalDurationMs,
      maximumSpeedMps: 0,
    });

    expect(facts.values).not.toHaveProperty('tempo parado');
    expect(facts.values).not.toHaveProperty('percentual parado');
    expect(facts.values).not.toHaveProperty('velocidade máxima');
  });

  it('offers the comparison only once there are earlier trips', () => {
    const withHistory = buildNarrativeFacts(metrics, {
      baseline: { tripCount: 4, averageDistanceMeters: 8_000, averageStoppedShare: 0.31 },
    });
    const withoutHistory = buildNarrativeFacts(metrics, {
      baseline: { tripCount: 0, averageDistanceMeters: 0, averageStoppedShare: 0 },
    });

    expect(withHistory.values['distância média anterior']).toBe('8 km');
    expect(withHistory.values['percentual parado médio anterior']).toBe('31%');
    expect(withoutHistory.values).not.toHaveProperty('distância média anterior');
  });

  it('includes the fuel estimate when the trip has one', () => {
    const facts = buildNarrativeFacts(metrics, {
      fuel: {
        liters: 1.4234,
        cost: 8.7908,
        idleLiters: 0.13,
        idleDurationMs: 468_000,
        fuelPricePerLiter: 6.19,
      },
    });

    expect(facts.values['combustível estimado']).toBe('1,42 L');
    expect(facts.values['custo estimado']).toBe('R$ 8,79');
  });
});

describe('narrativeQuotesOnlyKnownFacts', () => {
  const facts = buildNarrativeFacts(metrics, { destinationLabel: 'Martins de araujo 501' });

  it('accepts a narrative built from the figures it was given', () => {
    const narrative =
      'Trajeto de 12,04 km até Martins de araujo 501 em 32 min, com 8 min parado no trânsito — ' +
      '24% do percurso. Em movimento você manteve 29,8 km/h.';

    expect(narrativeQuotesOnlyKnownFacts(narrative, facts)).toBe(true);
  });

  it('rejects a distance nobody measured', () => {
    expect(narrativeQuotesOnlyKnownFacts('Foram 15,7 km de viagem.', facts)).toBe(false);
  });

  it('rejects a plausible figure that is merely rounded differently', () => {
    // 12 km is true, but it is not what was measured, and letting it through would mean
    // the check only catches careless inventions.
    expect(narrativeQuotesOnlyKnownFacts('Foram 12 km em 32 min.', facts)).toBe(false);
  });

  it('rejects an invented comparison with earlier trips', () => {
    expect(
      narrativeQuotesOnlyKnownFacts('Essa viagem foi 40% mais lenta que a sua média.', facts),
    ).toBe(false);
  });

  it('accepts prose that quotes no figure at all', () => {
    expect(narrativeQuotesOnlyKnownFacts('Um trajeto tranquilo, sem paradas longas.', facts)).toBe(
      true,
    );
  });

  it('tolerates spacing differences around a unit', () => {
    expect(narrativeQuotesOnlyKnownFacts('Você manteve 29,8km/h em movimento.', facts)).toBe(true);
  });

  it('accepts a figure that ends a sentence', () => {
    // The full stop must not be read as part of the number: a real model reply was
    // discarded for writing the destination's street number last.
    expect(
      narrativeQuotesOnlyKnownFacts(
        'Chama atenção o tempo parado de 8 min (24%) na sua viagem ao Martins de araujo 501.',
        facts,
      ),
    ).toBe(true);
  });

  it('still rejects an invented figure that ends a sentence', () => {
    expect(narrativeQuotesOnlyKnownFacts('Foram 15,7 km.', facts)).toBe(false);
  });

  it('accepts a cost written without the currency prefix', () => {
    // "custo estimado" is stored as "R$ 8,79" but prose says "ficou em 8,79" just as often;
    // a real reply was discarded over exactly this.
    const withFuel = buildNarrativeFacts(metrics, {
      fuel: {
        liters: 1.42,
        cost: 8.79,
        idleLiters: 0.13,
        idleDurationMs: 468_000,
        fuelPricePerLiter: 6.19,
      },
    });

    expect(narrativeQuotesOnlyKnownFacts('O custo estimado ficou em R$ 8,79.', withFuel)).toBe(
      true,
    );
    expect(narrativeQuotesOnlyKnownFacts('O custo estimado ficou em 8,79.', withFuel)).toBe(true);
  });

  it('does not let a figure through under the wrong unit', () => {
    const withFuel = buildNarrativeFacts(metrics, {
      fuel: {
        liters: 1.42,
        cost: 8.79,
        idleLiters: 0.13,
        idleDurationMs: 468_000,
        fuelPricePerLiter: 6.19,
      },
    });

    expect(narrativeQuotesOnlyKnownFacts('Foram 8,79 km rodados.', withFuel)).toBe(false);
    expect(narrativeQuotesOnlyKnownFacts('Foram 12,04 min de viagem.', withFuel)).toBe(false);
  });
});
