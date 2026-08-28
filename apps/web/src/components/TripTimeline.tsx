import type { TripDetail } from '@trip/shared';

interface Event {
  key: string;
  at: string;
  title: string;
  detail: string;
}
const time = (value: string) =>
  new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(new Date(value));

/** Seconds matter for a traffic light; minutes are the wrong unit below a minute. */
const duration = (milliseconds: number): string => {
  const seconds = Math.round(milliseconds / 1_000);
  if (seconds < 90) return `${seconds} s`;
  const minutes = Math.round(seconds / 60);
  return `${minutes} min`;
};

export function TripTimeline({ trip }: { trip: TripDetail }) {
  const events: Event[] = [
    {
      key: 'start',
      at: trip.startedAt,
      title: 'Partida',
      detail: trip.originLabel ?? 'Origem registrada por GPS',
    },
  ];
  [...trip.stops]
    .sort((a, b) => a.startedAt.localeCompare(b.startedAt))
    .forEach((stop) => {
      // A stop was long enough to be somewhere you went; a pause is the drive itself —
      // a light, a queue — so it gets one line rather than a stop-and-resume pair.
      if (stop.kind === 'PAUSE') {
        events.push({
          key: `${stop.id}-pause`,
          at: stop.startedAt,
          title: 'Parado no trânsito',
          detail: duration(stop.durationMs),
        });
        return;
      }
      events.push({
        key: `${stop.id}-stop`,
        at: stop.startedAt,
        title: 'Parada',
        detail: duration(stop.durationMs),
      });
      events.push({
        key: `${stop.id}-resume`,
        at: stop.endedAt,
        title: 'Retomada',
        detail: 'Movimento retomado',
      });
    });
  if (trip.finishedAt)
    events.push({
      key: 'finish',
      at: trip.finishedAt,
      title: 'Chegada',
      detail: trip.destination?.label ?? 'Destino registrado por GPS',
    });
  events.sort((a, b) => a.at.localeCompare(b.at));
  return (
    <ol className="trip-timeline">
      {events.map((event) => (
        <li key={event.key}>
          <time dateTime={event.at}>{time(event.at)}</time>
          <div>
            <strong>{event.title}</strong>
            <span>{event.detail}</span>
          </div>
        </li>
      ))}
    </ol>
  );
}
