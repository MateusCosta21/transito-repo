import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ApiError, type TripApi } from '../infrastructure/api/trip-api-client.js';
import type { LocationProvider } from '../infrastructure/location/location-provider.js';
import { LocationError } from '../infrastructure/location/location-provider.js';
import { StartTripPage } from './StartTripPage.js';
import type { DestinationResolver } from '../infrastructure/location/destination-resolver.js';
import { readActiveDestination } from '../features/trips/waze.js';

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
  nativeOptions: {
    resolver?: DestinationResolver;
  } = {},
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
          <Route
            path="/start"
            element={<StartTripPage api={api} locationProvider={provider} {...nativeOptions} />}
          />
          <Route path="/active" element={<h1>Viagem em andamento</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return { startTrip, getCurrentPosition };
}

function fillDestination() {
  fireEvent.change(screen.getByLabelText('Para onde você vai?'), {
    target: { value: '  Praia do Futuro, Fortaleza - CE  ' },
  });
}

describe('StartTripPage', () => {
  afterEach(() => vi.useRealTimers());

  it('gets a real sample before sending the exact start payload', async () => {
    const { startTrip, getCurrentPosition } = setup();
    fillDestination();
    fireEvent.click(screen.getByRole('button', { name: 'Começar registro' }));
    await screen.findByRole('heading', { name: 'Viagem em andamento' });
    expect(getCurrentPosition.mock.invocationCallOrder[0]!).toBeLessThan(
      startTrip.mock.invocationCallOrder[0]!,
    );
    expect(startTrip).toHaveBeenCalledWith({
      destination: { label: 'Praia do Futuro, Fortaleza - CE' },
      firstLocation: point,
    });
    expect(screen.queryByLabelText(/Latitude do destino/i)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(/Longitude do destino/i)).not.toBeInTheDocument();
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

  it('shows the GPS recovery message when location acquisition times out', async () => {
    const timeout = new LocationError(
      'TIMEOUT',
      'O GPS demorou para responder. Vá para uma área aberta e tente novamente.',
    );
    setup({}, { getCurrentPosition: vi.fn().mockRejectedValue(timeout) });
    fillDestination();
    fireEvent.click(screen.getByRole('button', { name: 'Começar registro' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('O GPS demorou para responder');
  });

  it('shows an actionable network failure', async () => {
    setup({ startTrip: vi.fn().mockRejectedValue(new TypeError('offline')) });
    fillDestination();
    fireEvent.click(screen.getByRole('button', { name: 'Começar registro' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não conseguimos criar a viagem. Confira sua conexão e tente novamente.',
    );
  });

  it('starts the trip when the initial GPS reading is coarse', async () => {
    const coarsePoint = { ...point, accuracyM: 5_000 };
    const startTrip = vi.fn().mockResolvedValue({ ...snapshot, acceptedPoints: [] });
    setup({ startTrip }, { getCurrentPosition: vi.fn().mockResolvedValue(coarsePoint) });
    fillDestination();
    fireEvent.click(screen.getByRole('button', { name: 'Começar registro' }));

    await screen.findByRole('heading', { name: 'Viagem em andamento' });
    expect(startTrip).toHaveBeenCalledWith({
      destination: { label: 'Praia do Futuro, Fortaleza - CE' },
      firstLocation: coarsePoint,
    });
  });

  it('persists the native trip and destination before handing off to Waze', async () => {
    const destination = {
      label: 'Praia do Futuro, Fortaleza - CE',
      latitude: -3.72,
      longitude: -38.46,
    };
    const resolver = {
      resolve: vi.fn().mockResolvedValue(destination),
      suggest: vi.fn().mockResolvedValue([]),
    };
    const { startTrip } = setup(
      {},
      { platform: 'capacitor', supportsBackground: true },
      { resolver },
    );
    fillDestination();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir Waze' }));
    await screen.findByRole('heading', { name: 'Viagem em andamento' });
    expect(startTrip).toHaveBeenCalledWith({
      destination: {
        label: 'Praia do Futuro, Fortaleza - CE',
        latitude: -3.72,
        longitude: -38.46,
      },
      firstLocation: point,
    });
    expect(resolver.resolve).toHaveBeenCalledWith('Praia do Futuro, Fortaleza - CE');
    expect(readActiveDestination(snapshot.tripId)).toEqual(destination);
    localStorage.clear();
  });

  it('blocks the native handoff when notification permission is denied', async () => {
    const resolver = {
      resolve: vi.fn().mockResolvedValue({ label: 'Praia do Futuro, Fortaleza - CE' }),
      suggest: vi.fn().mockResolvedValue([]),
    };
    const { startTrip } = setup(
      {},
      {
        platform: 'capacitor',
        supportsBackground: true,
        requestPermission: vi.fn().mockResolvedValue('denied'),
      },
      { resolver },
    );
    fillDestination();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir Waze' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Libere localização precisa e notificações para registrar a viagem com o Waze aberto.',
    );
    expect(startTrip).not.toHaveBeenCalled();
  });

  it.each([
    ['zero', 0],
    ['not finite', Number.NaN],
  ])('does not call the API when initial GPS accuracy is %s', async (_case, accuracyM) => {
    const { startTrip } = setup(
      {},
      {
        getCurrentPosition: vi.fn().mockResolvedValue({ ...point, accuracyM }),
      },
    );
    fillDestination();
    fireEvent.click(screen.getByRole('button', { name: 'Começar registro' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'O GPS retornou uma leitura inválida',
    );
    expect(startTrip).not.toHaveBeenCalled();
  });

  it('explains an API location rejection instead of reporting a connection failure', async () => {
    setup({
      startTrip: vi
        .fn()
        .mockRejectedValue(
          new ApiError(400, 'LOCATION_INVALID', 'A localização inicial é inválida.'),
        ),
    });
    fillDestination();
    fireEvent.click(screen.getByRole('button', { name: 'Começar registro' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Não foi possível validar sua localização',
    );
  });

  it('redirects an existing active trip without requesting GPS', async () => {
    const { getCurrentPosition } = setup({ getActiveTrip: vi.fn().mockResolvedValue(snapshot) });
    await screen.findByRole('heading', { name: 'Viagem em andamento' });
    await waitFor(() => expect(getCurrentPosition).not.toHaveBeenCalled());
  });

  it('shows a single address field instead of technical destination coordinates', async () => {
    const { startTrip } = setup();
    expect(screen.getByLabelText('Para onde você vai?')).toHaveAttribute(
      'placeholder',
      'Praia do Futuro, Fortaleza - CE',
    );
    expect(screen.queryByText(/latitude|longitude/i)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Começar registro' }));
    await waitFor(() => expect(startTrip).not.toHaveBeenCalled());
  });

  it('suggests addresses once typing settles and reuses the picked coordinates', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const suggest = vi.fn().mockResolvedValue([
      { label: 'Av. Beira Mar, 1000 - Meireles, Fortaleza', latitude: -3.72, longitude: -38.49 },
      { label: 'Av. Beira Mar, 2000 - Mucuripe, Fortaleza', latitude: -3.72, longitude: -38.47 },
    ]);
    const resolve = vi.fn();
    const { startTrip } = setup(
      {},
      { platform: 'capacitor', supportsBackground: true },
      { resolver: { resolve, suggest } },
    );

    fireEvent.change(screen.getByLabelText('Para onde você vai?'), {
      target: { value: 'Beira Mar' },
    });
    await act(() => {
      vi.advanceTimersByTime(400);
      return Promise.resolve();
    });

    expect(suggest).toHaveBeenCalledWith('Beira Mar');
    const options = await screen.findAllByRole('option');
    expect(options).toHaveLength(2);

    fireEvent.click(options[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Abrir Waze' }));

    await waitFor(() => expect(startTrip).toHaveBeenCalled());
    // The suggestion already carried coordinates, so no second lookup was needed.
    expect(resolve).not.toHaveBeenCalled();
    const payload = startTrip.mock.calls[0]?.[0] as { destination: unknown };
    expect(payload.destination).toEqual({
      label: 'Av. Beira Mar, 1000 - Meireles, Fortaleza',
      latitude: -3.72,
      longitude: -38.49,
    });
  });

  it('asks for nothing while the query is too short to mean anything', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const suggest = vi.fn().mockResolvedValue([]);
    setup(
      {},
      { platform: 'capacitor', supportsBackground: true },
      {
        resolver: { resolve: vi.fn(), suggest },
      },
    );

    fireEvent.change(screen.getByLabelText('Para onde você vai?'), { target: { value: 'Bei' } });
    await act(() => {
      vi.advanceTimersByTime(400);
      return Promise.resolve();
    });

    expect(suggest).not.toHaveBeenCalled();
    expect(screen.queryByRole('listbox')).toBeNull();
  });
});
