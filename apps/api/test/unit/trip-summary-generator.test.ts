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
      'Viagem registrada. Distância de 800 m em 2 min. Sem tempo parado registrado.',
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
    ).toBe('Viagem iniciada em Casa. Distância de 0 m em 0 min. Sem tempo parado registrado.');
  });

  it('names the fuel figure an estimate, unlike every measured fact beside it', () => {
    const summary = new DeterministicTripSummaryGenerator().generate({
      metrics: {
        distanceMeters: 12_500,
        totalDurationMs: 3_600_000,
        movingDurationMs: 3_000_000,
        stoppedDurationMs: 600_000,
        averageSpeedMps: 0,
        maximumSpeedMps: 0,
        stopCount: 1,
      },
      fuel: {
        liters: 1.4234,
        cost: 8.7908,
        idleLiters: 0.13,
        idleDurationMs: 600_000,
        fuelPricePerLiter: 6.19,
      },
    });

    expect(summary.content).toContain('Consumo estimado de 1,42 L');
    expect(summary.content).toMatch(/cerca de R\$\s*8,79\./);
  });

  it('says nothing about fuel when no profile was configured', () => {
    const summary = new DeterministicTripSummaryGenerator().generate({
      metrics: {
        distanceMeters: 12_500,
        totalDurationMs: 3_600_000,
        movingDurationMs: 3_600_000,
        stoppedDurationMs: 0,
        averageSpeedMps: 0,
        maximumSpeedMps: 0,
        stopCount: 0,
      },
    });

    expect(summary.content).not.toMatch(/consumo|estimado|R\$/i);
  });

  it('does not claim stopped minutes and zero stops in the same breath', () => {
    const summary = new DeterministicTripSummaryGenerator().generate({
      metrics: {
        distanceMeters: 12_042,
        totalDurationMs: 1_923_138,
        movingDurationMs: 1_455_138,
        stoppedDurationMs: 468_000,
        averageSpeedMps: 0,
        maximumSpeedMps: 0,
        stopCount: 0,
      },
    });

    expect(summary.content).toContain('em esperas curtas, sem parada longa');
    expect(summary.content).not.toMatch(/0 paradas/);
  });

  it('says plainly when the vehicle never stood still', () => {
    const summary = new DeterministicTripSummaryGenerator().generate({
      metrics: {
        distanceMeters: 12_042,
        totalDurationMs: 900_000,
        movingDurationMs: 900_000,
        stoppedDurationMs: 0,
        averageSpeedMps: 0,
        maximumSpeedMps: 0,
        stopCount: 0,
      },
    });

    expect(summary.content).toContain('Sem tempo parado registrado.');
  });
});
