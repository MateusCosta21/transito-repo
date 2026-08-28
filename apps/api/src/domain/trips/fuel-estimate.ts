import {
  DEFAULT_SEGMENT_THRESHOLDS,
  classifySegments,
  type SegmentThresholds,
} from './segments.js';
import type { MetricPoint } from './trip-metrics.js';

export interface VehicleProfile {
  urbanKmPerLiter: number;
  highwayKmPerLiter: number;
  idleLitersPerHour: number;
  fuelPricePerLiter: number;
}

export interface FuelEstimate {
  liters: number;
  cost: number;
  urbanLiters: number;
  highwayLiters: number;
  idleLiters: number;
  idleDurationMs: number;
  fuelPricePerLiter: number;
}

export type FuelEstimateConfig = SegmentThresholds;

export const DEFAULT_FUEL_ESTIMATE_CONFIG = DEFAULT_SEGMENT_THRESHOLDS;

/**
 * Estimates fuel from the recorded track and the constants only the driver knows.
 *
 * The estimate is deterministic and stays an estimate: no sensor reports consumption,
 * so every litre here comes from measured distance and duration multiplied by figures
 * the user supplied. Segments are charged individually — idle time burns fuel without
 * distance, and urban and highway stretches burn it at different rates — because a trip
 * average would hide exactly the difference that makes the number worth showing.
 */
export function estimateFuel(
  points: readonly MetricPoint[],
  profile: VehicleProfile,
  config: FuelEstimateConfig = DEFAULT_FUEL_ESTIMATE_CONFIG,
): FuelEstimate {
  let urbanLiters = 0;
  let highwayLiters = 0;
  let idleLiters = 0;
  let idleDurationMs = 0;

  for (const segment of classifySegments(points, config)) {
    const distanceKm = segment.distanceMeters / 1_000;
    if (segment.kind === 'idle') {
      idleDurationMs += segment.elapsedMs;
      idleLiters += profile.idleLitersPerHour * (segment.elapsedMs / 3_600_000);
    } else if (segment.kind === 'highway') {
      highwayLiters += distanceKm / profile.highwayKmPerLiter;
    } else {
      urbanLiters += distanceKm / profile.urbanKmPerLiter;
    }
  }

  const liters = urbanLiters + highwayLiters + idleLiters;
  return {
    liters,
    cost: liters * profile.fuelPricePerLiter,
    urbanLiters,
    highwayLiters,
    idleLiters,
    idleDurationMs,
    fuelPricePerLiter: profile.fuelPricePerLiter,
  };
}
