import { Link } from 'react-router-dom';

import { PageIntro } from '../components/PageIntro.js';
import { useActiveTrip, useTripHistory } from '../features/trips/queries.js';
import { useSession } from '../features/auth/useSession.js';
import { tripApi, type TripApi } from '../infrastructure/api/trip-api-client.js';

export function HomePage({ api = tripApi }: { api?: TripApi }) {
  const session = useSession();
  const active = useActiveTrip(api);
  const history = useTripHistory(1, api);
  const last = history.data?.pages[0]?.items[0];
  return (
    <div className="page home-page">
      <PageIntro
        eyebrow="Diário de hoje"
        title={`Olá, ${session?.account.displayName ?? 'piloto'}.`}
        description="Para onde vamos hoje?"
      />
      <div aria-hidden="true" className="route-line">
        <span>CE</span>
        <span>BR</span>
      </div>
      <Link className="primary-action" to={active.data ? '/active' : '/start'}>
        {active.data ? 'Continuar viagem' : 'Iniciar viagem'} <span aria-hidden="true">→</span>
      </Link>
      <section className="last-trip" aria-labelledby="last-trip-title">
        <p className="eyebrow">Última viagem</p>
        <h2 id="last-trip-title">
          {last?.destination?.label ??
            (history.isLoading ? 'Abrindo o caderno…' : 'Sua estrada começa aqui')}
        </h2>
        <p>
          {last
            ? `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 }).format(last.metrics.distanceMeters / 1000)} km registrados com GPS real.`
            : 'Ao finalizar uma viagem, seu percurso real fica guardado aqui.'}
        </p>
        {last ? (
          <Link className="text-link" to={`/trips/${last.tripId}`}>
            Reabrir registro
          </Link>
        ) : null}
      </section>
    </div>
  );
}
