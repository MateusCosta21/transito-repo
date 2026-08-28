import type {
  Account,
  Coordinates,
  Destination,
  FuelEstimate,
  LocationSample,
  TripMetrics,
  VehicleProfile,
} from '@trip/shared';

import type { DetectedStop } from '../../domain/trips/stop-detector.js';
import type { NarrativeBaseline } from '../../domain/trips/trip-narrative.js';
import type { GeneratedTripSummary } from './trip-summary-generator.js';

/**
 * The row the MVP shipped with. It has no credentials, so nobody can sign in as it; the
 * first registration claims it, which hands over every trip it already owns without
 * moving a row.
 */
export const LEGACY_USER_ID = '00000000-0000-4000-8000-000000000001';

export interface CreateAccountInput {
  email: string;
  displayName: string;
  passwordHash: string;
}

export interface StoredAccount extends Account {
  passwordHash: string;
}

export interface CreateTripInput {
  userId: string;
  startedAt: string;
  firstLocation: LocationSample;
  acceptFirstLocation?: boolean;
  originLabel?: string;
  destination?: Destination;
}

export interface TripRecord {
  tripId: string;
  userId: string;
  status: 'ACTIVE' | 'FINISHED';
  originLabel: string | null;
  destination: Destination | null;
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
  stops: readonly (DetectedStop & { kind: 'STOP' | 'PAUSE' })[];
  summary: GeneratedTripSummary;
  /** Absent when no vehicle profile was configured at the time the trip was finished. */
  fuel?: FuelEstimate | undefined;
}

export interface TripDetailRecord extends TripRecord {
  points: PersistedLocation[];
  stops: Array<DetectedStop & { id: string; kind: 'STOP' | 'PAUSE' }>;
  summary: GeneratedTripSummary | null;
  fuel: FuelEstimate | null;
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
  deleteTrip(tripId: string): Promise<void>;
  saveTripNarrative(tripId: string, narrative: string, model: string): Promise<void>;
  summariseEarlierTrips(userId: string, beforeTripId: string): Promise<NarrativeBaseline>;
  listFinished(
    userId: string,
    options: { limit: number; cursor?: string | undefined },
  ): Promise<HistoryPage>;
  getDetail(tripId: string): Promise<TripDetailRecord | null>;
  getVehicleProfile(userId: string): Promise<VehicleProfile | null>;
  saveVehicleProfile(userId: string, profile: VehicleProfile): Promise<void>;
  findAccountByEmail(email: string): Promise<StoredAccount | null>;
  findAccountById(userId: string): Promise<Account | null>;
  createAccount(input: CreateAccountInput): Promise<Account>;
  claimUnclaimedAccount(userId: string, input: CreateAccountInput): Promise<Account | null>;
}
