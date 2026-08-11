import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { ThemeProvider } from '../app/ThemeProvider.js';
import { SettingsPage } from './SettingsPage.js';

describe('SettingsPage', () => {
  it('shows tracking, privacy and foreground limitations without secrets', () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn().mockReturnValue({
        matches: false,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
      }),
    );
    render(
      <ThemeProvider>
        <SettingsPage />
      </ThemeProvider>,
    );
    expect(screen.getByText('10 segundos')).toBeVisible();
    expect(screen.getByText('10 metros')).toBeVisible();
    expect(screen.getByText('50 metros')).toBeVisible();
    expect(screen.getByText(/fica neste dispositivo até ser sincronizado/)).toBeVisible();
    expect(
      screen.getByText(/navegador registra somente com a página em primeiro plano/),
    ).toBeVisible();
    fireEvent.click(screen.getByRole('radio', { name: /Tema escuro/ }));
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(document.body).not.toHaveTextContent(/password|token|database_url/i);
  });
});
