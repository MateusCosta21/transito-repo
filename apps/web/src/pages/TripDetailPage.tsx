import { Link, useParams } from 'react-router-dom';

import { PageIntro } from '../components/PageIntro.js';
import { TripMap } from '../components/TripMap.js';
import { TripTimeline } from '../components/TripTimeline.js';
import { useTripDetail } from '../features/trips/queries.js';
import { tripApi, type TripApi } from '../infrastructure/api/trip-api-client.js';
import { useState } from 'react';
import { openWaze } from '../features/trips/waze.js';

const metricDuration = (milliseconds: number) => {
  const seconds = Math.floor(milliseconds / 1000);
  return `${String(Math.floor(seconds / 3600)).padStart(2, '0')}:${String(Math.floor((seconds % 3600) / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
};
const number = (value: number, digits = 1) =>
  new Intl.NumberFormat('pt-BR', { maximumFractionDigits: digits }).format(value);
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function TripDetailPage({ api = tripApi }: { api?: TripApi }) {
  const { id = '' } = useParams();
  const detail = useTripDetail(id, api);
  const [mapFailed, setMapFailed] = useState(false);
  if (detail.isLoading)
    return (
      <div className="page">
        <PageIntro eyebrow="Caderno de bordo" title="Detalhes da viagem" />
        <p role="status">Abrindo o registro persistido…</p>
      </div>
    );
  if (detail.isError || !detail.data)
    return (
      <div className="page">
        <PageIntro
          eyebrow="Caderno de bordo"
          title="Registro não encontrado"
          description="Esta viagem não existe ou não pôde ser aberta agora."
        />
        <Link className="primary-action" to="/trips">
          Voltar às minhas viagens
        </Link>
      </div>
    );
  const trip = detail.data;
  const title = trip.destination?.label ?? 'Destino registrado';
  return (
    <div className="page detail-page">
      <PageIntro
        eyebrow={new Intl.DateTimeFormat('pt-BR', { dateStyle: 'long' }).format(
          new Date(trip.startedAt),
        )}
        title={title}
        description={`${trip.originLabel ?? 'Origem por GPS'} → ${title}`}
      />
      {trip.summary ? (
        <section className="trip-summary">
          <p className="eyebrow">Resumo da estrada</p>
          <h2>O percurso, sem invenções</h2>
          <p>{trip.summary.content}</p>
          {trip.summary.narrative ? (
            <div className="trip-narrative">
              <p>{trip.summary.narrative}</p>
              <p className="field-note">
                Nota escrita por IA a partir dos números acima, que são medidos. Ela não pode citar
                valor que não tenha recebido — se citasse, seria descartada.
              </p>
            </div>
          ) : null}
        </section>
      ) : null}
      {trip.fuel ? (
        <section className="fuel-estimate" aria-label="Combustível estimado">
          <p className="eyebrow">Combustível</p>
          <div className="fuel-headline">
            <strong>{currency.format(trip.fuel.cost)}</strong>
            <span>{number(trip.fuel.liters, 2)} litros</span>
          </div>
          <p className="field-note">
            Estimativa a partir da distância e do tempo registrados, ao preço de{' '}
            {currency.format(trip.fuel.fuelPricePerLiter)} por litro vigente na finalização.
            {trip.fuel.idleLiters > 0
              ? ` Inclui ${number(trip.fuel.idleLiters, 2)} litro(s) queimados em ${metricDuration(trip.fuel.idleDurationMs)} parado.`
              : ''}{' '}
            Nenhum sensor mede consumo: o número vale o quanto os dados do seu carro valem.
          </p>
        </section>
      ) : null}
      <section className="detail-metrics" aria-label="Métricas finais">
        <div>
          <span>Distância</span>
          <strong>{number(trip.metrics.distanceMeters / 1000)} km</strong>
        </div>
        <div>
          <span>Duração</span>
          <strong>{metricDuration(trip.metrics.totalDurationMs)}</strong>
        </div>
        <div>
          <span>Em movimento</span>
          <strong>{metricDuration(trip.metrics.movingDurationMs)}</strong>
        </div>
        <div>
          <span>Parado</span>
          <strong>{metricDuration(trip.metrics.stoppedDurationMs)}</strong>
        </div>
        <div>
          <span>Paradas</span>
          <strong>{trip.metrics.stopCount}</strong>
        </div>
        {trip.metrics.averageSpeedMps > 0 ? (
          <div>
            <span>Velocidade média</span>
            <strong>{number(trip.metrics.averageSpeedMps * 3.6)} km/h</strong>
          </div>
        ) : null}
        {trip.metrics.maximumSpeedMps > 0 ? (
          <div>
            <span>Velocidade máxima</span>
            <strong>{number(trip.metrics.maximumSpeedMps * 3.6)} km/h</strong>
          </div>
        ) : null}
      </section>
      <TripMap
        finished
        points={trip.acceptedPoints}
        stops={trip.stops.filter((stop) => stop.kind === 'STOP')}
        onTileError={() => setMapFailed(true)}
      />
      {mapFailed ? (
        <p role="status" className="notice">
          Mapa indisponível. Todos os dados textuais deste registro continuam acessíveis.
        </p>
      ) : null}
      <section className="timeline-section">
        <p className="eyebrow">Linha do tempo</p>
        <h2>Como a viagem aconteceu</h2>
        <TripTimeline trip={trip} />
      </section>
      {trip.destination ? (
        <button className="secondary-button" onClick={() => void openWaze(trip.destination!)}>
          Abrir destino no Waze
        </button>
      ) : null}
      <Link className="text-link" to="/trips">
        ← Voltar às minhas viagens
      </Link>
    </div>
  );
}
