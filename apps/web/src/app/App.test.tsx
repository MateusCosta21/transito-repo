import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';

import { App } from './App.js';

describe('application routes', () => {
  it.each([
    ['/', 'Olá, Mateus.'],
    ['/start', 'Preparar viagem'],
    ['/active', 'Viagem em andamento'],
    ['/trips', 'Minhas viagens'],
    ['/trips/a-trip-id', 'Detalhes da viagem'],
    ['/settings', 'Configurações'],
  ])('renders %s with heading %s', (path, heading) => {
    render(
      <MemoryRouter initialEntries={[path]}>
        <App />
      </MemoryRouter>,
    );
    expect(screen.getByRole('heading', { level: 1, name: heading })).toBeVisible();
  });

  it('exposes accessible skip and primary navigation states', () => {
    render(
      <MemoryRouter initialEntries={['/trips']}>
        <App />
      </MemoryRouter>,
    );
    expect(screen.getByRole('link', { name: 'Ir para o conteúdo' })).toHaveAttribute(
      'href',
      '#main-content',
    );
    expect(screen.getByRole('navigation', { name: 'Navegação principal' })).toBeVisible();
    expect(screen.getByRole('link', { name: 'Viagens' })).toHaveAttribute('aria-current', 'page');
  });
});
