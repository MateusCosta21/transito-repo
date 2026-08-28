import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';

import type { TripApi } from '../infrastructure/api/trip-api-client.js';
import { TripDetailPage } from './TripDetailPage.js';

vi.mock('../components/TripMap.js', () => ({
  TripMap: ({
    onTileError,
    points,
    stops,
    finished,
  }: {
    onTileError: () => void;
    points: unknown[];
    stops: unknown[];
    finished: boolean;
  }) => (
    <div
      data-testid="detail-map"
      data-finished={String(finished)}
      data-points={points.length}
      data-stops={stops.length}
    >
      <button onClick={onTileError}>Falhar mapa</button>
    </div>
  ),
}));

const trip = {
  tripId: '10000000-0000-4000-8000-000000000001',
  status: 'FINISHED' as const,
  originLabel: 'Fortaleza',
  destination: { label: 'Cumbuco', latitude: -3.62, longitude: -38.73 },
  startedAt: '2026-08-10T12:00:00.000Z',
  finishedAt: '2026-08-10T13:00:00.000Z',
  metrics: {
    distanceMeters: 12500,
    totalDurationMs: 3_600_000,
    movingDurationMs: 3_000_000,
    stoppedDurationMs: 600_000,
    averageSpeedMps: 4.17,
    maximumSpeedMps: 8.2,
    stopCount: 1,
  },
  acceptedPoints: [
    {
      id: '1',
      clientPointId: '00000000-0000-4000-8000-000000000001',
      latitude: -3.73,
      longitude: -38.52,
      recordedAt: '2026-08-10T12:00:00.000Z',
      accuracyM: 8,
    },
    {
      id: '2',
      clientPointId: '00000000-0000-4000-8000-000000000002',
      latitude: -3.62,
      longitude: -38.73,
      recordedAt: '2026-08-10T13:00:00.000Z',
      accuracyM: 7,
    },
  ],
  stops: [
    {
      id: '20000000-0000-4000-8000-000000000001',
      sequence: 0,
      latitude: -3.7,
      longitude: -38.6,
      startedAt: '2026-08-10T12:20:00.000Z',
      endedAt: '2026-08-10T12:30:00.000Z',
      durationMs: 600_000,
      kind: 'STOP' as const,
    },
    {
      id: '20000000-0000-4000-8000-000000000002',
      sequence: 1,
      latitude: -3.68,
      longitude: -38.65,
      startedAt: '2026-08-10T12:40:00.000Z',
      endedAt: '2026-08-10T12:41:10.000Z',
      durationMs: 70_000,
      kind: 'PAUSE' as const,
    },
  ],
  summary: {
    generator: 'deterministic-v1' as const,
    content: 'De Fortaleza a Cumbuco, foram 12,5 km em uma hora.',
    narrative: 'Você ficou 10 min parado nesse trajeto, um sexto do tempo.',
    narrativeModel: 'claude-opus-5',
  },
  fuel: {
    liters: 1.42,
    cost: 8.79,
    idleLiters: 0.13,
    idleDurationMs: 600_000,
    fuelPricePerLiter: 6.19,
  },
};

function setup(getTrip: TripApi['getTrip']) {
  const api = { getTrip } as TripApi;
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[`/trips/${trip.tripId}`]}>
        <Routes>
          <Route path="/trips/:id" element={<TripDetailPage api={api} />} />
          <Route path="/trips" element={<h1>Minhas viagens</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe('TripDetailPage', () => {
  it('renders persisted complete facts, marker inputs and chronological timeline', async () => {
    setup(vi.fn().mockResolvedValue(trip));
    expect(await screen.findByRole('heading', { name: 'Cumbuco' })).toBeVisible();
    expect(screen.getByText('12,5 km')).toBeVisible();
    expect(screen.getByText('01:00:00')).toBeVisible();
    expect(screen.getByText('00:50:00')).toBeVisible();
    expect(screen.getByText('00:10:00')).toBeVisible();
    expect(screen.getByText('15 km/h')).toBeVisible();
    expect(screen.getByText('29,5 km/h')).toBeVisible();
    expect(screen.getByText(trip.summary.content)).toBeVisible();
    expect(screen.getByTestId('detail-map')).toHaveAttribute('data-points', '2');
    expect(screen.getByTestId('detail-map')).toHaveAttribute('data-stops', '1');
    expect(screen.getByTestId('detail-map')).toHaveAttribute('data-finished', 'true');
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Partida'),
        expect.stringContaining('Parada'),
        expect.stringContaining('Retomada'),
        expect.stringContaining('Chegada'),
      ]),
    );
  });

  it('omits unavailable summary and speed facts for a sparse trip', async () => {
    setup(
      vi.fn().mockResolvedValue({
        ...trip,
        destination: null,
        summary: null,
        stops: [],
        acceptedPoints: [trip.acceptedPoints[0]],
        metrics: {
          ...trip.metrics,
          distanceMeters: 0,
          averageSpeedMps: 0,
          maximumSpeedMps: 0,
          stopCount: 0,
        },
      }),
    );
    expect(await screen.findByRole('heading', { name: 'Destino registrado' })).toBeVisible();
    expect(screen.queryByText('Resumo da estrada')).not.toBeInTheDocument();
    expect(screen.queryByText('Velocidade média')).not.toBeInTheDocument();
    expect(screen.queryByText('Velocidade máxima')).not.toBeInTheDocument();
  });

  it('shows an explicit loading state', () => {
    setup(vi.fn(() => new Promise<never>(() => undefined)));
    expect(screen.getByRole('status')).toHaveTextContent('Abrindo o registro persistido');
  });

  it('handles a missing persisted trip with a history action', async () => {
    setup(vi.fn().mockRejectedValue(new Error('404')));
    expect(await screen.findByRole('heading', { name: 'Registro não encontrado' })).toBeVisible();
    fireEvent.click(screen.getByRole('link', { name: 'Voltar às minhas viagens' }));
    expect(await screen.findByRole('heading', { name: 'Minhas viagens' })).toBeVisible();
  });

  it('keeps all textual facts usable after tile failure', async () => {
    setup(vi.fn().mockResolvedValue(trip));
    await screen.findByText('12,5 km');
    fireEvent.click(screen.getByRole('button', { name: 'Falhar mapa' }));
    expect(screen.getByRole('status')).toHaveTextContent('Mapa indisponível');
    expect(screen.getByText(trip.summary.content)).toBeVisible();
  });

  it('shows the frozen fuel cost with the price it was charged at', async () => {
    setup(vi.fn().mockResolvedValue(trip));

    const fuel = await screen.findByRole('region', { name: 'Combustível estimado' });

    expect(fuel).toHaveTextContent('R$ 8,79');
    expect(fuel).toHaveTextContent('1,42 litros');
    expect(fuel).toHaveTextContent(/R\$\s*6,19 por litro vigente na finalização/);
    expect(fuel).toHaveTextContent('00:10:00 parado');
    expect(fuel).toHaveTextContent(/Nenhum sensor mede consumo/);
  });

  it('omits the fuel section for a trip finished without a vehicle profile', async () => {
    setup(vi.fn().mockResolvedValue({ ...trip, fuel: null }));

    await screen.findByRole('region', { name: 'Métricas finais' });
    expect(screen.queryByRole('region', { name: 'Combustível estimado' })).toBeNull();
  });

  it('shows the generated note as generated, beside the factual summary', async () => {
    setup(vi.fn().mockResolvedValue(trip));

    const summary = await screen.findByText(/De Fortaleza a Cumbuco/);

    expect(summary).toBeVisible();
    expect(screen.getByText(/Você ficou 10 min parado/)).toBeVisible();
    expect(screen.getByText(/Nota escrita por IA/)).toBeVisible();
  });

  it('shows only the factual summary when no note was generated', async () => {
    setup(vi.fn().mockResolvedValue({ ...trip, summary: { ...trip.summary, narrative: null } }));

    expect(await screen.findByText(/De Fortaleza a Cumbuco/)).toBeVisible();
    expect(screen.queryByText(/Nota escrita por IA/)).toBeNull();
  });

  it('puts short waits on the timeline and keeps them off the map', async () => {
    setup(vi.fn().mockResolvedValue(trip));

    const timeline = await screen.findByRole('list');

    expect(timeline).toHaveTextContent('Parado no trânsito');
    expect(timeline).toHaveTextContent('70 s');
    // The map marks places; a light is not one.
    expect(screen.getByTestId('detail-map')).toHaveAttribute('data-stops', '1');
  });
});
