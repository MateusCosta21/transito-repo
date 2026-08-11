import type { TripSnapshot, TripStop } from '@trip/shared';
import { CircleMarker, MapContainer, Marker, Polyline, TileLayer } from 'react-leaflet';

export function acceptedPointPath(points: TripSnapshot['acceptedPoints']): [number, number][] {
  return points.map((point) => [point.latitude, point.longitude]);
}

export function TripMap({
  points,
  stops = [],
  finished = false,
  onTileError,
}: {
  points: TripSnapshot['acceptedPoints'];
  stops?: TripStop[];
  finished?: boolean;
  onTileError: () => void;
}) {
  const path = acceptedPointPath(points);
  const center = path.at(-1) ?? [-3.7319, -38.5267];
  return (
    <div className="trip-map" role="region" aria-label="Mapa do trajeto real">
      <MapContainer center={center} zoom={15} scrollWheelZoom={false}>
        <TileLayer
          attribution="&copy; OpenStreetMap contributors"
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          eventHandlers={{ tileerror: onTileError }}
        />
        {path.length > 1 ? (
          <Polyline positions={path} pathOptions={{ color: '#c54b19', weight: 5 }} />
        ) : null}
        {path[0] ? (
          <CircleMarker
            center={path[0]}
            radius={7}
            pathOptions={{ color: '#264236', fillOpacity: 1 }}
          />
        ) : null}
        {stops.map((stop) => (
          <CircleMarker
            key={stop.id}
            center={[stop.latitude, stop.longitude]}
            radius={9}
            pathOptions={{ color: '#8b6818', fillOpacity: 0.8 }}
          />
        ))}
        {finished && path.at(-1) ? <Marker position={path.at(-1)!} /> : null}
      </MapContainer>
    </div>
  );
}
