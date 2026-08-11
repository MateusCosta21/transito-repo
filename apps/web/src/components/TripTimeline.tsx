import type { TripDetail } from '@trip/shared';

interface Event {
  key: string;
  at: string;
  title: string;
  detail: string;
}
const time = (value: string) =>
  new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' }).format(new Date(value));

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
      events.push({
        key: `${stop.id}-stop`,
        at: stop.startedAt,
        title: 'Parada',
        detail: `${Math.round(stop.durationMs / 60_000)} minutos`,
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
