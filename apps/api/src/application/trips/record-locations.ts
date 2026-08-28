import type { LocationSample, TripSnapshot } from '@trip/shared';

import { calculateTripMetrics, type MetricRejection } from '../../domain/trips/trip-metrics.js';
import { buildTripSnapshot, TripOperationError } from './start-trip.js';
import type { PersistedLocation, TripRepository } from './trip-repository.js';

interface RecordLocationsResponse {
  acceptedClientPointIds: string[];
  rejectedClientPointIds: string[];
  rejectedPoints: MetricRejection[];
  snapshot: TripSnapshot;
}

function samePoint(existing: PersistedLocation, incoming: LocationSample): boolean {
  return (
    // Compared as an instant, not as text: the same fix serialised by a different client
    // is the same point, and rejecting it would strand every later point behind it.
    Date.parse(existing.recordedAt) === Date.parse(incoming.recordedAt) &&
    existing.latitude === incoming.latitude &&
    existing.longitude === incoming.longitude &&
    existing.accuracyM === incoming.accuracyM &&
    (existing.speedMps ?? null) === (incoming.speedMps ?? null) &&
    (existing.altitudeM ?? null) === (incoming.altitudeM ?? null)
  );
}

export class RecordLocationsService {
  constructor(private readonly repository: TripRepository) {}

  execute(
    userId: string,
    tripId: string,
    incoming: readonly LocationSample[],
  ): Promise<RecordLocationsResponse> {
    return this.repository.transaction(async (repository) => {
      const trip = await repository.lockById(tripId);
      if (!trip || trip.userId !== userId || trip.status !== 'ACTIVE') {
        throw new TripOperationError(409, 'TRIP_STATE_CONFLICT', 'A viagem não está ativa.');
      }
      const existing = await repository.getLocations(tripId);
      const byId = new Map(existing.map((point) => [point.clientPointId, point]));
      const retries: string[] = [];
      const newPoints: LocationSample[] = [];
      for (const point of incoming) {
        const prior = byId.get(point.clientPointId);
        if (prior) {
          if (!samePoint(prior, point)) {
            throw new TripOperationError(
              409,
              'TRIP_STATE_CONFLICT',
              'Um ponto repetido possui dados divergentes.',
            );
          }
          retries.push(point.clientPointId);
        } else {
          newPoints.push(point);
        }
      }

      const lastTimestamp = Date.parse(existing.at(-1)?.recordedAt ?? trip.startedAt);
      let previousTimestamp = lastTimestamp;
      for (const point of newPoints) {
        const timestamp = Date.parse(point.recordedAt);
        if (timestamp <= previousTimestamp) {
          throw new TripOperationError(
            409,
            'TRIP_STATE_CONFLICT',
            'Os pontos devem estar em ordem cronológica.',
          );
        }
        previousTimestamp = timestamp;
      }

      const filtered = calculateTripMetrics([...existing, ...newPoints]);
      const rejectedSet = new Set(filtered.rejectedPoints.map((point) => point.clientPointId));
      const newPointIds = new Set(newPoints.map((point) => point.clientPointId));
      const rejectedPoints = filtered.rejectedPoints.filter((point) =>
        newPointIds.has(point.clientPointId),
      );
      const acceptedNew = newPoints.filter((point) => !rejectedSet.has(point.clientPointId));
      await repository.insertLocations(tripId, acceptedNew);
      return {
        acceptedClientPointIds: [...retries, ...acceptedNew.map((point) => point.clientPointId)],
        rejectedClientPointIds: newPoints
          .filter((point) => rejectedSet.has(point.clientPointId))
          .map((point) => point.clientPointId),
        rejectedPoints,
        snapshot: await buildTripSnapshot(repository, tripId),
      };
    });
  }
}
