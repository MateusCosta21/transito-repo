import { destinationSchema, type Destination } from '@trip/shared';

const key = (tripId: string) => `trip-destination:${tripId}`;

export function buildWazeUrl(destination: Destination): string {
  const query = new URLSearchParams();
  if (destination.label) query.set('q', destination.label);
  else if (destination.latitude !== undefined && destination.longitude !== undefined) {
    query.set('ll', `${destination.latitude},${destination.longitude}`);
  }
  query.set('navigate', 'yes');
  query.set('utm_source', 'diario_de_estrada');
  return `https://waze.com/ul?${query.toString()}`;
}

export function openWaze(destination: Destination, opener: typeof window.open = window.open): void {
  opener(buildWazeUrl(destination), '_blank', 'noopener,noreferrer');
}

export function storeActiveDestination(tripId: string, destination: Destination): void {
  localStorage.setItem(key(tripId), JSON.stringify(destination));
}

export function readActiveDestination(tripId: string): Destination | null {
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
