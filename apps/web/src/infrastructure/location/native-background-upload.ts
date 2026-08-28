import { Capacitor, registerPlugin } from '@capacitor/core';

import { readSession } from '../../features/auth/session.js';

interface NativeBackgroundUploadPlugin {
  configure(options: { tripId: string; apiBaseUrl: string; authToken: string }): Promise<void>;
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
    // The plugin uploads from outside the WebView and cannot read the session itself.
    const authToken = readSession()?.token;
    if (!authToken) throw new Error('Sem sessão para configurar o envio nativo.');
    await NativeBackgroundUpload.configure({ tripId, apiBaseUrl, authToken });
  },
};
