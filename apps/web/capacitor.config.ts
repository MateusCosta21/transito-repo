import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'br.com.diariodeestrada.app',
  appName: 'Diário de Estrada',
  webDir: 'dist',
  server: { androidScheme: 'https' },
  android: { useLegacyBridge: true },
  plugins: {
    CapacitorHttp: { enabled: true },
  },
};

export default config;
