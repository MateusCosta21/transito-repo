import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import { ApiError, type TripApi } from '../infrastructure/api/trip-api-client.js';
import type { LocationProvider } from '../infrastructure/location/location-provider.js';
import { LocationError } from '../infrastructure/location/location-provider.js';
import { StartTripPage } from './StartTripPage.js';
import type { DestinationResolver } from '../infrastructure/location/destination-resolver.js';
import type { openWaze } from '../features/trips/waze.js';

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
    navigateToDestination?: typeof openWaze;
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

  it('opens Waze first and starts the native trip only after confirmed movement', async () => {
    let emit: (sample: typeof point) => void = () => undefined;
    const stop = vi.fn().mockResolvedValue(undefined);
    const watch = vi.fn((_options, onSample: typeof emit) => {
      emit = onSample;
      return Promise.resolve({ stop });
    });
    const resolver = {
      resolve: vi.fn().mockResolvedValue({
        label: 'Praia do Futuro, Fortaleza - CE',
        latitude: -3.72,
        longitude: -38.46,
      }),
    };
    let confirmNavigationOpened: () => void = () => undefined;
    const navigationOpened = new Promise<void>((resolve) => {
      confirmNavigationOpened = resolve;
    });
    const navigateToDestination = vi.fn().mockReturnValue(navigationOpened);
    const { startTrip } = setup(
      {},
      { platform: 'capacitor', supportsBackground: true, watch },
      { resolver, navigateToDestination },
    );
    fillDestination();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir Waze' }));
    expect(
      await screen.findByText(/O registro começa quando o carro realmente se mover/),
    ).toBeVisible();
    expect(navigateToDestination).toHaveBeenCalledWith({
      label: 'Praia do Futuro, Fortaleza - CE',
    });
    expect(startTrip).not.toHaveBeenCalled();

    emit({ ...point, longitude: -38.51996, recordedAt: '2026-08-10T12:00:10.000Z' });
    await waitFor(() => expect(startTrip).not.toHaveBeenCalled());
    emit({ ...point, longitude: -38.5195, recordedAt: '2026-08-10T12:00:20.000Z' });
    await act(async () => {
      await new Promise((resolve) => window.setTimeout(resolve, 0));
    });
    expect(startTrip).not.toHaveBeenCalled();
    confirmNavigationOpened();
    await screen.findByRole('heading', { name: 'Viagem em andamento' });
    expect(startTrip).toHaveBeenCalledWith({
      destination: {
        label: 'Praia do Futuro, Fortaleza - CE',
        latitude: -3.72,
        longitude: -38.46,
      },
      firstLocation: {
        ...point,
        longitude: -38.51996,
        recordedAt: '2026-08-10T12:00:10.000Z',
      },
    });
    expect(stop).toHaveBeenCalledTimes(1);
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
});
