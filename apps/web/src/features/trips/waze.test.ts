import { describe, expect, it, vi } from 'vitest';

import { buildWazeUrl, openWaze } from './waze.js';

describe('Waze navigation', () => {
  it('builds the exact encoded universal deep link', () => {
    expect(buildWazeUrl({ latitude: -3.719, longitude: -38.468 })).toBe(
      'https://waze.com/ul?ll=-3.719%2C-38.468&navigate=yes&utm_source=diario_de_estrada',
    );
  });

  it('opens only the external navigator without trip-state effects', () => {
    const opener = vi.fn();
    openWaze({ latitude: -3.719, longitude: -38.468 }, opener);
    expect(opener).toHaveBeenCalledWith(
      'https://waze.com/ul?ll=-3.719%2C-38.468&navigate=yes&utm_source=diario_de_estrada',
      '_blank',
      'noopener,noreferrer',
    );
  });
});
