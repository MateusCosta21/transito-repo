import { describe, expect, it, vi } from 'vitest';

import { buildWazeUrl, openWaze } from './waze.js';

describe('Waze navigation', () => {
  it('builds the exact encoded universal deep link', () => {
    expect(buildWazeUrl({ label: 'Praia do Futuro, Fortaleza - CE' })).toBe(
      'https://waze.com/ul?q=Praia+do+Futuro%2C+Fortaleza+-+CE&navigate=yes&utm_source=diario_de_estrada',
    );
  });

  it('keeps coordinate-only destinations as a backwards-compatible fallback', () => {
    expect(buildWazeUrl({ latitude: -3.719, longitude: -38.468 })).toBe(
      'https://waze.com/ul?ll=-3.719%2C-38.468&navigate=yes&utm_source=diario_de_estrada',
    );
  });

  it('opens only the external navigator without trip-state effects', () => {
    const opener = vi.fn();
    openWaze({ label: 'Praia do Futuro, Fortaleza - CE' }, opener);
    expect(opener).toHaveBeenCalledWith(
      'https://waze.com/ul?q=Praia+do+Futuro%2C+Fortaleza+-+CE&navigate=yes&utm_source=diario_de_estrada',
      '_blank',
      'noopener,noreferrer',
    );
  });
});
