import { Capacitor, registerPlugin } from '@capacitor/core';
import type { Destination } from '@trip/shared';

interface NativeDestinationResolver {
  resolve(options: { query: string }): Promise<{ latitude: number; longitude: number }>;
}

const NativeResolver = registerPlugin<NativeDestinationResolver>('DestinationResolver');

export interface DestinationResolver {
  resolve(label: string): Promise<Destination>;
}

export class AndroidDestinationResolver implements DestinationResolver {
  constructor(
    private readonly native = NativeResolver,
    private readonly isNative = () => Capacitor.isNativePlatform(),
  ) {}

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
