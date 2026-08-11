import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { renderHook, waitFor } from '@testing-library/react';
import type { ReactNode } from 'react';
import { describe, expect, it, vi } from 'vitest';

import type { TripApi } from '../../infrastructure/api/trip-api-client.js';
import { tripKeys, useFinishTrip, useStartTrip } from './queries.js';

function wrapper(client: QueryClient) {
  return ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

describe('trip query mutations', () => {
  it.each([
    ['start', useStartTrip],
    ['finish', useFinishTrip],
  ] as const)('invalidates active, history and detail after %s', async (_name, useMutationHook) => {
    const startTrip = vi.fn().mockResolvedValue({ tripId: '10000000-0000-4000-8000-000000000001' });
    const finishTrip = vi
      .fn()
      .mockResolvedValue({ tripId: '10000000-0000-4000-8000-000000000001' });
    const api = { startTrip, finishTrip } as unknown as TripApi;
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const invalidate = vi.spyOn(client, 'invalidateQueries');
    const { result } = renderHook(() => useMutationHook(api), { wrapper: wrapper(client) });

    if (_name === 'start') result.current.mutate({ firstLocation: {} } as never);
    else result.current.mutate('10000000-0000-4000-8000-000000000001' as never);
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    expect(invalidate).toHaveBeenCalledWith({ queryKey: tripKeys.active });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: tripKeys.historyRoot });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: tripKeys.detailRoot });
  });
});
