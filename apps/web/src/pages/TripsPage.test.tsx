import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import type { TripApi } from '../infrastructure/api/trip-api-client.js';
import { TripsPage } from './TripsPage.js';

const metrics = {
  distanceMeters: 12500,
  totalDurationMs: 3_600_000,
  movingDurationMs: 3_000_000,
  stoppedDurationMs: 600_000,
  averageSpeedMps: 4,
  maximumSpeedMps: 8,
  stopCount: 2,
};
const newest = {
  tripId: '10000000-0000-4000-8000-000000000002',
  originLabel: 'Fortaleza',
  destination: { label: 'Cumbuco', latitude: -3.62, longitude: -38.73 },
  startedAt: '2026-08-10T14:00:00.000Z',
  finishedAt: '2026-08-10T15:00:00.000Z',
  metrics,
};
const older = {
  ...newest,
  tripId: '10000000-0000-4000-8000-000000000001',
  destination: { label: 'Aquiraz', latitude: -3.9, longitude: -38.39 },
  startedAt: '2026-08-09T10:00:00.000Z',
};

function setup(listTrips: TripApi['listTrips']) {
  const api = { listTrips } as TripApi;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/trips']}>
        <Routes>
          <Route path="/trips" element={<TripsPage api={api} />} />
          <Route path="/trips/:id" element={<h1>Detalhe aberto</h1>} />
          <Route path="/start" element={<h1>Preparar viagem</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('TripsPage', () => {
  it('renders newest-first exact card fields and opens the selected persisted trip', async () => {
    setup(vi.fn().mockResolvedValue({ items: [newest, older], nextCursor: null }));
    const cards = await screen.findAllByRole('article');
    expect(cards[0]).toHaveTextContent('Cumbuco');
    expect(cards[1]).toHaveTextContent('Aquiraz');
    expect(cards[0]).toHaveTextContent('Fortaleza');
    expect(cards[0]).toHaveTextContent('12,5 km');
    expect(cards[0]).toHaveTextContent('1 h');
    expect(cards[0]).toHaveTextContent('2 paradas');
    fireEvent.click(screen.getByRole('link', { name: /Abrir viagem para Cumbuco/ }));
    expect(await screen.findByRole('heading', { name: 'Detalhe aberto' })).toBeVisible();
  });

  it('teaches the empty state and offers the start action', async () => {
    setup(vi.fn().mockResolvedValue({ items: [], nextCursor: null }));
    expect(await screen.findByText('Seu caderno ainda está em branco')).toBeVisible();
    fireEvent.click(screen.getByRole('link', { name: 'Registrar primeira viagem' }));
    expect(await screen.findByRole('heading', { name: 'Preparar viagem' })).toBeVisible();
  });

  it('shows a loading state while opening history', () => {
    setup(vi.fn(() => new Promise<never>(() => undefined)));
    expect(screen.getByRole('status')).toHaveTextContent('Abrindo seu caderno de bordo');
  });

  it('recovers a failed request through explicit retry', async () => {
    const request = vi
      .fn()
      .mockRejectedValueOnce(new TypeError('offline'))
      .mockResolvedValueOnce({ items: [newest], nextCursor: null });
    setup(request);
    fireEvent.click(await screen.findByRole('button', { name: 'Tentar carregar novamente' }));
    expect(await screen.findByText('Cumbuco')).toBeVisible();
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('loads the next opaque-cursor page', async () => {
    const request = vi
      .fn()
      .mockResolvedValueOnce({ items: [newest], nextCursor: 'cursor-2' })
      .mockResolvedValueOnce({ items: [older], nextCursor: null });
    setup(request);
    fireEvent.click(await screen.findByRole('button', { name: 'Carregar viagens anteriores' }));
    await screen.findByText('Aquiraz');
    await waitFor(() =>
      expect(request).toHaveBeenNthCalledWith(2, 'cursor-2', 20, expect.any(AbortSignal)),
    );
  });
});
