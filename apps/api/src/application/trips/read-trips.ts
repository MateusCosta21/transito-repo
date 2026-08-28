import type { Destination, TripDetail, TripMetrics } from '@trip/shared';

import { toTripDetail } from './finish-trip.js';
import { TripOperationError } from './start-trip.js';
import type { TripRepository } from './trip-repository.js';

export interface TripHistoryItem {
  tripId: string;
  originLabel: string | null;
  destination: Destination | null;
  startedAt: string;
  finishedAt: string;
  metrics: TripMetrics;
}

export interface TripHistoryResponse {
  items: TripHistoryItem[];
  nextCursor: string | null;
}

function assertValidCursor(cursor: string): void {
  try {
    const decoded = JSON.parse(Buffer.from(cursor, 'base64url').toString('utf8')) as unknown;
    if (typeof decoded !== 'object' || decoded === null) throw new Error('invalid cursor');
    const value = decoded as Record<string, unknown>;
    if (
      typeof value.startedAt !== 'string' ||
      !Number.isFinite(Date.parse(value.startedAt)) ||
      typeof value.id !== 'string' ||
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value.id)
    ) {
      throw new Error('invalid cursor');
    }
  } catch {
    throw new TripOperationError(400, 'VALIDATION_ERROR', 'O cursor de paginação é inválido.');
  }
}

export class ListTripsService {
  constructor(private readonly repository: TripRepository) {}

  async execute(
    userId: string,
    options: { limit: number; cursor?: string | undefined },
  ): Promise<TripHistoryResponse> {
    if (options.cursor) assertValidCursor(options.cursor);
    const page = await this.repository.listFinished(userId, options);
    return {
      items: page.items.map((trip) => ({
        tripId: trip.tripId,
        originLabel: trip.originLabel,
        destination: trip.destination,
        startedAt: trip.startedAt,
        finishedAt: trip.finishedAt as string,
        metrics: trip.metrics,
      })),
      nextCursor: page.nextCursor,
    };
  }
}

export class GetTripDetailService {
  constructor(private readonly repository: TripRepository) {}

  async execute(userId: string, tripId: string): Promise<TripDetail> {
    const detail = await this.repository.getDetail(tripId);
    // Another account's trip is reported missing rather than forbidden: a 403 would confirm
    // the id exists.
    if (!detail || detail.userId !== userId) {
      throw new TripOperationError(404, 'TRIP_NOT_FOUND', 'Viagem não encontrada.');
    }
    return toTripDetail(detail);
  }
}
