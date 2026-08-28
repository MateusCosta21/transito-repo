import type { FuelEstimate, TripMetrics } from '@trip/shared';

export interface TripSummaryFacts {
  metrics: TripMetrics;
  originLabel?: string | null;
  destinationLabel?: string | null;
  maximumAltitudeM?: number | null;
  fuel?: FuelEstimate | null;
}

export interface GeneratedTripSummary {
  generator: 'deterministic-v1';
  content: string;
  narrative?: string | null;
  narrativeModel?: string | null;
}

export interface TripSummaryGenerator {
  generate(facts: TripSummaryFacts): GeneratedTripSummary;
}

function decimal(value: number, maximumFractionDigits: number): string {
  const factor = 10 ** maximumFractionDigits;
  const stabilized = Math.round(value * factor * 10) / (factor * 10);
  const rounded = Math.round(stabilized * factor) / factor;
  return new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 0,
    maximumFractionDigits,
  }).format(rounded);
}

function duration(milliseconds: number): string {
  const minutes = Math.floor(milliseconds / 60_000);
  const hours = Math.floor(minutes / 60);
  const remainingMinutes = minutes % 60;
  if (hours === 0) return `${minutes} min`;
  return remainingMinutes === 0 ? `${hours} h` : `${hours} h ${remainingMinutes} min`;
}

function currency(value: number): string {
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
    Math.round(value * 100) / 100,
  );
}

function distance(meters: number): string {
  return meters >= 1_000 ? `${decimal(meters / 1_000, 2)} km` : `${decimal(meters, 0)} m`;
}

export class DeterministicTripSummaryGenerator implements TripSummaryGenerator {
  generate(facts: TripSummaryFacts): GeneratedTripSummary {
    const { metrics } = facts;
    const sentences: string[] = [];
    if (facts.originLabel && facts.destinationLabel) {
      sentences.push(`Viagem de ${facts.originLabel} até ${facts.destinationLabel}.`);
    } else if (facts.originLabel) {
      sentences.push(`Viagem iniciada em ${facts.originLabel}.`);
    } else if (facts.destinationLabel) {
      sentences.push(`Viagem com destino a ${facts.destinationLabel}.`);
    } else {
      sentences.push('Viagem registrada.');
    }

    sentences.push(
      `Distância de ${distance(metrics.distanceMeters)} em ${duration(metrics.totalDurationMs)}.`,
    );
    // Stopped time and stop count answer different questions: you can stand still for
    // minutes without ever stopping anywhere. Saying "parado por 7 min, com 0 paradas" in
    // one breath reads as a contradiction, so the two are only combined when both happened.
    if (metrics.stoppedDurationMs > 0 && metrics.stopCount > 0) {
      sentences.push(
        `Em movimento por ${duration(metrics.movingDurationMs)} e parado por ${duration(metrics.stoppedDurationMs)}, com ${metrics.stopCount} ${metrics.stopCount === 1 ? 'parada' : 'paradas'}.`,
      );
    } else if (metrics.stoppedDurationMs > 0) {
      sentences.push(
        `Em movimento por ${duration(metrics.movingDurationMs)} e parado por ${duration(metrics.stoppedDurationMs)} em esperas curtas, sem parada longa.`,
      );
    } else {
      sentences.push('Sem tempo parado registrado.');
    }
    if (metrics.averageSpeedMps > 0 || metrics.maximumSpeedMps > 0) {
      sentences.push(
        `Velocidade média de ${decimal(metrics.averageSpeedMps * 3.6, 2)} km/h e máxima de ${decimal(metrics.maximumSpeedMps * 3.6, 2)} km/h.`,
      );
    }
    if (facts.maximumAltitudeM !== null && facts.maximumAltitudeM !== undefined) {
      sentences.push(`Altitude máxima registrada de ${decimal(facts.maximumAltitudeM, 1)} m.`);
    }
    // Named an estimate in the text itself: every other sentence here reports something
    // that was measured, and this one does not.
    if (facts.fuel) {
      sentences.push(
        `Consumo estimado de ${decimal(facts.fuel.liters, 2)} L, cerca de ${currency(facts.fuel.cost)}.`,
      );
    }

    return { generator: 'deterministic-v1', content: sentences.join(' ') };
  }
}
