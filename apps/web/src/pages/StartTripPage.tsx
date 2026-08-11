import type { FormEvent } from 'react';
import { useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';

import { PageIntro } from '../components/PageIntro.js';
import { useActiveTrip, useStartTrip } from '../features/trips/queries.js';
import { tripApi, type TripApi } from '../infrastructure/api/trip-api-client.js';
import { createLocationProvider } from '../infrastructure/location/index.js';
import {
  LocationError,
  type LocationProvider,
} from '../infrastructure/location/location-provider.js';
import { storeActiveDestination } from '../features/trips/waze.js';

const trackingOptions = {
  intervalMs: 10_000,
  minimumDistanceM: 10,
  maximumAccuracyM: 50,
  timeoutMs: 15_000,
};

export function StartTripPage({
  api = tripApi,
  locationProvider = createLocationProvider(),
}: {
  api?: TripApi;
  locationProvider?: LocationProvider;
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
    const latitude = Number(data.get('latitude'));
    const longitude = Number(data.get('longitude'));
    if (latitude < -90 || latitude > 90) {
      setError('Latitude precisa estar entre -90 e 90.');
      return;
    }
    if (longitude < -180 || longitude > 180) {
      setError('Longitude precisa estar entre -180 e 180.');
      return;
    }
    setLocating(true);
    try {
      if ((await locationProvider.requestPermission()) === 'denied') {
        setError(
          'Libere o acesso à localização nas configurações do dispositivo e tente novamente.',
        );
        return;
      }
      const firstLocation = await locationProvider.getCurrentPosition(trackingOptions);
      const destination = {
        label: typeof labelValue === 'string' ? labelValue : '',
        latitude,
        longitude,
      };
      const trip = await mutation.mutateAsync({ destination, firstLocation });
      storeActiveDestination(trip.tripId, destination);
      void navigate('/active', { replace: true });
    } catch (caught) {
      setError(
        caught instanceof LocationError && caught.code === 'PERMISSION_DENIED'
          ? 'Libere o acesso à localização nas configurações do dispositivo e tente novamente.'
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
          Nome do destino
          <input name="label" required placeholder="Praia do Futuro" />
        </label>
        <div className="coordinate-fields">
          <label>
            Latitude do destino
            <input
              name="latitude"
              required
              inputMode="decimal"
              type="number"
              step="any"
              placeholder="-3,719"
            />
          </label>
          <label>
            Longitude do destino
            <input
              name="longitude"
              required
              inputMode="decimal"
              type="number"
              step="any"
              placeholder="-38,468"
            />
          </label>
        </div>
        <p className="field-note">
          Nenhuma rota é estimada: registramos somente posições aceitas pelo GPS.
        </p>
        {error ? (
          <p role="alert" className="error-message">
            {error}
          </p>
        ) : null}
        <button className="primary-button" disabled={locating || mutation.isPending} type="submit">
          {locating ? 'Buscando sinal GPS…' : 'Começar registro'}
        </button>
      </form>
    </div>
  );
}
