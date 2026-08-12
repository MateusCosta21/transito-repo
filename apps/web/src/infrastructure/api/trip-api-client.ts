import {
  errorResponseSchema,
  recordLocationsResponseSchema,
  tripDetailSchema,
  tripHistoryResponseSchema,
  tripSnapshotSchema,
  type LocationSample,
  type RecordLocationsResponse,
  type StartTripRequest,
  type TripDetail,
  type TripHistoryResponse,
  type TripSnapshot,
} from '@trip/shared';
import type { ZodType } from 'zod';

export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export interface TripApi {
  startTrip(payload: StartTripRequest, signal?: AbortSignal): Promise<TripSnapshot>;
  getActiveTrip(signal?: AbortSignal): Promise<TripSnapshot | null>;
  recordLocations(
    tripId: string,
    locations: LocationSample[],
    signal?: AbortSignal,
  ): Promise<RecordLocationsResponse>;
  finishTrip(tripId: string, signal?: AbortSignal): Promise<TripDetail>;
  listTrips(cursor?: string, limit?: number, signal?: AbortSignal): Promise<TripHistoryResponse>;
  getTrip(tripId: string, signal?: AbortSignal): Promise<TripDetail>;
}

export class TripApiClient implements TripApi {
  constructor(
    private readonly baseUrl = typeof import.meta.env.VITE_API_URL === 'string'
      ? import.meta.env.VITE_API_URL
      : '/api/v1',
    private readonly fetcher: typeof fetch = globalThis.fetch.bind(globalThis),
  ) {}

  startTrip(payload: StartTripRequest, signal?: AbortSignal) {
    return this.request('/trips', tripSnapshotSchema, {
      method: 'POST',
      body: JSON.stringify(payload),
      ...(signal ? { signal } : {}),
    });
  }

  getActiveTrip(signal?: AbortSignal) {
    return this.request(
      '/trips/active',
      tripSnapshotSchema,
      { ...(signal ? { signal } : {}) },
      true,
    );
  }

  recordLocations(tripId: string, locations: LocationSample[], signal?: AbortSignal) {
    return this.request(
      `/trips/${encodeURIComponent(tripId)}/locations`,
      recordLocationsResponseSchema,
      {
        method: 'POST',
        body: JSON.stringify({ locations }),
        ...(signal ? { signal } : {}),
      },
    );
  }

  finishTrip(tripId: string, signal?: AbortSignal) {
    return this.request(`/trips/${encodeURIComponent(tripId)}/finish`, tripDetailSchema, {
      method: 'POST',
      body: '{}',
      ...(signal ? { signal } : {}),
    });
  }

  listTrips(cursor?: string, limit = 20, signal?: AbortSignal) {
    const search = new URLSearchParams({ limit: String(limit) });
    if (cursor) search.set('cursor', cursor);
    return this.request(`/trips?${search.toString()}`, tripHistoryResponseSchema, {
      ...(signal ? { signal } : {}),
    });
  }

  getTrip(tripId: string, signal?: AbortSignal) {
    return this.request(`/trips/${encodeURIComponent(tripId)}`, tripDetailSchema, {
      ...(signal ? { signal } : {}),
    });
  }

  private request<T>(
    path: string,
    schema: ZodType<T>,
    init: RequestInit,
    nullable?: false,
  ): Promise<T>;
  private request<T>(
    path: string,
    schema: ZodType<T>,
    init: RequestInit,
    nullable: true,
  ): Promise<T | null>;
  private async request<T>(
    path: string,
    schema: ZodType<T>,
    init: RequestInit,
    nullable = false,
  ): Promise<T | null> {
    const response = await this.fetcher(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      },
    });
    if (nullable && response.status === 204) return null;
    const body: unknown = await response.json().catch(() => undefined);
    if (!response.ok) {
      const parsed = errorResponseSchema.safeParse(body);
      if (parsed.success) {
        throw new ApiError(
          response.status,
          parsed.data.error.code,
          parsed.data.error.message,
          parsed.data.error.requestId,
        );
      }
      throw new ApiError(
        response.status,
        'DEPENDENCY_UNAVAILABLE',
        'A API devolveu uma resposta inválida. Tente novamente.',
      );
    }
    const parsed = schema.safeParse(body);
    if (!parsed.success)
      throw new ApiError(
        response.status,
        'DEPENDENCY_UNAVAILABLE',
        'A API devolveu dados inválidos. Tente novamente.',
      );
    return parsed.data;
  }
}

export const tripApi = new TripApiClient();
