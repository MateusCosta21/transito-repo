import { Geolocation } from '@capacitor/geolocation';
import type { LocationSample, TrackingOptions } from '@trip/shared';

import {
  type LocationPermission,
  type LocationProvider,
  type LocationWatch,
  toLocationError,
} from './location-provider.js';

interface NativePosition {
  timestamp: number;
  coords: {
    latitude: number;
    longitude: number;
    accuracy: number;
    speed: number | null;
    altitude: number | null;
  };
}

interface CapacitorGeolocationAdapter {
  checkPermissions(): Promise<{ location: string; coarseLocation: string }>;
  requestPermissions(): Promise<{ location: string; coarseLocation: string }>;
  getCurrentPosition(options: {
    enableHighAccuracy: boolean;
    timeout: number;
    maximumAge: number;
  }): Promise<NativePosition>;
  watchPosition(
    options: { enableHighAccuracy: boolean; timeout: number; maximumAge: number },
    callback: (position: NativePosition | null, error?: unknown) => void,
  ): Promise<string>;
  clearWatch(options: { id: string }): Promise<void>;
}

function mapPermission(state: string): LocationPermission {
  if (state === 'granted') return 'granted';
  if (state === 'denied') return 'denied';
  return 'prompt';
}

function nativeOptions(options: TrackingOptions) {
  return {
    enableHighAccuracy: true,
    timeout: options.timeoutMs,
    maximumAge: options.intervalMs,
  };
}

function mapNativePosition(position: NativePosition, idFactory: () => string): LocationSample {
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

export class CapacitorLocationProvider implements LocationProvider {
  readonly platform = 'capacitor';
  readonly supportsBackground = false;

  constructor(
    private readonly geolocation: CapacitorGeolocationAdapter = Geolocation,
    private readonly idFactory: () => string = () => globalThis.crypto.randomUUID(),
  ) {}

  async requestPermission(): Promise<LocationPermission> {
    try {
      const current = await this.geolocation.checkPermissions();
      if (current.location === 'granted' || current.coarseLocation === 'granted') return 'granted';
      if (current.location === 'denied' && current.coarseLocation === 'denied') return 'denied';
      const requested = await this.geolocation.requestPermissions();
      return mapPermission(requested.location);
    } catch (error) {
      throw toLocationError(error);
    }
  }

  async getCurrentPosition(options: TrackingOptions): Promise<LocationSample> {
    try {
      const position = await this.geolocation.getCurrentPosition(nativeOptions(options));
      return mapNativePosition(position, this.idFactory);
    } catch (error) {
      throw toLocationError(error);
    }
  }

  async watch(
    options: TrackingOptions,
    onSample: (sample: LocationSample) => void,
    onError: (error: ReturnType<typeof toLocationError>) => void,
  ): Promise<LocationWatch> {
    try {
      const id = await this.geolocation.watchPosition(nativeOptions(options), (position, error) => {
        if (error) onError(toLocationError(error));
        else if (position) onSample(mapNativePosition(position, this.idFactory));
      });
      return { stop: () => this.geolocation.clearWatch({ id }) };
    } catch (error) {
      throw toLocationError(error);
    }
  }
}
