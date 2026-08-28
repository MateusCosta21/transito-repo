import { TripOperationError } from './start-trip.js';
import type { TripRepository } from './trip-repository.js';

/**
 * Discards a trip that should never have existed — started by mistake, or stranded because
 * it never gathered a point precise enough to finish. Cancelling deletes it outright: a trip
 * the user disowned should not reach the history, and leaving it active would block every
 * later trip, since a user may only have one.
 */
export class CancelTripService {
  constructor(private readonly repository: TripRepository) {}

  async execute(userId: string, tripId: string): Promise<void> {
    await this.repository.transaction(async (repository) => {
      const trip = await repository.lockById(tripId);
      // Another account's trip is reported missing, never forbidden.
      if (!trip || trip.userId !== userId) {
        throw new TripOperationError(404, 'TRIP_NOT_FOUND', 'Viagem não encontrada.');
      }
      if (trip.status !== 'ACTIVE') {
        throw new TripOperationError(
          409,
          'TRIP_STATE_CONFLICT',
          'Somente uma viagem em andamento pode ser cancelada.',
        );
      }
      await repository.deleteTrip(tripId);
    });
  }
}
