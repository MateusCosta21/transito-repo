import type { FuelEstimate, TripMetrics } from '@trip/shared';

export interface NarrativeBaseline {
  /** How many earlier finished trips the comparison is drawn from. */
  tripCount: number;
  averageDistanceMeters: number;
  averageStoppedShare: number;
}

export interface NarrativeFacts {
  destinationLabel: string | null;
  /** Pre-formatted values the narrative may quote, keyed by what they mean. */
  values: Record<string, string>;
}

const decimal = (value: number, digits: number): string =>
  new Intl.NumberFormat('pt-BR', {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  }).format(value);

const minutes = (milliseconds: number): string => `${decimal(milliseconds / 60_000, 0)} min`;

/**
 * Renders every figure the narrative is allowed to mention, already formatted. The model
 * composes prose out of these strings rather than out of raw numbers, which is what makes
 * the result checkable: a figure that is not in this map was invented.
 */
export function buildNarrativeFacts(
  metrics: TripMetrics,
  options: {
    destinationLabel?: string | null;
    fuel?: FuelEstimate | null;
    baseline?: NarrativeBaseline | null;
  } = {},
): NarrativeFacts {
  const values: Record<string, string> = {
    distância: `${decimal(metrics.distanceMeters / 1_000, 2)} km`,
    'duração total': minutes(metrics.totalDurationMs),
  };
  if (metrics.stoppedDurationMs > 0) {
    values['tempo parado'] = minutes(metrics.stoppedDurationMs);
    values['tempo em movimento'] = minutes(metrics.movingDurationMs);
    if (metrics.totalDurationMs > 0) {
      const share = (metrics.stoppedDurationMs / metrics.totalDurationMs) * 100;
      values['percentual parado'] = `${decimal(share, 0)}%`;
    }
  }
  if (metrics.stopCount > 0) values['paradas longas'] = String(metrics.stopCount);
  if (metrics.averageSpeedMps > 0) {
    values['velocidade média em movimento'] = `${decimal(metrics.averageSpeedMps * 3.6, 1)} km/h`;
  }
  if (metrics.maximumSpeedMps > 0) {
    values['velocidade máxima'] = `${decimal(metrics.maximumSpeedMps * 3.6, 1)} km/h`;
  }
  if (options.fuel) {
    values['combustível estimado'] = `${decimal(options.fuel.liters, 2)} L`;
    values['custo estimado'] = `R$ ${decimal(options.fuel.cost, 2)}`;
  }
  const baseline = options.baseline;
  if (baseline && baseline.tripCount > 0) {
    values['viagens anteriores'] = String(baseline.tripCount);
    values['distância média anterior'] = `${decimal(baseline.averageDistanceMeters / 1_000, 2)} km`;
    values['percentual parado médio anterior'] =
      `${decimal(baseline.averageStoppedShare * 100, 0)}%`;
  }
  return { destinationLabel: options.destinationLabel ?? null, values };
}

/**
 * Every run of digits in the text, with the unit that follows it when there is one. A
 * separator only continues the number when digits follow it, so a figure ending a sentence
 * does not swallow the full stop and read as a different number than the one supplied.
 */
function numericTokens(text: string): string[] {
  return [...text.matchAll(/\d+(?:[.,]\d+)*\s*(?:km\/h|km|min|%|L\b|h\b)?/gi)].map((match) =>
    match[0].replace(/\s+/g, ' ').trim(),
  );
}

/**
 * Confirms the narrative only quotes figures it was given. The model is fluent, not
 * accountable: this is what keeps a generated sentence from asserting a distance nobody
 * measured. A narrative that fails is discarded, never corrected.
 */
export function narrativeQuotesOnlyKnownFacts(narrative: string, facts: NarrativeFacts): boolean {
  // Destinations are typed by hand and usually carry a street number, so the label's own
  // digits are quotable too — otherwise repeating the address would look like an invention.
  const quotable = [...Object.values(facts.values), ...numericTokens(facts.destinationLabel ?? '')];
  const allowed = new Set(
    quotable.flatMap((value) => {
      const lowered = value.toLowerCase();
      // A currency prefix is dropped so "R$ 8,79" also authorises the bare "8,79" the text
      // will contain. Only the prefix: a suffix is the unit, and dropping that would let
      // the same figure through under the wrong one.
      const withoutPrefix = lowered.replace(/^[^\d]+/, '');
      return [
        lowered,
        lowered.replace(/\s+/g, ''),
        withoutPrefix,
        withoutPrefix.replace(/\s+/g, ''),
      ];
    }),
  );
  return numericTokens(narrative).every((token) => {
    const normalized = token.toLowerCase();
    return allowed.has(normalized) || allowed.has(normalized.replace(/\s+/g, ''));
  });
}
