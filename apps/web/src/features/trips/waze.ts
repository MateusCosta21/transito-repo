import { destinationSchema, type Destination } from '@trip/shared';
import { AppLauncher } from '@capacitor/app-launcher';
import { Capacitor } from '@capacitor/core';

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

export function buildWazeAppUrl(destination: Destination): string {
  return buildWazeUrl(destination).replace('https://waze.com/ul?', 'waze://?');
}

interface WazeLauncher {
  canOpenUrl(options: { url: string }): Promise<{ value: boolean }>;
  openUrl(options: { url: string }): Promise<{ completed: boolean }>;
}

export async function openWaze(
  destination: Destination,
  options: {
    isNative?: boolean;
    launcher?: WazeLauncher;
    opener?: typeof window.open;
  } = {},
): Promise<void> {
  if (options.isNative ?? Capacitor.isNativePlatform()) {
    const launcher = options.launcher ?? AppLauncher;
    const appUrl = buildWazeAppUrl(destination);
    const target = (await launcher.canOpenUrl({ url: 'waze://' })).value
      ? appUrl
      : buildWazeUrl(destination);
    await launcher.openUrl({ url: target });
    return;
  }
  (options.opener ?? window.open)(buildWazeUrl(destination), '_blank', 'noopener,noreferrer');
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
