import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';

import { App } from './App.js';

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
});
