import { Link } from 'react-router-dom';
import type { CSSProperties } from 'react';

import { PageIntro } from '../components/PageIntro.js';
import { useTripHistory } from '../features/trips/queries.js';
import { tripApi, type TripApi } from '../infrastructure/api/trip-api-client.js';

const kilometers = (meters: number) =>
  `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(meters / 1000)} km`;
const elapsed = (milliseconds: number) => {
  const hours = Math.floor(milliseconds / 3_600_000);
  const minutes = Math.floor((milliseconds % 3_600_000) / 60_000);
  return hours ? `${hours} h${minutes ? ` ${minutes} min` : ''}` : `${minutes} min`;
};

export function TripsPage({ api = tripApi }: { api?: TripApi }) {
  const history = useTripHistory(20, api);
  const trips = history.data?.pages.flatMap((page) => page.items) ?? [];
  return (
    <div className="page trips-page">
      <PageIntro
        eyebrow="Caderno de bordo"
        title="Minhas viagens"
        description="Percursos finalizados, do mais recente ao mais antigo."
      />
      {history.isLoading ? <p role="status">Abrindo seu caderno de bordo…</p> : null}
      {history.isError ? (
        <section className="empty-state">
          <h2>Não foi possível abrir suas viagens</h2>
          <p>Confira sua conexão e tente novamente.</p>
          <button className="secondary-button" onClick={() => void history.refetch()}>
            Tentar carregar novamente
          </button>
        </section>
      ) : null}
      {!history.isLoading && !history.isError && trips.length === 0 ? (
        <section className="empty-state">
          <p className="eyebrow">Primeira página</p>
          <h2>Seu caderno ainda está em branco</h2>
          <p>Registre um percurso para guardar distância, tempo e paradas reais.</p>
          <Link className="primary-action" to="/start">
            Registrar primeira viagem <span aria-hidden="true">→</span>
          </Link>
        </section>
      ) : null}
      {trips.length ? (
        <div className="trip-list">
          {trips.map((trip, index) => {
            const destination =
              trip.destination?.label ??
              (trip.destination?.latitude !== undefined && trip.destination.longitude !== undefined
                ? `${trip.destination.latitude.toFixed(4)}, ${trip.destination.longitude.toFixed(4)}`
                : 'Destino sem rótulo');
            return (
              <article
                className="trip-card"
                key={trip.tripId}
                style={{ '--i': Math.min(index, 8) } as CSSProperties}
              >
                <div>
                  <p className="trip-date">
                    {new Intl.DateTimeFormat('pt-BR', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    }).format(new Date(trip.startedAt))}
                  </p>
                  <h2>{destination}</h2>
                  <p>
                    {trip.originLabel ?? 'Origem registrada por coordenadas'} → {destination}
                  </p>
                </div>
                <dl>
                  <div>
                    <dt>Distância</dt>
                    <dd>{kilometers(trip.metrics.distanceMeters)}</dd>
                  </div>
                  <div>
                    <dt>Duração</dt>
                    <dd>{elapsed(trip.metrics.totalDurationMs)}</dd>
                  </div>
                  <div>
                    <dt>Paradas</dt>
                    <dd>
                      {trip.metrics.stopCount} {trip.metrics.stopCount === 1 ? 'parada' : 'paradas'}
                    </dd>
                  </div>
                </dl>
                <Link
                  aria-label={`Abrir viagem para ${destination}`}
                  className="trip-open"
                  to={`/trips/${trip.tripId}`}
                >
                  Abrir registro <span aria-hidden="true">↗</span>
                </Link>
              </article>
            );
          })}
        </div>
      ) : null}
      {history.hasNextPage ? (
        <button
          className="secondary-button"
          disabled={history.isFetchingNextPage}
          onClick={() => void history.fetchNextPage()}
        >
          {history.isFetchingNextPage ? 'Buscando viagens…' : 'Carregar viagens anteriores'}
        </button>
      ) : null}
    </div>
  );
}
