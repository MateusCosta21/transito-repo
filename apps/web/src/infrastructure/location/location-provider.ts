import type { LocationSample, TrackingOptions } from '@trip/shared';

export type LocationPermission = 'granted' | 'denied' | 'prompt';
export type LocationErrorCode = 'PERMISSION_DENIED' | 'UNAVAILABLE' | 'TIMEOUT' | 'UNKNOWN';

export class LocationError extends Error {
  constructor(
    readonly code: LocationErrorCode,
    message: string,
    options?: ErrorOptions,
  ) {
    super(message, options);
    this.name = 'LocationError';
  }
}

export interface LocationWatch {
  stop(): Promise<void>;
}

export interface LocationProvider {
  readonly platform: 'web' | 'capacitor';
  readonly supportsBackground: boolean;
  requestPermission(): Promise<LocationPermission>;
  getCurrentPosition(options: TrackingOptions): Promise<LocationSample>;
  watch(
    options: TrackingOptions,
    onSample: (sample: LocationSample) => void,
    onError: (error: LocationError) => void,
  ): Promise<LocationWatch>;
}

interface ErrorWithCode {
  code?: string | number;
  message?: string;
}

export function toLocationError(error: unknown): LocationError {
  if (error instanceof LocationError) return error;
  const candidate = typeof error === 'object' && error !== null ? (error as ErrorWithCode) : {};
  const normalizedCode = String(candidate.code ?? '').toUpperCase();
  const message = candidate.message?.toLowerCase() ?? '';

  if (normalizedCode === '1' || normalizedCode.includes('DENIED') || message.includes('denied')) {
    return new LocationError(
      'PERMISSION_DENIED',
      'A localização está bloqueada. Libere o acesso nas configurações do dispositivo.',
      { cause: error },
    );
  }
  if (
    normalizedCode === '2' ||
    normalizedCode.includes('UNAVAILABLE') ||
    message.includes('unavailable')
  ) {
    return new LocationError(
      'UNAVAILABLE',
      'Não foi possível obter sua localização. Verifique se o GPS está ligado.',
      { cause: error },
    );
  }
  if (normalizedCode === '3' || normalizedCode.includes('TIMEOUT') || message.includes('timeout')) {
    return new LocationError(
      'TIMEOUT',
      'O GPS demorou para responder. Vá para uma área aberta e tente novamente.',
      { cause: error },
    );
  }
  return new LocationError('UNKNOWN', 'Não foi possível acessar sua localização.', {
    cause: error,
  });
}
