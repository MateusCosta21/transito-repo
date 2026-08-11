import type { FormEvent } from 'react';
import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';

import { PageIntro } from '../components/PageIntro.js';
import { useActiveTrip, useStartTrip } from '../features/trips/queries.js';
import { ApiError, tripApi, type TripApi } from '../infrastructure/api/trip-api-client.js';
import { createLocationProvider } from '../infrastructure/location/index.js';
import {
  LocationError,
  type LocationProvider,
} from '../infrastructure/location/location-provider.js';
import { storeActiveDestination } from '../features/trips/waze.js';
import {
  destinationResolver,
  type DestinationResolver,
} from '../infrastructure/location/destination-resolver.js';

const trackingOptions = {
  intervalMs: 10_000,
  minimumDistanceM: 10,
  maximumAccuracyM: 50,
  timeoutMs: 15_000,
};

const invalidLocationMessage =
  'O GPS retornou uma leitura inválida. Desative e ative a localização do aparelho e tente novamente.';

export function StartTripPage({
  api = tripApi,
  locationProvider = createLocationProvider(),
  resolver = destinationResolver,
}: {
  api?: TripApi;
  locationProvider?: LocationProvider;
  resolver?: DestinationResolver;
}) {
  const navigate = useNavigate();
  const active = useActiveTrip(api);
  const mutation = useStartTrip(api);
  const [error, setError] = useState('');
  const [locating, setLocating] = useState(false);

  if (active.data) return <Navigate replace to="/active" />;

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const data = new FormData(event.currentTarget);
    const labelValue = data.get('label');
    const label = typeof labelValue === 'string' ? labelValue.trim() : '';
    if (!label) return;
    setLocating(true);
    try {
      const resolvedDestination = locationProvider.supportsBackground
        ? resolver.resolve(label)
        : Promise.resolve({ label });
      if ((await locationProvider.requestPermission()) === 'denied') {
        setError(
          locationProvider.supportsBackground
            ? 'Libere localização precisa e notificações para registrar a viagem com o Waze aberto.'
            : 'Libere o acesso à localização nas configurações do dispositivo e tente novamente.',
        );
        return;
      }
      const firstLocation = await locationProvider.getCurrentPosition(trackingOptions);
      if (!Number.isFinite(firstLocation.accuracyM) || firstLocation.accuracyM <= 0) {
        setError(invalidLocationMessage);
        return;
      }
      if (locationProvider.supportsBackground) {
        const destination = await resolvedDestination;
        const trip = await mutation.mutateAsync({ destination, firstLocation });
        storeActiveDestination(trip.tripId, destination);
        void navigate('/active', { replace: true, state: { launchWaze: true } });
        return;
      }
      const destination = { label };
      const trip = await mutation.mutateAsync({ destination, firstLocation });
      storeActiveDestination(trip.tripId, destination);
      void navigate('/active', { replace: true });
    } catch (caught) {
      setError(
        caught instanceof LocationError && caught.code === 'PERMISSION_DENIED'
          ? 'Libere o acesso à localização nas configurações do dispositivo e tente novamente.'
          : caught instanceof LocationError
            ? caught.message
            : caught instanceof ApiError && caught.code === 'LOCATION_INVALID'
              ? 'Não foi possível validar sua localização. Ative a localização precisa e tente novamente.'
              : 'Não conseguimos criar a viagem. Confira sua conexão e tente novamente.',
      );
    } finally {
      setLocating(false);
    }
  }

  return (
    <div className="page start-page">
      <PageIntro
        eyebrow="Novo percurso"
        title="Preparar viagem"
        description="O primeiro ponto vem do GPS do aparelho. O destino serve apenas para abrir sua navegação."
      />
      <form className="destination-form" onSubmit={(event) => void submit(event)}>
        <label>
          Para onde você vai?
          <input
            name="label"
            required
            autoComplete="street-address"
            placeholder="Praia do Futuro, Fortaleza - CE"
          />
        </label>
        <p className="field-note">
          Digite o nome do lugar ou o endereço com cidade. O Waze encontrará a melhor
          correspondência quando você abrir a navegação.
        </p>
        {error ? (
          <p role="alert" className="error-message">
            {error}
          </p>
        ) : null}
        <button className="primary-button" disabled={locating || mutation.isPending} type="submit">
          {locating
            ? 'Buscando sinal GPS…'
            : locationProvider.supportsBackground
              ? 'Abrir Waze'
              : 'Começar registro'}
        </button>
      </form>
    </div>
  );
}
