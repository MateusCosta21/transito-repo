import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { App } from './App.js';
import { clearSession, storeSession } from '../features/auth/session.js';

const account = {
  userId: '30000000-0000-4000-8000-000000000001',
  email: 'piloto@exemplo.test',
  displayName: 'Mateus',
};

function renderApp(path: string) {
  const fetcher = vi
    .spyOn(globalThis, 'fetch')
    .mockResolvedValue(new Response(null, { status: 204 }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return fetcher;
}

describe('application routes', () => {
  beforeEach(() => storeSession({ token: 'token-de-teste', account }));
  afterEach(() => clearSession());

  it.each([
    ['/', 'Olá, Mateus.'],
    ['/start', 'Preparar viagem'],
    ['/active', 'Viagem em andamento'],
    ['/trips', 'Minhas viagens'],
    ['/trips/a-trip-id', 'Detalhes da viagem'],
    ['/settings', 'Configurações'],
  ])('renders %s with heading %s', (path, heading) => {
    renderApp(path);
    expect(screen.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  });

  it('exposes accessible skip and primary navigation states', () => {
    renderApp('/trips');
    expect(screen.getByRole('link', { name: 'Ir para o conteúdo' })).toHaveAttribute(
      'href',
      '#main-content',
    );
    expect(screen.getByRole('navigation', { name: 'Navegação principal' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Viagens' })).toHaveAttribute('aria-current', 'page');
  });

  it('shows only the sign-in screen while signed out', () => {
    clearSession();

    renderApp('/trips');

    expect(screen.getByRole('heading', { level: 1, name: 'Entrar' })).toBeVisible();
    expect(screen.queryByRole('navigation', { name: 'Navegação principal' })).toBeNull();
  });

  it('greets the signed-in account by its own name', () => {
    storeSession({ token: 'token-de-teste', account: { ...account, displayName: 'Ana' } });

    renderApp('/');

    expect(screen.getByRole('heading', { level: 1, name: 'Olá, Ana.' })).toBeVisible();
  });
});
