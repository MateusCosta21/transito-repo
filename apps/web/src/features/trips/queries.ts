import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { LocationSample, StartTripRequest } from '@trip/shared';

import { tripApi, type TripApi } from '../../infrastructure/api/trip-api-client.js';

export const tripKeys = {
  active: ['trips', 'active'] as const,
  historyRoot: ['trips', 'history'] as const,
  history: (limit: number) => ['trips', 'history', limit] as const,
  detailRoot: ['trips', 'detail'] as const,
  detail: (id: string) => ['trips', 'detail', id] as const,
};

function useTripInvalidation() {
  const client = useQueryClient();
  return async () => {
    await Promise.all([
      client.invalidateQueries({ queryKey: tripKeys.active }),
      client.invalidateQueries({ queryKey: tripKeys.historyRoot }),
      client.invalidateQueries({ queryKey: tripKeys.detailRoot }),
    ]);
  };
}

export function useActiveTrip(api: TripApi = tripApi) {
  return useQuery({
    queryKey: tripKeys.active,
    queryFn: ({ signal }) => api.getActiveTrip(signal),
  });
}

export function useTripHistory(limit = 20, api: TripApi = tripApi) {
  return useInfiniteQuery({
    queryKey: tripKeys.history(limit),
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam, signal }) => api.listTrips(pageParam, limit, signal),
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
}

export function useTripDetail(id: string, api: TripApi = tripApi) {
  return useQuery({
    queryKey: tripKeys.detail(id),
    queryFn: ({ signal }) => api.getTrip(id, signal),
    enabled: Boolean(id),
  });
}

export function useStartTrip(api: TripApi = tripApi) {
  const invalidate = useTripInvalidation();
  return useMutation({
    mutationFn: (payload: StartTripRequest) => api.startTrip(payload),
    onSuccess: invalidate,
  });
}

export function useRecordLocations(api: TripApi = tripApi) {
  const invalidate = useTripInvalidation();
  return useMutation({
    mutationFn: ({ tripId, locations }: { tripId: string; locations: LocationSample[] }) =>
      api.recordLocations(tripId, locations),
    onSuccess: invalidate,
  });
}

export function useFinishTrip(api: TripApi = tripApi) {
  const invalidate = useTripInvalidation();
  return useMutation({
    mutationFn: (tripId: string) => api.finishTrip(tripId),
    onSuccess: invalidate,
  });
}
