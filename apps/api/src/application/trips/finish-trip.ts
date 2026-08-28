import type { TripDetail } from '@trip/shared';

import { RadiusDurationStopDetector } from '../../domain/trips/stop-detector.js';
import { calculateTripMetrics } from '../../domain/trips/trip-metrics.js';
import { estimateFuel } from '../../domain/trips/fuel-estimate.js';
import { classifySegments, idleDurationMs } from '../../domain/trips/segments.js';
import { detectPauses } from '../../domain/trips/pause-detector.js';
import { buildNarrativeFacts } from '../../domain/trips/trip-narrative.js';
import { disabledNarrator, type TripNarrator } from '../../infrastructure/ai/index.js';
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
    summary: record.summary
      ? {
          generator: record.summary.generator,
          content: record.summary.content,
          narrative: record.summary.narrative ?? null,
          narrativeModel: record.summary.narrativeModel ?? null,
        }
      : null,
    fuel: record.fuel,
  };
}

/**
 * Runs work that must not delay the response. Injectable so tests can await the narration
 * instead of racing it.
 */
export type BackgroundRunner = (work: () => Promise<void>) => void;

const fireAndForget: BackgroundRunner = (work) => {
  void work().catch(() => undefined);
};

export class FinishTripService {
  constructor(
    private readonly repository: TripRepository,
    private readonly summaryGenerator: TripSummaryGenerator = new DeterministicTripSummaryGenerator(),
    private readonly narrator: TripNarrator = disabledNarrator,
    private readonly runInBackground: BackgroundRunner = fireAndForget,
  ) {}

  async execute(userId: string, tripId: string): Promise<TripDetail> {
    await this.repository.transaction(async (repository) => {
      const trip = await repository.lockById(tripId);
      if (!trip || trip.userId !== userId) {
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
      // Waits shorter than a mapped stop still shaped the drive, so they are stored beside
      // the stops and told apart by kind. A pause overlapping a stop would say the same
      // thing twice, so the stop wins that stretch.
      const pauses = detectPauses(points).filter(
        (pause) =>
          !stops.some(
            (stop) =>
              Date.parse(pause.startedAt) < Date.parse(stop.endedAt) &&
              Date.parse(stop.startedAt) < Date.parse(pause.endedAt),
          ),
      );
      const timeline = [
        ...stops.map((stop) => ({ ...stop, kind: 'STOP' as const })),
        ...pauses.map((pause) => ({ ...pause, sequence: 0, kind: 'PAUSE' as const })),
      ]
        .sort((left, right) => Date.parse(left.startedAt) - Date.parse(right.startedAt))
        .map((entry, index) => ({ ...entry, sequence: index }));
      // Stopped time is every moment the vehicle was not moving, not just the stops long
      // enough to mark on the map. A minute at a red light is idle time and is not a stop,
      // and city driving is mostly the former — measuring only the latter reported trips
      // that were a quarter stationary as having no stopped time at all.
      const stoppedDurationMs = idleDurationMs(classifySegments(points));
      const metricResult = calculateTripMetrics(points, {
        stoppedDurationMs,
        stopCount: stops.length,
      });
      const maximumAltitudeM = metricResult.acceptedPoints.reduce<number | null>(
        (maximum, point) =>
          point.altitudeM === null || point.altitudeM === undefined
            ? maximum
            : Math.max(maximum ?? point.altitudeM, point.altitudeM),
        null,
      );
      // Estimated against the profile as it stands now and then frozen onto the trip:
      // a later price correction must not rewrite what this trip cost. Computed before the
      // summary so the generated text and the stored figure can never disagree.
      const profile = await repository.getVehicleProfile(trip.userId);
      const fuel = profile ? estimateFuel(metricResult.acceptedPoints, profile) : undefined;
      const summary = this.summaryGenerator.generate({
        metrics: metricResult.metrics,
        originLabel: trip.originLabel,
        ...(trip.destination?.label ? { destinationLabel: trip.destination.label } : {}),
        maximumAltitudeM,
        ...(fuel ? { fuel } : {}),
      });
      await repository.saveFinalResult(tripId, {
        finishedAt: last.recordedAt,
        endLocation: { latitude: last.latitude, longitude: last.longitude },
        metrics: metricResult.metrics,
        stops: timeline,
        summary,
        fuel,
      });
    });
    const detail = await this.repository.getDetail(tripId);
    if (!detail) throw new Error('Finalized trip could not be read');
    // The note is written after the trip is already saved and never awaited: finishing a
    // trip cannot depend on a third-party service being up, or fast.
    this.runInBackground(() => this.writeNarrative(userId, detail));
    return toTripDetail(detail);
  }

  private async writeNarrative(userId: string, detail: TripDetailRecord): Promise<void> {
    const baseline = await this.repository.summariseEarlierTrips(userId, detail.tripId);
    const facts = buildNarrativeFacts(detail.metrics, {
      destinationLabel: detail.destination?.label ?? null,
      fuel: detail.fuel,
      baseline,
    });
    const narrative = await this.narrator.narrate(facts);
    if (narrative)
      await this.repository.saveTripNarrative(detail.tripId, narrative, 'claude-opus-5');
  }
}
