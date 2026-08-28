import { GPS_MAX_ACCURACY_METERS, type StartTripRequest, type TripSnapshot } from '@trip/shared';

import { calculateTripMetrics } from '../../domain/trips/trip-metrics.js';
import type { TripRepository } from './trip-repository.js';

export class TripOperationError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
  }
}

function isUniqueViolation(error: unknown): boolean {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === '23505';
}

async function snapshot(repository: TripRepository, tripId: string): Promise<TripSnapshot> {
  const [trip, points] = await Promise.all([
    repository.findById(tripId),
    repository.getLocations(tripId),
  ]);
  if (!trip) throw new TripOperationError(404, 'TRIP_NOT_FOUND', 'Viagem não encontrada.');
  return {
    tripId: trip.tripId,
    status: trip.status,
    startedAt: trip.startedAt,
    finishedAt: trip.finishedAt,
    metrics: trip.status === 'ACTIVE' ? calculateTripMetrics(points).metrics : trip.metrics,
    acceptedPoints: points,
  };
}

export class StartTripService {
  constructor(private readonly repository: TripRepository) {}

  async execute(userId: string, input: StartTripRequest): Promise<TripSnapshot> {
    try {
      const trip = await this.repository.createTrip({
        userId,
        startedAt: input.firstLocation.recordedAt,
        firstLocation: input.firstLocation,
        acceptFirstLocation: input.firstLocation.accuracyM <= GPS_MAX_ACCURACY_METERS,
        ...(input.originLabel ? { originLabel: input.originLabel } : {}),
        ...(input.destination ? { destination: input.destination } : {}),
      });
      return snapshot(this.repository, trip.tripId);
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw new TripOperationError(
          409,
          'TRIP_STATE_CONFLICT',
          'Já existe uma viagem em andamento.',
        );
      }
      throw error;
    }
  }
}

export class GetActiveTripService {
  constructor(private readonly repository: TripRepository) {}

  async execute(userId: string): Promise<TripSnapshot | null> {
    const trip = await this.repository.findActiveByUserId(userId);
    return trip ? snapshot(this.repository, trip.tripId) : null;
  }
}

export { snapshot as buildTripSnapshot };
