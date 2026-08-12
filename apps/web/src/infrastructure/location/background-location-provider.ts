import type { LocationSample, TrackingOptions } from '@trip/shared';
import {
  BackgroundGeolocation,
  type BackgroundGeolocationPlugin,
  type Location,
} from '@capgo/background-geolocation';

import {
  toLocationError,
  type LocationError,
  type LocationPermission,
  type LocationProvider,
  type LocationWatch,
} from './location-provider.js';
import {
  notificationPermission,
  type NotificationPermissionGateway,
} from './notification-permission.js';

const clientPointIdFrom = (time = Date.now()) =>
  `00000000-0000-4000-8000-${Math.trunc(time).toString(16).slice(-12).padStart(12, '0')}`;

const sampleFrom = (location: Location, id: string): LocationSample => ({
  clientPointId: id,
  latitude: location.latitude,
  longitude: location.longitude,
  recordedAt: new Date(location.time ?? Date.now()).toISOString(),
  accuracyM: location.accuracy,
  speedMps: location.speed,
  altitudeM: location.altitude,
});

export class BackgroundLocationProvider implements LocationProvider {
  readonly platform = 'capacitor' as const;
  readonly supportsBackground = true;

  constructor(
    private readonly foreground: LocationProvider,
    private readonly background: BackgroundGeolocationPlugin = BackgroundGeolocation,
    private readonly id: (time?: number) => string = clientPointIdFrom,
    private readonly notifications: NotificationPermissionGateway = notificationPermission,
  ) {}

  async requestPermission(): Promise<LocationPermission> {
    const location = await this.foreground.requestPermission();
    if (location !== 'granted') return location;
    return (await this.notifications.request()) ? 'granted' : 'denied';
  }

  getCurrentPosition(options: TrackingOptions): Promise<LocationSample> {
    return this.foreground.getCurrentPosition(options);
  }

  async watch(
    options: TrackingOptions,
    onSample: (sample: LocationSample) => void,
    onError: (error: LocationError) => void,
  ): Promise<LocationWatch> {
    await this.background.start(
      {
        backgroundTitle: 'Diário de Estrada em viagem',
        backgroundMessage: 'Registrando seu trajeto com o GPS.',
        requestPermissions: true,
        stale: false,
        distanceFilter: options.minimumDistanceM,
      },
      (location, error) => {
        if (error) onError(toLocationError(error));
        else if (location) onSample(sampleFrom(location, this.id(location.time ?? undefined)));
      },
    );
    let stopped = false;
    return {
      stop: async () => {
        if (stopped) return;
        stopped = true;
        await this.background.stop();
      },
    };
  }
}
