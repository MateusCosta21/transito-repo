import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { ThemeProvider, useTheme } from './ThemeProvider.js';

function Controls() {
  const { preference, resolved, setPreference } = useTheme();
  return (
    <>
      <span>
        {preference}:{resolved}
      </span>
      <button onClick={() => setPreference('light')}>Claro</button>
      <button onClick={() => setPreference('dark')}>Escuro</button>
      <button onClick={() => setPreference('system')}>Sistema</button>
    </>
  );
}
function media(dark: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi
      .fn()
      .mockReturnValue({ matches: dark, addEventListener: vi.fn(), removeEventListener: vi.fn() }),
  );
}
afterEach(() => {
  localStorage.clear();
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute('data-theme');
});

describe('ThemeProvider', () => {
  it('persists explicit light and dark preferences and applies resolved theme', () => {
    media(false);
    render(
      <ThemeProvider>
        <Controls />
      </ThemeProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Escuro' }));
    expect(screen.getByText('dark:dark')).toBeVisible();
    expect(localStorage.getItem('trip-theme')).toBe('dark');
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    fireEvent.click(screen.getByRole('button', { name: 'Claro' }));
    expect(screen.getByText('light:light')).toBeVisible();
    expect(localStorage.getItem('trip-theme')).toBe('light');
  });

  it('restores persistence and resolves system dark mode', () => {
    localStorage.setItem('trip-theme', 'system');
    media(true);
    render(
      <ThemeProvider>
        <Controls />
      </ThemeProvider>,
    );
    expect(screen.getByText('system:dark')).toBeVisible();
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
  });
});
