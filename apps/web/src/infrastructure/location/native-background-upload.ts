import { Capacitor, registerPlugin } from '@capacitor/core';

interface NativeBackgroundUploadPlugin {
  configure(options: { tripId: string; apiBaseUrl: string }): Promise<void>;
}

export interface NativeBackgroundUploadGateway {
  configure(tripId: string): Promise<void>;
}

const NativeBackgroundUpload =
  registerPlugin<NativeBackgroundUploadPlugin>('NativeBackgroundUpload');
const apiBaseUrl =
  typeof import.meta.env.VITE_API_URL === 'string' ? import.meta.env.VITE_API_URL : '/api/v1';

export const nativeBackgroundUpload: NativeBackgroundUploadGateway = {
  async configure(tripId) {
    if (!Capacitor.isNativePlatform()) return;
    await NativeBackgroundUpload.configure({ tripId, apiBaseUrl });
  },
};
