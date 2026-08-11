import type { Coordinates, LocationSample, TripMetrics } from '@trip/shared';

import type { DetectedStop } from '../../domain/trips/stop-detector.js';
import type { GeneratedTripSummary } from './trip-summary-generator.js';

export const DEMO_USER_ID = '00000000-0000-4000-8000-000000000001';

export interface CreateTripInput {
  userId: string;
  startedAt: string;
  firstLocation: LocationSample;
  originLabel?: string;
  destination?: Coordinates & { label?: string | undefined };
}

export interface TripRecord {
  tripId: string;
  userId: string;
  status: 'ACTIVE' | 'FINISHED';
  originLabel: string | null;
  destination: (Coordinates & { label?: string | undefined }) | null;
  startedAt: string;
  finishedAt: string | null;
  metrics: TripMetrics;
}

export interface PersistedLocation extends LocationSample {
  id: string;
}

export interface InsertLocationsResult {
  insertedClientPointIds: string[];
  duplicateClientPointIds: string[];
  divergentClientPointIds: string[];
}

export interface SaveFinalResultInput {
  finishedAt: string;
  endLocation: Coordinates;
  metrics: TripMetrics;
  stops: readonly DetectedStop[];
  summary: GeneratedTripSummary;
}

export interface TripDetailRecord extends TripRecord {
  points: PersistedLocation[];
  stops: Array<DetectedStop & { id: string }>;
  summary: GeneratedTripSummary | null;
}

export interface HistoryPage {
  items: TripRecord[];
  nextCursor: string | null;
}

export interface TripRepository {
  transaction<T>(work: (repository: TripRepository) => Promise<T>): Promise<T>;
  createTrip(input: CreateTripInput): Promise<TripRecord>;
  findActiveByUserId(userId: string): Promise<TripRecord | null>;
  findById(tripId: string): Promise<TripRecord | null>;
  lockById(tripId: string): Promise<TripRecord | null>;
  insertLocations(
    tripId: string,
    locations: readonly LocationSample[],
  ): Promise<InsertLocationsResult>;
  getLocations(tripId: string): Promise<PersistedLocation[]>;
  saveFinalResult(tripId: string, input: SaveFinalResultInput): Promise<void>;
  listFinished(
    userId: string,
    options: { limit: number; cursor?: string | undefined },
  ): Promise<HistoryPage>;
  getDetail(tripId: string): Promise<TripDetailRecord | null>;
}
