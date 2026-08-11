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
    private readonly id: () => string = () => crypto.randomUUID(),
  ) {}

  requestPermission(): Promise<LocationPermission> {
    return this.foreground.requestPermission();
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
        else if (location) onSample(sampleFrom(location, this.id()));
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
