import type { LocationSample, TripSnapshot } from '@trip/shared';
import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Link, useLocation, useNavigate } from 'react-router-dom';

import { PageIntro } from '../components/PageIntro.js';
import { TripMap } from '../components/TripMap.js';
import { LocalPointQueue } from '../features/trips/local-point-queue.js';
import { tripKeys, useActiveTrip } from '../features/trips/queries.js';
import { ApiError, tripApi, type TripApi } from '../infrastructure/api/trip-api-client.js';
import { createLocationProvider } from '../infrastructure/location/index.js';
import type {
  LocationProvider,
  LocationWatch,
} from '../infrastructure/location/location-provider.js';
import { clearActiveDestination, openWaze, readActiveDestination } from '../features/trips/waze.js';
import { confirmsArrival, isStaleTrip } from '../features/trips/trip-lifecycle.js';
import {
  nativeBackgroundUpload,
  type NativeBackgroundUploadGateway,
} from '../infrastructure/location/native-background-upload.js';

const tracking = {
  intervalMs: 10_000,
  minimumDistanceM: 10,
  maximumAccuracyM: 50,
  timeoutMs: 15_000,
};
const staleSince = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short' });
const REQUEST_DEADLINE_MS = 20_000;
/**
 * CapacitorHttp does not reliably honour an abort signal, so the page keeps its own
 * deadline: a request that never settles must not leave the only way out of a trip
 * disabled for good.
 */
function withDeadline<T>(work: Promise<T>, ms = REQUEST_DEADLINE_MS): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('A API não respondeu a tempo.')), ms);
    work.then(resolve, reject).finally(() => clearTimeout(timer));
  });
}
const defaultProvider = createLocationProvider();
const defaultQueue = new LocalPointQueue();
const distance = (meters: number) =>
  `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(meters / 1000)} km`;
const duration = (milliseconds: number) => {
  const seconds = Math.floor(milliseconds / 1000);
  return `${String(Math.floor(seconds / 3600)).padStart(2, '0')}:${String(Math.floor((seconds % 3600) / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
};

export function ActiveTripPage({
  api = tripApi,
  locationProvider = defaultProvider,
  queue = defaultQueue,
  navigateToDestination = openWaze,
  backgroundUpload = nativeBackgroundUpload,
}: {
  api?: TripApi;
  locationProvider?: LocationProvider;
  queue?: LocalPointQueue;
  navigateToDestination?: typeof openWaze;
  backgroundUpload?: NativeBackgroundUploadGateway;
}) {
  const query = useActiveTrip(api);
  const uploadsNatively = locationProvider.supportsBackground;
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const route = useLocation();
  const [snapshot, setSnapshot] = useState<TripSnapshot | null>(null);
  const [pending, setPending] = useState(0);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [mapFailed, setMapFailed] = useState(false);
  const [captureError, setCaptureError] = useState('');
  const [finishing, setFinishing] = useState(false);
  const [confirmingCancel, setConfirmingCancel] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const watchRef = useRef<LocationWatch | null>(null);
  const launchedWaze = useRef(false);
  const [clock, setClock] = useState(Date.now());

  useEffect(() => {
    if (query.data) setSnapshot(query.data);
  }, [query.data]);
  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  useEffect(() => {
    const trip = query.data;
    if (!trip || isStaleTrip(trip)) return;
    const tripId = trip.tripId;
    let disposed = false;
    let autoFinishing = false;
    const activeDestination = readActiveDestination(tripId);
    let latestRecordedAt = trip.acceptedPoints.at(-1)?.recordedAt ?? trip.startedAt;
    const accept = async (sample: LocationSample) => {
      if (sample.accuracyM > tracking.maximumAccuracyM) return;
      if (Date.parse(sample.recordedAt) <= Date.parse(latestRecordedAt)) return;
      latestRecordedAt = sample.recordedAt;
      // On Android the native plugin owns the upload, so it keeps running while the
      // WebView is frozen behind Waze. Uploading here as well would race it on the same
      // clientPointId and make the API reject both sides as divergent or out of order.
      if (!uploadsNatively) {
        await queue.enqueue(tripId, sample);
        setPending((await queue.list(tripId)).length);
        if (!navigator.onLine) return;
        const outcome = await queue.flush(tripId, api);
        setPending(outcome.pending);
        if (outcome.status === 'conflict') {
          setCaptureError('A viagem mudou de estado. Reabra o registro para continuar.');
          return;
        }
      }
      const current = await api.getActiveTrip();
      if (!current || current.tripId !== tripId) return;
      if (!uploadsNatively) {
        latestRecordedAt = current.acceptedPoints.at(-1)?.recordedAt ?? latestRecordedAt;
      }
      setSnapshot(current);
      // Arrival must be confirmed by a point the API already stored. Native uploads land
      // asynchronously, so the freshest persisted point is the one to trust.
      const arrival = uploadsNatively
        ? current.acceptedPoints.at(-1)
        : current.acceptedPoints.find((point) => point.clientPointId === sample.clientPointId);
      if (
        !autoFinishing &&
        arrival &&
        activeDestination?.latitude !== undefined &&
        activeDestination.longitude !== undefined &&
        confirmsArrival(arrival, {
          latitude: activeDestination.latitude,
          longitude: activeDestination.longitude,
        })
      ) {
        autoFinishing = true;
        setFinishing(true);
        void watchRef.current?.stop().catch(() => undefined);
        watchRef.current = null;
        try {
          const result = await withDeadline(api.finishTrip(tripId));
          clearActiveDestination(tripId);
          void navigate(`/trips/${result.tripId}`, { replace: true });
        } catch {
          // Staying in the finishing state would disable the manual finish for good and
          // leave the trip active forever, which also blocks every trip after it.
          autoFinishing = false;
          setFinishing(false);
          setCaptureError(
            'Detectamos a chegada, mas a finalização automática falhou. Use "Finalizar viagem".',
          );
        }
      }
    };
    if (!uploadsNatively) void queue.list(tripId).then((items) => setPending(items.length));
    void backgroundUpload
      .configure(tripId)
      .then(() =>
        locationProvider.watch(
          tracking,
          (sample) => {
            void accept(sample);
          },
          (error) => setCaptureError(error.message),
        ),
      )
      .then((watch) => {
        if (disposed) void watch.stop();
        else {
          watchRef.current = watch;
          const launchWaze = (route.state as { launchWaze?: boolean } | null)?.launchWaze;
          if (launchWaze && activeDestination && !launchedWaze.current) {
            launchedWaze.current = true;
            void navigateToDestination(activeDestination).catch(() =>
              setCaptureError(
                'Não conseguimos abrir o Waze. Use o botão abaixo para tentar novamente.',
              ),
            );
          }
        }
      })
      .catch(() =>
        setCaptureError('O GPS interrompeu a captura. Verifique a permissão e tente novamente.'),
      );
    return () => {
      disposed = true;
      if (watchRef.current) {
        void watchRef.current.stop();
        watchRef.current = null;
      }
    };
  }, [
    api,
    backgroundUpload,
    locationProvider,
    navigateToDestination,
    queue,
    query.data?.tripId,
    route.state,
    uploadsNatively,
  ]);

  async function finish() {
    if (!snapshot) return;
    setFinishing(true);
    try {
      if (watchRef.current) {
        void watchRef.current.stop().catch(() => undefined);
        watchRef.current = null;
      }
      const result = await withDeadline(api.finishTrip(snapshot.tripId));
      clearActiveDestination(snapshot.tripId);
      void navigate(`/trips/${result.tripId}`, { replace: true });
    } catch (caught) {
      // A trip that never gathered a precise point cannot be finished at all, so say so
      // and point at the only exit instead of inviting an endless retry.
      const unfinishable =
        caught instanceof ApiError && caught.status === 409 && snapshot.acceptedPoints.length === 0;
      setCaptureError(
        unfinishable
          ? 'Esta viagem não registrou nenhum ponto preciso, então não há o que finalizar. Use "Cancelar viagem".'
          : 'Não conseguimos finalizar. Seus pontos continuam guardados; tente novamente.',
      );
      setFinishing(false);
    }
  }

  async function cancel() {
    if (!snapshot) return;
    setCancelling(true);
    try {
      if (watchRef.current) {
        void watchRef.current.stop().catch(() => undefined);
        watchRef.current = null;
      }
      await withDeadline(api.cancelTrip(snapshot.tripId));
      clearActiveDestination(snapshot.tripId);
      await queue.discard(snapshot.tripId).catch(() => undefined);
      queryClient.setQueryData(tripKeys.active, null);
      void queryClient.invalidateQueries({ queryKey: tripKeys.historyRoot });
      void navigate('/', { replace: true });
    } catch {
      setCaptureError('Não conseguimos cancelar a viagem. Verifique a conexão e tente novamente.');
      setCancelling(false);
      setConfirmingCancel(false);
    }
  }

  if (query.isLoading || !snapshot)
    return (
      <div className="page">
        <PageIntro eyebrow="Na estrada" title="Viagem em andamento" />
        <p role="status">
          {query.isLoading ? 'Reabrindo viagem ativa…' : 'Nenhuma viagem está em andamento.'}
        </p>
        {!query.isLoading ? <Link to="/start">Iniciar uma viagem</Link> : null}
      </div>
    );
  const stale = isStaleTrip(snapshot, clock);
  const liveDuration = stale
    ? snapshot.metrics.totalDurationMs
    : Math.max(snapshot.metrics.totalDurationMs, clock - Date.parse(snapshot.startedAt));
  const destination = stale ? null : readActiveDestination(snapshot.tripId);
  return (
    <div className="page active-trip-page">
      <PageIntro
        eyebrow="Na estrada"
        title="Viagem em andamento"
        description="Somente pontos aceitos pela API desenham este caminho."
      />
      {stale ? (
        <p role="alert" className="error-message">
          <strong>
            Esta viagem está aberta desde {staleSince.format(Date.parse(snapshot.startedAt))}.
          </strong>{' '}
          A captura não foi retomada para não misturar o trajeto de hoje com ela. Finalize esta
          viagem para poder iniciar uma nova.
        </p>
      ) : null}
      <section className="live-readout" aria-label="Métricas da viagem">
        <div>
          <span>Tempo</span>
          <strong>{duration(liveDuration)}</strong>
        </div>
        <div>
          <span>Distância</span>
          <strong>{distance(snapshot.metrics.distanceMeters)}</strong>
        </div>
        <div>
          <span>Em movimento</span>
          <strong>{duration(snapshot.metrics.movingDurationMs)}</strong>
        </div>
        <div>
          <span>Parado</span>
          <strong>{duration(snapshot.metrics.stoppedDurationMs)}</strong>
        </div>
        <div>
          <span>Paradas</span>
          <strong>{snapshot.metrics.stopCount}</strong>
        </div>
      </section>
      <TripMap points={snapshot.acceptedPoints} onTileError={() => setMapFailed(true)} />
      {snapshot.acceptedPoints.length === 0 && !stale ? (
        <p role="status" className="notice">
          <strong>Aguardando um sinal GPS preciso.</strong> A viagem já começou; distância e trajeto
          serão registrados a partir do primeiro ponto confiável.
        </p>
      ) : null}
      {mapFailed ? (
        <p role="status" className="notice">
          O mapa está indisponível. A captura e as métricas continuam funcionando.
        </p>
      ) : null}
      <div className="trip-status-strip">
        <p>
          <strong>
            {stale
              ? 'Captura interrompida'
              : uploadsNatively
                ? 'Captura em segundo plano'
                : 'Captura em primeiro plano'}
          </strong>
          <br />
          {stale
            ? 'Nenhum ponto novo será somado a esta viagem.'
            : uploadsNatively
              ? 'O registro continua com o Waze aberto e a tela bloqueada.'
              : 'No navegador, mantenha esta tela aberta.'}
        </p>
        <p>
          <strong>{online ? 'Sincronização ativa' : 'Sem conexão'}</strong>
          <br />
          {uploadsNatively
            ? 'O serviço nativo envia os pontos capturados.'
            : `${pending} ${pending === 1 ? 'ponto pendente' : 'pontos pendentes'}.`}
        </p>
      </div>
      {captureError ? (
        <p role="alert" className="error-message">
          {captureError}
        </p>
      ) : null}
      <div className="active-actions">
        {destination ? (
          <button
            className="secondary-button"
            onClick={() => void navigateToDestination(destination)}
          >
            Abrir destino no Waze
          </button>
        ) : null}
        <button
          className="finish-button"
          disabled={finishing || cancelling}
          onClick={() => void finish()}
        >
          {finishing ? 'Finalizando registro…' : 'Finalizar viagem'}
        </button>
        {confirmingCancel ? (
          <div className="cancel-confirm" role="group" aria-label="Confirmar cancelamento">
            <p>
              Cancelar apaga esta viagem e os {snapshot.acceptedPoints.length}{' '}
              {snapshot.acceptedPoints.length === 1 ? 'ponto registrado' : 'pontos registrados'}.
              Não dá para desfazer.
            </p>
            <button
              className="secondary-button"
              disabled={cancelling}
              onClick={() => setConfirmingCancel(false)}
            >
              Voltar
            </button>
            <button className="danger-button" disabled={cancelling} onClick={() => void cancel()}>
              {cancelling ? 'Cancelando…' : 'Apagar viagem'}
            </button>
          </div>
        ) : (
          <button
            className="cancel-button"
            disabled={finishing || cancelling}
            onClick={() => setConfirmingCancel(true)}
          >
            Cancelar viagem
          </button>
        )}
      </div>
    </div>
  );
}
