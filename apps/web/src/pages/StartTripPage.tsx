import type { FormEvent } from 'react';
import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';

import { PageIntro } from '../components/PageIntro.js';
import { useActiveTrip, useStartTrip } from '../features/trips/queries.js';
import { ApiError, tripApi, type TripApi } from '../infrastructure/api/trip-api-client.js';
import { createLocationProvider } from '../infrastructure/location/index.js';
import {
  LocationError,
  type LocationProvider,
} from '../infrastructure/location/location-provider.js';
import { openWaze, storeActiveDestination } from '../features/trips/waze.js';
import { confirmsVehicleMovement } from '../features/trips/trip-lifecycle.js';
import {
  destinationResolver,
  type DestinationResolver,
} from '../infrastructure/location/destination-resolver.js';
import type { LocationWatch } from '../infrastructure/location/location-provider.js';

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
  navigateToDestination = openWaze,
}: {
  api?: TripApi;
  locationProvider?: LocationProvider;
  resolver?: DestinationResolver;
  navigateToDestination?: typeof openWaze;
}) {
  const navigate = useNavigate();
  const active = useActiveTrip(api);
  const mutation = useStartTrip(api);
  const [error, setError] = useState('');
  const [locating, setLocating] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const preparationWatch = useRef<LocationWatch | null>(null);

  useEffect(
    () => () => {
      if (preparationWatch.current) void preparationWatch.current.stop();
    },
    [],
  );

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
      if ((await locationProvider.requestPermission()) === 'denied') {
        setError(
          'Libere o acesso à localização nas configurações do dispositivo e tente novamente.',
        );
        return;
      }
      const firstLocation = await locationProvider.getCurrentPosition(trackingOptions);
      if (!Number.isFinite(firstLocation.accuracyM) || firstLocation.accuracyM <= 0) {
        setError(invalidLocationMessage);
        return;
      }
      if (locationProvider.supportsBackground) {
        const resolvedDestination = resolver.resolve(label);
        let confirmNavigationOpened: () => void = () => undefined;
        const navigationOpened = new Promise<void>((resolve) => {
          confirmNavigationOpened = resolve;
        });
        let previous = firstLocation;
        let starting = false;
        setPreparing(true);
        preparationWatch.current = await locationProvider.watch(
          trackingOptions,
          (sample) => {
            if (starting || !confirmsVehicleMovement(previous, sample)) {
              previous = sample;
              return;
            }
            starting = true;
            const firstMovingLocation = previous;
            void (async () => {
              await navigationOpened;
              const destination = await resolvedDestination;
              await preparationWatch.current?.stop();
              preparationWatch.current = null;
              const trip = await mutation.mutateAsync({
                destination,
                firstLocation: firstMovingLocation,
              });
              storeActiveDestination(trip.tripId, destination);
              void navigate('/active', { replace: true });
            })().catch((cause: unknown) => {
              starting = false;
              setError(
                cause instanceof Error
                  ? 'O movimento foi detectado, mas não conseguimos iniciar. Volte ao aplicativo e tente novamente.'
                  : invalidLocationMessage,
              );
            });
          },
          (locationError) => setError(locationError.message),
        );
        try {
          await navigateToDestination({ label });
          confirmNavigationOpened();
        } catch (cause) {
          await preparationWatch.current?.stop();
          preparationWatch.current = null;
          throw cause;
        }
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
        {preparing ? (
          <p role="status" className="notice">
            <strong>Pronto para sair.</strong> O registro começa quando o carro realmente se mover.
          </p>
        ) : null}
        <button
          className="primary-button"
          disabled={locating || preparing || mutation.isPending}
          type="submit"
        >
          {locating
            ? 'Buscando sinal GPS…'
            : preparing
              ? 'Aguardando movimento…'
              : locationProvider.supportsBackground
                ? 'Abrir Waze'
                : 'Começar registro'}
        </button>
      </form>
    </div>
  );
}
