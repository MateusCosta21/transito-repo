import type { LocationSample } from '@trip/shared';

const EARTH_RADIUS_METERS = 6_371_008.8;

export function distanceMeters(
  from: Pick<LocationSample, 'latitude' | 'longitude'>,
  to: Pick<LocationSample, 'latitude' | 'longitude'>,
): number {
  const radians = Math.PI / 180;
  const latitudeDelta = (to.latitude - from.latitude) * radians;
  const longitudeDelta = (to.longitude - from.longitude) * radians;
  const fromLatitude = from.latitude * radians;
  const toLatitude = to.latitude * radians;
  const value =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(fromLatitude) * Math.cos(toLatitude) * Math.sin(longitudeDelta / 2) ** 2;
  return 2 * EARTH_RADIUS_METERS * Math.asin(Math.sqrt(value));
}

export function confirmsVehicleMovement(
  previous: LocationSample,
  current: LocationSample,
): boolean {
  const elapsedSeconds = (Date.parse(current.recordedAt) - Date.parse(previous.recordedAt)) / 1_000;
  if (elapsedSeconds <= 0 || previous.accuracyM > 50 || current.accuracyM > 50) return false;
  const displacement = distanceMeters(previous, current);
  const threshold = Math.max(15, previous.accuracyM + current.accuracyM);
  const speed = displacement / elapsedSeconds;
  return displacement >= threshold && speed >= 1.5 && speed <= 60;
}

export function confirmsArrival(
  sample: LocationSample,
  destination: { latitude: number; longitude: number },
): boolean {
  return (
    sample.accuracyM <= 30 &&
    (sample.speedMps ?? 0) <= 2 &&
    distanceMeters(sample, destination) <= 60
  );
}

/**
 * A live trip receives a point every few seconds, so a longer silence means capture died
 * with the trip still open. Reopening such a trip would append today's route to it and,
 * because only one trip can be active, would also block every new trip.
 */
export const STALE_TRIP_SILENCE_MS = 3 * 60 * 60 * 1_000;

export function lastActivityAt(trip: {
  startedAt: string;
  acceptedPoints: readonly { recordedAt: string }[];
}): string {
  return trip.acceptedPoints.at(-1)?.recordedAt ?? trip.startedAt;
}

export function isStaleTrip(
  trip: { startedAt: string; acceptedPoints: readonly { recordedAt: string }[] },
  now = Date.now(),
): boolean {
  return now - Date.parse(lastActivityAt(trip)) > STALE_TRIP_SILENCE_MS;
}
