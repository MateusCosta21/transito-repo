import type { LocationSample, TrackingOptions } from '@trip/shared';

import {
  LocationError,
  type LocationPermission,
  type LocationProvider,
  type LocationWatch,
  toLocationError,
} from './location-provider.js';

type IdFactory = () => string;

function mapPosition(position: GeolocationPosition, idFactory: IdFactory): LocationSample {
  return {
    clientPointId: idFactory(),
    latitude: position.coords.latitude,
    longitude: position.coords.longitude,
    recordedAt: new Date(position.timestamp).toISOString(),
    accuracyM: position.coords.accuracy,
    speedMps: position.coords.speed,
    altitudeM: position.coords.altitude,
  };
}

function positionOptions(options: TrackingOptions): PositionOptions {
  return {
    enableHighAccuracy: true,
    maximumAge: Math.max(0, options.intervalMs),
    timeout: options.timeoutMs,
  };
}

export class WebLocationProvider implements LocationProvider {
  readonly platform = 'web';
  readonly supportsBackground = false;

  constructor(
    private readonly geolocation: Geolocation | undefined = globalThis.navigator?.geolocation,
    private readonly permissions: Permissions | undefined = globalThis.navigator?.permissions,
    private readonly idFactory: IdFactory = () => globalThis.crypto.randomUUID(),
  ) {}

  async requestPermission(): Promise<LocationPermission> {
    if (!this.geolocation) return 'denied';
    if (!this.permissions) return 'prompt';

    try {
      const status = await this.permissions.query({ name: 'geolocation' });
      return status.state;
    } catch {
      return 'prompt';
    }
  }

  async getCurrentPosition(options: TrackingOptions): Promise<LocationSample> {
    if (!this.geolocation) {
      throw new LocationError('UNAVAILABLE', 'Este navegador não oferece acesso à localização.');
    }

    return new Promise((resolve, reject) => {
      this.geolocation?.getCurrentPosition(
        (position) => resolve(mapPosition(position, this.idFactory)),
        (error) => reject(toLocationError(error)),
        positionOptions(options),
      );
    });
  }

  watch(
    options: TrackingOptions,
    onSample: (sample: LocationSample) => void,
    onError: (error: LocationError) => void,
  ): Promise<LocationWatch> {
    if (!this.geolocation) {
      return Promise.reject(
        new LocationError('UNAVAILABLE', 'Este navegador não oferece acesso à localização.'),
      );
    }

    const watchId = this.geolocation.watchPosition(
      (position) => onSample(mapPosition(position, this.idFactory)),
      (error) => onError(toLocationError(error)),
      positionOptions(options),
    );
    const geolocation = this.geolocation;

    return Promise.resolve({
      stop: () => {
        geolocation.clearWatch(watchId);
        return Promise.resolve();
      },
    });
  }
}
