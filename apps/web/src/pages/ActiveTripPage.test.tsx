import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import type { LocationSample, TrackingOptions } from '@trip/shared';

import type { LocalPointQueue } from '../features/trips/local-point-queue.js';
import type { TripApi } from '../infrastructure/api/trip-api-client.js';
import type {
  LocationProvider,
  LocationWatch,
} from '../infrastructure/location/location-provider.js';
import { ActiveTripPage } from './ActiveTripPage.js';
import { storeActiveDestination } from '../features/trips/waze.js';
import type { openWaze } from '../features/trips/waze.js';
import type { NativeBackgroundUploadGateway } from '../infrastructure/location/native-background-upload.js';

vi.mock('../components/TripMap.js', () => ({
  TripMap: ({ onTileError, points }: { onTileError: () => void; points: unknown[] }) => (
    <div data-testid="map" data-points={points.length}>
      <button onClick={onTileError}>Falhar mapa</button>
    </div>
  ),
}));

const point = {
  id: '1',
  clientPointId: '00000000-0000-4000-8000-000000000001',
  latitude: -3.73,
  longitude: -38.52,
  recordedAt: '2026-08-10T12:00:00.000Z',
  accuracyM: 8,
};
const base = {
  tripId: '10000000-0000-4000-8000-000000000001',
  status: 'ACTIVE' as const,
  startedAt: point.recordedAt,
  finishedAt: null,
  metrics: {
    distanceMeters: 1250,
    totalDurationMs: 300000,
    movingDurationMs: 240000,
    stoppedDurationMs: 60000,
    averageSpeedMps: 5.2,
    maximumSpeedMps: 8,
    stopCount: 1,
  },
  acceptedPoints: [point],
};

function setup(
  pendingSamples: LocationSample[] = [],
  initialSnapshot = base,
  routeState: { launchWaze?: boolean } | null = null,
  navigateToDestination?: typeof openWaze,
) {
  let onSample: ((sample: Omit<typeof point, 'id'>) => void) | undefined;
  const stop = vi.fn().mockResolvedValue(undefined);
  const watch = vi.fn(
    (_options: TrackingOptions, sampleHandler: (sample: LocationSample) => void) => {
      onSample = sampleHandler;
      return Promise.resolve({ stop } as LocationWatch);
    },
  );
  const refreshed = {
    ...base,
    metrics: {
      ...base.metrics,
      distanceMeters: 2500,
      totalDurationMs: 360000,
      movingDurationMs: 300000,
      stoppedDurationMs: 60000,
      stopCount: 2,
    },
    acceptedPoints: [
      point,
      { ...point, id: '2', clientPointId: '00000000-0000-4000-8000-000000000002', latitude: -3.7 },
    ],
  };
  const getActiveTrip = vi.fn().mockResolvedValueOnce(initialSnapshot).mockResolvedValue(refreshed);
  const finishTrip = vi.fn().mockResolvedValue({ ...refreshed, status: 'FINISHED' });
  const api = { getActiveTrip, finishTrip } as unknown as TripApi;
  const enqueue = vi.fn().mockResolvedValue(undefined);
  const flush = vi.fn().mockResolvedValue({ status: 'flushed', acknowledged: 1, pending: 0 });
  const list = vi.fn().mockResolvedValue(pendingSamples);
  const queue = { enqueue, flush, list } as unknown as LocalPointQueue;
  const provider = {
    platform: 'web',
    supportsBackground: false,
    watch,
  } as unknown as LocationProvider;
  const configureBackgroundUpload = vi.fn().mockResolvedValue(undefined);
  const backgroundUpload = {
    configure: configureBackgroundUpload,
  } satisfies NativeBackgroundUploadGateway;
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const view = render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[{ pathname: '/active', state: routeState }]}>
        <Routes>
          <Route
            path="/active"
            element={
              <ActiveTripPage
                api={api}
                locationProvider={provider}
                queue={queue}
                backgroundUpload={backgroundUpload}
                {...(navigateToDestination ? { navigateToDestination } : {})}
              />
            }
          />
          <Route path="/trips/:id" element={<h1>Registro finalizado</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return {
    ...view,
    stop,
    watch,
    enqueue,
    flush,
    finishTrip,
    getActiveTrip,
    configureBackgroundUpload,
    emit: (value: Omit<typeof point, 'id'>) => onSample?.(value),
  };
}

describe('ActiveTripPage', () => {
  it('starts the GPS watch before automatically handing the active trip to Waze', async () => {
    const navigateToDestination = vi.fn().mockResolvedValue(undefined);
    const destination = {
      label: 'Praia do Futuro, Fortaleza - CE',
      latitude: -3.72,
      longitude: -38.46,
    };
    storeActiveDestination(base.tripId, destination);

    const { watch, configureBackgroundUpload } = setup(
      [],
      base,
      { launchWaze: true },
      navigateToDestination,
    );

    await waitFor(() => expect(navigateToDestination).toHaveBeenCalledWith(destination));
    expect(configureBackgroundUpload).toHaveBeenCalledWith(base.tripId);
    expect(configureBackgroundUpload.mock.invocationCallOrder[0]!).toBeLessThan(
      watch.mock.invocationCallOrder[0]!,
    );
    expect(watch.mock.invocationCallOrder[0]!).toBeLessThan(
      navigateToDestination.mock.invocationCallOrder[0]!,
    );
    expect(screen.getByRole('heading', { name: 'Viagem em andamento' })).toBeVisible();
    localStorage.clear();
  });

  it('waits for a precise point and never queues coarse watch readings', async () => {
    const waiting = {
      ...base,
      metrics: {
        distanceMeters: 0,
        totalDurationMs: 0,
        movingDurationMs: 0,
        stoppedDurationMs: 0,
        averageSpeedMps: 0,
        maximumSpeedMps: 0,
        stopCount: 0,
      },
      acceptedPoints: [],
    };
    const { emit, enqueue, flush } = setup([], waiting);
    expect(await screen.findByText(/Aguardando um sinal GPS preciso/)).toBeVisible();

    const coarse = {
      ...point,
      clientPointId: '00000000-0000-4000-8000-000000000010',
      recordedAt: '2026-08-10T12:00:10.000Z',
      accuracyM: 5_000,
    };
    delete (coarse as Partial<typeof point>).id;
    act(() => emit(coarse));
    await waitFor(() => expect(enqueue).not.toHaveBeenCalled());
    expect(flush).not.toHaveBeenCalled();

    const precise = {
      ...coarse,
      clientPointId: '00000000-0000-4000-8000-000000000011',
      recordedAt: '2026-08-10T12:00:20.000Z',
      accuracyM: 8,
    };
    act(() => emit(precise));
    await waitFor(() => expect(enqueue).toHaveBeenCalledWith(base.tripId, precise));
    expect(flush).toHaveBeenCalled();
  });

  it('shows accepted metrics/path and updates only after queued synchronization', async () => {
    const now = vi.spyOn(Date, 'now').mockReturnValue(Date.parse(base.startedAt) + 300_000);
    const { emit, enqueue, flush } = setup();
    const metrics = await screen.findByRole('region', { name: 'Métricas da viagem' });
    expect(screen.getByRole('heading', { name: 'Viagem em andamento' })).toBeVisible();
    expect(within(metrics).getByText('00:05:00')).toBeVisible();
    expect(within(metrics).getByText('1,25 km')).toBeVisible();
    expect(within(metrics).getByText('00:04:00')).toBeVisible();
    expect(within(metrics).getByText('00:01:00')).toBeVisible();
    expect(within(metrics).getByText('1')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Finalizar viagem' })).toBeEnabled();
    expect(screen.getByTestId('map')).toHaveAttribute('data-points', '1');
    const next = {
      ...point,
      clientPointId: '00000000-0000-4000-8000-000000000002',
      latitude: -3.7,
      recordedAt: '2026-08-10T12:00:10.000Z',
    };
    delete (next as Partial<typeof point>).id;
    act(() => {
      emit(next);
    });
    await waitFor(() => expect(within(metrics).getByText('2,5 km')).toBeVisible());
    expect(within(metrics).getByText('00:06:00')).toBeVisible();
    expect(within(metrics).getByText('00:05:00')).toBeVisible();
    expect(within(metrics).getByText('00:01:00')).toBeVisible();
    expect(within(metrics).getByText('2')).toBeVisible();
    expect(enqueue).toHaveBeenCalledWith(base.tripId, next);
    expect(flush).toHaveBeenCalled();
    expect(screen.getByTestId('map')).toHaveAttribute('data-points', '2');
    now.mockRestore();
  });

  it('ignores the watch replay of the already persisted first GPS sample', async () => {
    const { emit, enqueue, flush } = setup();
    await screen.findByText('1,25 km');
    const replay = { ...point, clientPointId: '00000000-0000-4000-8000-000000000099' };
    delete (replay as Partial<typeof point>).id;
    act(() => {
      emit(replay);
    });
    await waitFor(() => expect(enqueue).not.toHaveBeenCalled());
    expect(flush).not.toHaveBeenCalled();
  });

  it('stops the foreground watch on unmount', async () => {
    const { unmount, stop } = setup();
    await screen.findByText('1,25 km');
    unmount();
    await waitFor(() => expect(stop).toHaveBeenCalledTimes(1));
  });

  it('stops capture, finalizes and opens the persisted detail', async () => {
    const { stop, finishTrip } = setup();
    await screen.findByText('1,25 km');
    fireEvent.click(screen.getByRole('button', { name: 'Finalizar viagem' }));
    await screen.findByRole('heading', { name: 'Registro finalizado' });
    expect(stop).toHaveBeenCalledTimes(1);
    expect(finishTrip).toHaveBeenCalledWith(base.tripId);
  });

  it('finalizes manually without waiting for Android to stop the GPS service', async () => {
    const { stop, finishTrip } = setup();
    stop.mockReturnValueOnce(new Promise(() => undefined));
    await screen.findByText('1,25 km');

    fireEvent.click(screen.getByRole('button', { name: 'Finalizar viagem' }));

    await screen.findByRole('heading', { name: 'Registro finalizado' });
    expect(stop).toHaveBeenCalledTimes(1);
    expect(finishTrip).toHaveBeenCalledWith(base.tripId);
  });

  it('keeps metrics visible and explains map and web-background limitations', async () => {
    setup();
    expect(await screen.findByText('Captura em primeiro plano')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: 'Falhar mapa' }));
    expect(screen.getByRole('status')).toHaveTextContent('O mapa está indisponível');
    expect(screen.getByText('1,25 km')).toBeVisible();
  });

  it('announces offline state and the durable pending count', async () => {
    const original = navigator.onLine;
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: false });
    setup([point]);
    window.dispatchEvent(new Event('offline'));
    expect(await screen.findByText('Sem conexão')).toBeVisible();
    expect(screen.getByText('1 ponto pendente.')).toBeVisible();
    Object.defineProperty(navigator, 'onLine', { configurable: true, value: original });
    window.dispatchEvent(new Event('online'));
  });

  it('finishes automatically after a precise low-speed destination point is persisted', async () => {
    storeActiveDestination(base.tripId, {
      label: 'Destino',
      latitude: point.latitude,
      longitude: point.longitude,
    });
    const { emit, finishTrip, getActiveTrip, stop } = setup();
    await screen.findByText('1,25 km');
    const arrival = {
      ...point,
      clientPointId: '00000000-0000-4000-8000-000000000050',
      recordedAt: '2026-08-10T12:00:10.000Z',
      speedMps: 0,
    };
    delete (arrival as Partial<typeof point>).id;
    getActiveTrip.mockResolvedValueOnce({
      ...base,
      acceptedPoints: [...base.acceptedPoints, { ...arrival, id: 'arrival' }],
    });
    act(() => emit(arrival));
    await screen.findByRole('heading', { name: 'Registro finalizado' });
    expect(finishTrip).toHaveBeenCalledWith(base.tripId);
    expect(stop).toHaveBeenCalledTimes(1);
    localStorage.clear();
  });

  it('keeps the trip active when the API rejects the destination point', async () => {
    storeActiveDestination(base.tripId, {
      label: 'Destino',
      latitude: point.latitude,
      longitude: point.longitude,
    });
    const { emit, finishTrip, stop } = setup();
    await screen.findByText('1,25 km');
    const rejectedArrival = {
      ...point,
      clientPointId: '00000000-0000-4000-8000-000000000051',
      recordedAt: '2026-08-10T12:00:10.000Z',
      speedMps: 0,
    };
    delete (rejectedArrival as Partial<typeof point>).id;
    act(() => emit(rejectedArrival));
    await waitFor(() => expect(finishTrip).not.toHaveBeenCalled());
    expect(screen.getByRole('heading', { name: 'Viagem em andamento' })).toBeVisible();
    expect(stop).not.toHaveBeenCalled();
    localStorage.clear();
  });

  it('opens Waze while the trip remains active and untouched', async () => {
    storeActiveDestination(base.tripId, { label: 'Praia do Futuro, Fortaleza - CE' });
    const opener = vi.spyOn(window, 'open').mockImplementation(() => null);
    const { finishTrip } = setup();
    await screen.findByText('1,25 km');
    fireEvent.click(screen.getByRole('button', { name: 'Abrir destino no Waze' }));
    expect(opener).toHaveBeenCalledWith(
      'https://waze.com/ul?q=Praia+do+Futuro%2C+Fortaleza+-+CE&navigate=yes&utm_source=diario_de_estrada',
      '_blank',
      'noopener,noreferrer',
    );
    expect(finishTrip).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { name: 'Viagem em andamento' })).toBeVisible();
    localStorage.clear();
    opener.mockRestore();
  });
});
