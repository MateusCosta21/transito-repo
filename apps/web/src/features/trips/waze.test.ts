import { describe, expect, it, vi } from 'vitest';

import { buildWazeAppUrl, buildWazeUrl, openWaze } from './waze.js';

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

  it('opens only the external navigator without trip-state effects', async () => {
    const opener = vi.fn();
    await openWaze({ label: 'Praia do Futuro, Fortaleza - CE' }, { isNative: false, opener });
    expect(opener).toHaveBeenCalledWith(
      'https://waze.com/ul?q=Praia+do+Futuro%2C+Fortaleza+-+CE&navigate=yes&utm_source=diario_de_estrada',
      '_blank',
      'noopener,noreferrer',
    );
  });

  it('opens the installed Waze app directly on native Android', async () => {
    const launcher = {
      canOpenUrl: vi.fn().mockResolvedValue({ value: true }),
      openUrl: vi.fn().mockResolvedValue({ completed: true }),
    };
    await openWaze({ label: 'Praia do Futuro, Fortaleza - CE' }, { isNative: true, launcher });
    expect(buildWazeAppUrl({ label: 'Praia do Futuro, Fortaleza - CE' })).toBe(
      'waze://?q=Praia+do+Futuro%2C+Fortaleza+-+CE&navigate=yes&utm_source=diario_de_estrada',
    );
    expect(launcher.openUrl).toHaveBeenCalledWith({
      url: 'waze://?q=Praia+do+Futuro%2C+Fortaleza+-+CE&navigate=yes&utm_source=diario_de_estrada',
    });
  });

  it('falls back to the universal link when Waze is not installed', async () => {
    const launcher = {
      canOpenUrl: vi.fn().mockResolvedValue({ value: false }),
      openUrl: vi.fn().mockResolvedValue({ completed: true }),
    };
    await openWaze({ label: 'Fortaleza' }, { isNative: true, launcher });
    expect(launcher.openUrl).toHaveBeenCalledWith({
      url: 'https://waze.com/ul?q=Fortaleza&navigate=yes&utm_source=diario_de_estrada',
    });
  });
});
