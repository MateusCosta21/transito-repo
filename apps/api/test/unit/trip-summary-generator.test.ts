import { describe, expect, it } from 'vitest';

import { DeterministicTripSummaryGenerator } from '../../src/application/trips/trip-summary-generator.js';

const generator = new DeterministicTripSummaryGenerator();

describe('DeterministicTripSummaryGenerator', () => {
  it('includes every available calculated fact in stable Portuguese text', () => {
    const summary = generator.generate({
      originLabel: 'Casa',
      destinationLabel: 'Praia',
      maximumAltitudeM: 42.5,
      metrics: {
        distanceMeters: 12_345,
        totalDurationMs: 3_900_000,
        movingDurationMs: 3_600_000,
        stoppedDurationMs: 300_000,
        averageSpeedMps: 3.429166,
        maximumSpeedMps: 8.5,
        stopCount: 2,
      },
    });
    expect(summary).toEqual({
      generator: 'deterministic-v1',
      content:
        'Viagem de Casa até Praia. Distância de 12,35 km em 1 h 5 min. Em movimento por 1 h e parado por 5 min, com 2 paradas. Velocidade média de 12,35 km/h e máxima de 30,6 km/h. Altitude máxima registrada de 42,5 m.',
    });
  });

  it('omits unavailable labels, speeds and altitude from a partial summary', () => {
    const content = generator.generate({
      metrics: {
        distanceMeters: 800,
        totalDurationMs: 120_000,
        movingDurationMs: 120_000,
        stoppedDurationMs: 0,
        averageSpeedMps: 0,
        maximumSpeedMps: 0,
        stopCount: 0,
      },
    }).content;
    expect(content).toBe(
      'Viagem registrada. Distância de 800 m em 2 min. Nenhuma parada detectada.',
    );
    expect(content).not.toMatch(/origem|destino|velocidade|altitude/i);
  });

  it('states zero distance without inventing unavailable movement facts', () => {
    expect(
      generator.generate({
        originLabel: 'Casa',
        metrics: {
          distanceMeters: 0,
          totalDurationMs: 0,
          movingDurationMs: 0,
          stoppedDurationMs: 0,
          averageSpeedMps: 0,
          maximumSpeedMps: 0,
          stopCount: 0,
        },
      }).content,
    ).toBe('Viagem iniciada em Casa. Distância de 0 m em 0 min. Nenhuma parada detectada.');
  });
});
