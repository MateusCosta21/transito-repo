import { Capacitor } from '@capacitor/core';

import { CapacitorLocationProvider } from './capacitor-location-provider.js';
import { BackgroundLocationProvider } from './background-location-provider.js';
import type { LocationProvider } from './location-provider.js';
import { WebLocationProvider } from './web-location-provider.js';

interface ProviderSelectorOptions {
  isNativePlatform?: () => boolean;
  createWeb?: () => LocationProvider;
  createCapacitor?: () => LocationProvider;
}

export function createLocationProvider(options: ProviderSelectorOptions = {}): LocationProvider {
  const isNativePlatform = options.isNativePlatform ?? (() => Capacitor.isNativePlatform());
  if (isNativePlatform()) {
    return (
      options.createCapacitor?.() ?? new BackgroundLocationProvider(new CapacitorLocationProvider())
    );
  }
  return options.createWeb?.() ?? new WebLocationProvider();
}

export * from './capacitor-location-provider.js';
export * from './background-location-provider.js';
export * from './location-provider.js';
export * from './web-location-provider.js';
