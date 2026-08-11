import { destinationSchema, type Coordinates } from '@trip/shared';

const key = (tripId: string) => `trip-destination:${tripId}`;

export function buildWazeUrl(destination: Coordinates): string {
  const query = new URLSearchParams({
    ll: `${destination.latitude},${destination.longitude}`,
    navigate: 'yes',
    utm_source: 'diario_de_estrada',
  });
  return `https://waze.com/ul?${query.toString()}`;
}

export function openWaze(destination: Coordinates, opener: typeof window.open = window.open): void {
  opener(buildWazeUrl(destination), '_blank', 'noopener,noreferrer');
}

export function storeActiveDestination(tripId: string, destination: Coordinates): void {
  localStorage.setItem(key(tripId), JSON.stringify(destination));
}

export function readActiveDestination(tripId: string): Coordinates | null {
  try {
    const parsed = destinationSchema.safeParse(
      JSON.parse(localStorage.getItem(key(tripId)) ?? 'null'),
    );
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function clearActiveDestination(tripId: string): void {
  localStorage.removeItem(key(tripId));
}
