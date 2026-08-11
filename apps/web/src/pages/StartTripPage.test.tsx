import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import type { TripApi } from '../infrastructure/api/trip-api-client.js';
import type { LocationProvider } from '../infrastructure/location/location-provider.js';
import { LocationError } from '../infrastructure/location/location-provider.js';
import { StartTripPage } from './StartTripPage.js';

const point = {
  clientPointId: '00000000-0000-4000-8000-000000000001',
  latitude: -3.73,
  longitude: -38.52,
  recordedAt: '2026-08-10T12:00:00.000Z',
  accuracyM: 8,
};
const snapshot = {
  tripId: '10000000-0000-4000-8000-000000000001',
  status: 'ACTIVE',
  startedAt: point.recordedAt,
  finishedAt: null,
  metrics: {
    distanceMeters: 0,
    totalDurationMs: 0,
    movingDurationMs: 0,
    stoppedDurationMs: 0,
    averageSpeedMps: 0,
    maximumSpeedMps: 0,
    stopCount: 0,
  },
  acceptedPoints: [{ ...point, id: '1' }],
} as const;

function setup(
  apiOverrides: Partial<TripApi> = {},
  providerOverrides: Partial<LocationProvider> = {},
) {
  const startTrip = vi.fn().mockResolvedValue(snapshot);
  const getCurrentPosition = vi.fn().mockResolvedValue(point);
  const api = {
    getActiveTrip: vi.fn().mockResolvedValue(null),
    startTrip,
    ...apiOverrides,
  } as unknown as TripApi;
  const provider = {
    platform: 'web',
    supportsBackground: false,
    requestPermission: vi.fn().mockResolvedValue('granted'),
    getCurrentPosition,
    ...providerOverrides,
  } as unknown as LocationProvider;
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/start']}>
        <Routes>
          <Route path="/start" element={<StartTripPage api={api} locationProvider={provider} />} />
          <Route path="/active" element={<h1>Viagem em andamento</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { startTrip, getCurrentPosition };
}

function fillDestination() {
  fireEvent.change(screen.getByLabelText('Nome do destino'), {
    target: { value: 'Praia do Futuro' },
  });
  fireEvent.change(screen.getByLabelText('Latitude do destino'), { target: { value: '-3.719' } });
  fireEvent.change(screen.getByLabelText('Longitude do destino'), { target: { value: '-38.468' } });
}

describe('StartTripPage', () => {
  it('gets a real sample before sending the exact start payload', async () => {
    const { startTrip, getCurrentPosition } = setup();
    fillDestination();
    fireEvent.click(screen.getByRole('button', { name: 'Começar registro' }));
    await screen.findByRole('heading', { name: 'Viagem em andamento' });
    expect(getCurrentPosition.mock.invocationCallOrder[0]!).toBeLessThan(
      startTrip.mock.invocationCallOrder[0]!,
    );
    expect(startTrip).toHaveBeenCalledWith({
      destination: { label: 'Praia do Futuro', latitude: -3.719, longitude: -38.468 },
      firstLocation: point,
    });
  });

  it('shows progress while GPS is being obtained', async () => {
    setup({}, { getCurrentPosition: vi.fn(() => new Promise<never>(() => undefined)) });
    fillDestination();
    fireEvent.click(screen.getByRole('button', { name: 'Começar registro' }));
    expect(await screen.findByRole('button', { name: 'Buscando sinal GPS…' })).toBeDisabled();
  });

  it('keeps no active trip when permission is denied', async () => {
    const { startTrip } = setup({}, { requestPermission: vi.fn().mockResolvedValue('denied') });
    fillDestination();
    fireEvent.click(screen.getByRole('button', { name: 'Começar registro' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Libere o acesso à localização');
    expect(startTrip).not.toHaveBeenCalled();
  });

  it('shows permission recovery when the browser denies the GPS request itself', async () => {
    const denied = new LocationError('PERMISSION_DENIED', 'denied');
    const { startTrip } = setup(
      {},
      {
        requestPermission: vi.fn().mockResolvedValue('prompt'),
        getCurrentPosition: vi.fn().mockRejectedValue(denied),
      },
    );
    fillDestination();
    fireEvent.click(screen.getByRole('button', { name: 'Começar registro' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('Libere o acesso à localização');
    expect(startTrip).not.toHaveBeenCalled();
  });

  it('shows an actionable network failure', async () => {
    setup({ startTrip: vi.fn().mockRejectedValue(new TypeError('offline')) });
    fillDestination();
    fireEvent.click(screen.getByRole('button', { name: 'Começar registro' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não conseguimos criar a viagem. Confira sua conexão e tente novamente.',
    );
  });

  it('redirects an existing active trip without requesting GPS', async () => {
    const { getCurrentPosition } = setup({ getActiveTrip: vi.fn().mockResolvedValue(snapshot) });
    await screen.findByRole('heading', { name: 'Viagem em andamento' });
    await waitFor(() => expect(getCurrentPosition).not.toHaveBeenCalled());
  });

  it('rejects destination coordinates outside geographic bounds', async () => {
    const { startTrip } = setup();
    fillDestination();
    fireEvent.change(screen.getByLabelText('Latitude do destino'), { target: { value: '91' } });
    fireEvent.click(screen.getByRole('button', { name: 'Começar registro' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Latitude precisa estar entre -90 e 90',
    );
    expect(startTrip).not.toHaveBeenCalled();
  });
});
