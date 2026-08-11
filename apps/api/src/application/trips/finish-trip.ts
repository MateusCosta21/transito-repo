import type { TripDetail } from '@trip/shared';

import { RadiusDurationStopDetector } from '../../domain/trips/stop-detector.js';
import { calculateTripMetrics } from '../../domain/trips/trip-metrics.js';
import { TripOperationError } from './start-trip.js';
import {
  DeterministicTripSummaryGenerator,
  type TripSummaryGenerator,
} from './trip-summary-generator.js';
import type { TripDetailRecord, TripRepository } from './trip-repository.js';

const stopDetector = new RadiusDurationStopDetector({
  minimumDurationMs: 180_000,
  radiusMeters: 35,
  maximumSpeedMps: 1.5,
});

export function toTripDetail(record: TripDetailRecord): TripDetail {
  return {
    tripId: record.tripId,
    status: record.status,
    originLabel: record.originLabel,
    destination: record.destination,
    startedAt: record.startedAt,
    finishedAt: record.finishedAt,
    metrics: record.metrics,
    acceptedPoints: record.points,
    stops: record.stops,
    summary: record.summary,
  };
}

export class FinishTripService {
  constructor(
    private readonly repository: TripRepository,
    private readonly summaryGenerator: TripSummaryGenerator = new DeterministicTripSummaryGenerator(),
  ) {}

  async execute(tripId: string): Promise<TripDetail> {
    await this.repository.transaction(async (repository) => {
      const trip = await repository.lockById(tripId);
      if (!trip) {
        throw new TripOperationError(409, 'TRIP_STATE_CONFLICT', 'A viagem não está ativa.');
      }
      if (trip.status === 'FINISHED') {
        return;
      }

      const points = await repository.getLocations(tripId);
      const last = points.at(-1);
      if (!last)
        throw new TripOperationError(
          409,
          'TRIP_STATE_CONFLICT',
          'A viagem não possui localização.',
        );
      const stops = stopDetector.detect(points);
      const metricResult = calculateTripMetrics(points, {
        stoppedDurationMs: stops.reduce((total, stop) => total + stop.durationMs, 0),
        stopCount: stops.length,
      });
      const maximumAltitudeM = metricResult.acceptedPoints.reduce<number | null>(
        (maximum, point) =>
          point.altitudeM === null || point.altitudeM === undefined
            ? maximum
            : Math.max(maximum ?? point.altitudeM, point.altitudeM),
        null,
      );
      const summary = this.summaryGenerator.generate({
        metrics: metricResult.metrics,
        originLabel: trip.originLabel,
        ...(trip.destination?.label ? { destinationLabel: trip.destination.label } : {}),
        maximumAltitudeM,
      });
      await repository.saveFinalResult(tripId, {
        finishedAt: last.recordedAt,
        endLocation: { latitude: last.latitude, longitude: last.longitude },
        metrics: metricResult.metrics,
        stops,
        summary,
      });
    });
    const detail = await this.repository.getDetail(tripId);
    if (!detail) throw new Error('Finalized trip could not be read');
    return toTripDetail(detail);
  }
}
