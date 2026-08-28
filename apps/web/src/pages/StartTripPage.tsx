import type { FormEvent } from 'react';
import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';

import { PageIntro } from '../components/PageIntro.js';
import { useActiveTrip, useStartTrip, useTripHistory } from '../features/trips/queries.js';
import {
  hasCoordinates,
  matchDestinations,
  pastDestinations,
} from '../features/trips/destination-history.js';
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
  type DestinationSuggestion,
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
  const history = useTripHistory(50, api);
  const [error, setError] = useState('');
  const [locating, setLocating] = useState(false);
  const [typed, setTyped] = useState('');
  const [suggestions, setSuggestions] = useState<DestinationSuggestion[]>([]);
  const [chosen, setChosen] = useState<DestinationSuggestion | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const visited = pastDestinations(history.data?.pages.flatMap((page) => page.items) ?? []);
  const remembered = chosen?.label === typed ? [] : matchDestinations(visited, typed);

  // Places already driven to answer immediately and offline. The geocoder is only asked
  // about somewhere new, debounced, because it is a network call per keystroke otherwise —
  // and it cannot complete a fragment anyway, only resolve something close to an address.
  useEffect(() => {
    if (chosen?.label === typed || typed.trim().length < 5) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void resolver.suggest(typed).then((found) => {
        if (!cancelled) setSuggestions(found);
      });
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [chosen, resolver, typed]);

  const offered = [
    ...remembered,
    ...suggestions.filter(
      (found) => !remembered.some((seen) => seen.label.toLowerCase() === found.label.toLowerCase()),
    ),
  ].slice(0, 6);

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
      // A picked suggestion already carries its coordinates; only free text needs a lookup.
      const resolvedDestination =
        chosen && chosen.label === label && hasCoordinates(chosen)
          ? Promise.resolve({
              label: chosen.label,
              latitude: chosen.latitude,
              longitude: chosen.longitude,
            })
          : locationProvider.supportsBackground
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
        const trip = await api.startTrip({ destination, firstLocation });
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
            aria-autocomplete="list"
            aria-controls="destination-suggestions"
            aria-expanded={offered.length > 0}
            autoComplete="street-address"
            name="label"
            onChange={(event) => setTyped(event.target.value)}
            placeholder="Praia do Futuro, Fortaleza - CE"
            ref={inputRef}
            required
            role="combobox"
            value={typed}
          />
        </label>
        {offered.length > 0 ? (
          <ul className="destination-suggestions" id="destination-suggestions" role="listbox">
            {offered.map((suggestion) => (
              <li key={`${suggestion.label}-${suggestion.latitude}`}>
                <button
                  onClick={() => {
                    setTyped(suggestion.label);
                    setChosen(suggestion);
                    setSuggestions([]);
                    inputRef.current?.focus();
                  }}
                  role="option"
                  aria-selected={false}
                  type="button"
                >
                  {suggestion.label}
                </button>
              </li>
            ))}
          </ul>
        ) : null}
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
