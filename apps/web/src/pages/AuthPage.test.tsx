import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthPage } from './AuthPage.js';
import { ApiError, type TripApi } from '../infrastructure/api/trip-api-client.js';
import { clearSession, readSession } from '../features/auth/session.js';

const account = {
  userId: '30000000-0000-4000-8000-000000000001',
  email: 'piloto@exemplo.test',
  displayName: 'Mateus',
};

function setup() {
  const register = vi.fn().mockResolvedValue({ token: 'token-novo', account });
  const signIn = vi.fn().mockResolvedValue({ token: 'token-existente', account });
  const api = { register, signIn } as unknown as TripApi;
  const view = render(<AuthPage api={api} />);
  return { ...view, register, signIn };
}

const fill = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe('AuthPage', () => {
  afterEach(() => clearSession());

  it('signs in and stores the session', async () => {
    const { signIn } = setup();

    fill('E-mail', 'piloto@exemplo.test');
    fill('Senha', 'senha-bem-comprida');
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    await waitFor(() =>
      expect(signIn).toHaveBeenCalledWith({
        email: 'piloto@exemplo.test',
        password: 'senha-bem-comprida',
      }),
    );
    expect(readSession()).toEqual({ token: 'token-existente', account });
  });

  it('registers with a display name once the mode is switched', async () => {
    const { register } = setup();

    fireEvent.click(screen.getByRole('button', { name: 'Ainda não tenho conta' }));
    fill('Como quer ser chamado?', 'Mateus');
    fill('E-mail', 'piloto@exemplo.test');
    fill('Senha', 'senha-bem-comprida');
    fireEvent.click(screen.getByRole('button', { name: 'Criar conta' }));

    await waitFor(() =>
      expect(register).toHaveBeenCalledWith({
        displayName: 'Mateus',
        email: 'piloto@exemplo.test',
        password: 'senha-bem-comprida',
      }),
    );
    expect(readSession()?.token).toBe('token-novo');
  });

  it.each([
    ['INVALID_CREDENTIALS', 401, 'E-mail ou senha incorretos.'],
    ['EMAIL_TAKEN', 409, 'Este e-mail já tem uma conta. Entre em vez de criar.'],
    ['RATE_LIMITED', 429, 'Muitas tentativas. Espere um minuto e tente de novo.'],
  ])('explains a %s failure and stores nothing', async (code, status, message) => {
    const signIn = vi.fn().mockRejectedValue(new ApiError(status, code, 'erro'));
    render(<AuthPage api={{ signIn } as unknown as TripApi} />);

    fill('E-mail', 'piloto@exemplo.test');
    fill('Senha', 'senha-bem-comprida');
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(readSession()).toBeNull();
  });

  it('never puts the password into the stored session', async () => {
    setup();

    fill('E-mail', 'piloto@exemplo.test');
    fill('Senha', 'senha-secreta-2026');
    fireEvent.click(screen.getByRole('button', { name: 'Entrar' }));

    await waitFor(() => expect(readSession()).not.toBeNull());
    expect(JSON.stringify(localStorage)).not.toContain('senha-secreta-2026');
  });
});
