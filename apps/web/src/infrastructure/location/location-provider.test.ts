import type { TrackingOptions } from '@trip/shared';
import type {
  BackgroundGeolocationPlugin,
  CallbackError,
  Location as BackgroundLocation,
  StartOptions,
} from '@capgo/background-geolocation';
import { describe, expect, it, vi } from 'vitest';

import { CapacitorLocationProvider } from './capacitor-location-provider.js';
import { BackgroundLocationProvider } from './background-location-provider.js';
import { createLocationProvider } from './index.js';
import type { LocationProvider } from './location-provider.js';
import { WebLocationProvider } from './web-location-provider.js';

const options: TrackingOptions = {
  intervalMs: 10_000,
  minimumDistanceM: 10,
  maximumAccuracyM: 50,
  timeoutMs: 15_000,
};

const browserPosition: GeolocationPosition = {
  timestamp: Date.parse('2026-08-10T14:00:00.000Z'),
  coords: {
    latitude: -3.7319,
    longitude: -38.5267,
    accuracy: 12,
    altitude: null,
    altitudeAccuracy: null,
    heading: null,
    speed: null,
    toJSON: () => ({}),
  },
  toJSON: () => ({}),
};

describe('location provider selection', () => {
  const web = { platform: 'web' } as LocationProvider;
  const native = { platform: 'capacitor' } as LocationProvider;

  it('selects only the web foreground provider in a browser', () => {
    expect(
      createLocationProvider({
        isNativePlatform: () => false,
        createWeb: () => web,
        createCapacitor: () => native,
      }),
    ).toBe(web);
  });

  it('selects the Capacitor provider on a native platform', () => {
    expect(
      createLocationProvider({
        isNativePlatform: () => true,
        createWeb: () => web,
        createCapacitor: () => native,
      }),
    ).toBe(native);
  });
});

describe('WebLocationProvider', () => {
  it('maps every browser position field and explicitly has no background support', async () => {
    const geolocation = {
      getCurrentPosition: vi.fn((success: PositionCallback) => success(browserPosition)),
      watchPosition: vi.fn(),
      clearWatch: vi.fn(),
    } as unknown as Geolocation;
    const provider = new WebLocationProvider(geolocation, undefined, () => 'point-1');

    await expect(provider.getCurrentPosition(options)).resolves.toEqual({
      clientPointId: 'point-1',
      latitude: -3.7319,
      longitude: -38.5267,
      recordedAt: '2026-08-10T14:00:00.000Z',
      accuracyM: 12,
      speedMps: null,
      altitudeM: null,
    });
    expect(provider.supportsBackground).toBe(false);
  });

  it('maps watched samples and clears the exact foreground watch', async () => {
    let success: PositionCallback = () => undefined;
    const clearWatch = vi.fn();
    const geolocation = {
      getCurrentPosition: vi.fn(),
      watchPosition: vi.fn((callback: PositionCallback) => {
        success = callback;
        return 42;
      }),
      clearWatch,
    } as unknown as Geolocation;
    const onSample = vi.fn();
    const provider = new WebLocationProvider(geolocation, undefined, () => 'watched-point');

    const watch = await provider.watch(options, onSample, vi.fn());
    success(browserPosition);
    expect(onSample).toHaveBeenCalledWith(
      expect.objectContaining({ clientPointId: 'watched-point' }),
    );
    await watch.stop();
    expect(clearWatch).toHaveBeenCalledWith(42);
  });

  it.each([
    [1, 'PERMISSION_DENIED'],
    [2, 'UNAVAILABLE'],
    [3, 'TIMEOUT'],
  ] as const)('maps browser error %s to %s', async (code, expectedCode) => {
    const geolocation = {
      getCurrentPosition: vi.fn((_success: PositionCallback, failure: PositionErrorCallback) =>
        failure({ code, message: 'GPS failure' } as GeolocationPositionError),
      ),
      watchPosition: vi.fn(),
      clearWatch: vi.fn(),
    } as unknown as Geolocation;
    const provider = new WebLocationProvider(geolocation);

    await expect(provider.getCurrentPosition(options)).rejects.toMatchObject({
      code: expectedCode,
    });
  });

  it('reports unavailable when the browser has no Geolocation API', async () => {
    const provider = new WebLocationProvider(undefined, undefined, () => 'unused');
    await expect(provider.getCurrentPosition(options)).rejects.toEqual(
      expect.objectContaining({ code: 'UNAVAILABLE' }),
    );
  });
});

describe('CapacitorLocationProvider', () => {
  it('maps a native sample and clears its native watch identifier', async () => {
    const nativePosition = { ...browserPosition, coords: { ...browserPosition.coords } };
    let callback: (position: typeof nativePosition | null, error?: unknown) => void = () =>
      undefined;
    const clearWatch = vi.fn(() => Promise.resolve());
    const adapter = {
      checkPermissions: vi.fn(() =>
        Promise.resolve({ location: 'granted', coarseLocation: 'granted' }),
      ),
      requestPermissions: vi.fn(),
      getCurrentPosition: vi.fn(() => Promise.resolve(nativePosition)),
      watchPosition: vi.fn((_options, watcher: typeof callback) => {
        callback = watcher;
        return Promise.resolve('native-watch');
      }),
      clearWatch,
    };
    const provider = new CapacitorLocationProvider(adapter, () => 'native-point');
    const onSample = vi.fn();

    await expect(provider.getCurrentPosition(options)).resolves.toMatchObject({
      clientPointId: 'native-point',
      latitude: -3.7319,
      longitude: -38.5267,
    });
    const watch = await provider.watch(options, onSample, vi.fn());
    callback(nativePosition);
    expect(onSample).toHaveBeenCalledWith(
      expect.objectContaining({ clientPointId: 'native-point' }),
    );
    await watch.stop();
    expect(clearWatch).toHaveBeenCalledWith({ id: 'native-watch' });
    expect(provider.supportsBackground).toBe(false);
  });
});

describe('BackgroundLocationProvider', () => {
  it('requires both precise location and Android notification permission', async () => {
    const foreground = {
      requestPermission: vi.fn().mockResolvedValue('granted'),
    } as unknown as LocationProvider;
    const notifications = { request: vi.fn().mockResolvedValue(true) };
    const provider = new BackgroundLocationProvider(
      foreground,
      {} as BackgroundGeolocationPlugin,
      () => 'unused',
      notifications,
    );

    await expect(provider.requestPermission()).resolves.toBe('granted');
    expect(notifications.request).toHaveBeenCalledTimes(1);

    notifications.request.mockResolvedValue(false);
    await expect(provider.requestPermission()).resolves.toBe('denied');
  });

  it('streams native samples with a persistent notification and stops exactly once', async () => {
    let callback: (location?: BackgroundLocation, error?: CallbackError) => void = () => undefined;
    const start = vi.fn(
      (
        _options: StartOptions,
        next: (location?: BackgroundLocation, error?: CallbackError) => void,
      ) => {
        callback = next;
        return Promise.resolve();
      },
    );
    const stop = vi.fn(() => Promise.resolve());
    const background = {
      start,
      stop,
    } as unknown as BackgroundGeolocationPlugin;
    const foreground = {
      requestPermission: vi.fn(),
      getCurrentPosition: vi.fn(),
    } as unknown as LocationProvider;
    const provider = new BackgroundLocationProvider(foreground, background);
    const onSample = vi.fn();
    const watch = await provider.watch(options, onSample, vi.fn());
    callback({
      latitude: -3.7319,
      longitude: -38.5267,
      accuracy: 7,
      altitude: null,
      altitudeAccuracy: null,
      simulated: false,
      bearing: null,
      speed: 12,
      time: Date.parse('2026-08-11T15:00:00.000Z'),
    });
    expect(start).toHaveBeenCalledWith(
      expect.objectContaining({
        backgroundMessage: 'Registrando seu trajeto com o GPS.',
        distanceFilter: 10,
      }),
      expect.any(Function),
    );
    expect(onSample).toHaveBeenCalledWith({
      clientPointId: '00000000-0000-4000-8000-019ff1566980',
      latitude: -3.7319,
      longitude: -38.5267,
      recordedAt: '2026-08-11T15:00:00.000Z',
      accuracyM: 7,
      speedMps: 12,
      altitudeM: null,
    });
    expect(provider.supportsBackground).toBe(true);
    await watch.stop();
    await watch.stop();
    expect(stop).toHaveBeenCalledTimes(1);
  });
});
