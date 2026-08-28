import { Capacitor, registerPlugin } from '@capacitor/core';
import type { Destination } from '@trip/shared';

interface NativeDestinationResolver {
  resolve(options: { query: string }): Promise<{ latitude: number; longitude: number }>;
  suggest(options: { query: string }): Promise<{ suggestions: DestinationSuggestion[] }>;
}

export interface DestinationSuggestion {
  label: string;
  latitude: number;
  longitude: number;
}

const NativeResolver = registerPlugin<NativeDestinationResolver>('DestinationResolver');

export interface DestinationResolver {
  resolve(label: string): Promise<Destination>;
  /** Address completions for what has been typed so far; empty when unavailable. */
  suggest(query: string): Promise<DestinationSuggestion[]>;
}

export class AndroidDestinationResolver implements DestinationResolver {
  constructor(
    private readonly native = NativeResolver,
    private readonly isNative = () => Capacitor.isNativePlatform(),
  ) {}

  async suggest(query: string): Promise<DestinationSuggestion[]> {
    // Only Android has a geocoder here; in the browser the field stays a plain text input.
    if (!this.isNative()) return [];
    try {
      const { suggestions } = await this.native.suggest({ query });
      return Array.isArray(suggestions) ? suggestions.slice(0, 5) : [];
    } catch {
      return [];
    }
  }

  async resolve(label: string): Promise<Destination> {
    if (!this.isNative()) return { label };
    try {
      const coordinates = await this.native.resolve({ query: label });
      return { label, ...coordinates };
    } catch {
      return { label };
    }
  }
}

export const destinationResolver = new AndroidDestinationResolver();
