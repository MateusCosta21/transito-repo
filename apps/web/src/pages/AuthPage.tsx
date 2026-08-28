import type { FormEvent } from 'react';
import { useState } from 'react';
import { MINIMUM_PASSWORD_LENGTH } from '@trip/shared';

import { ApiError, tripApi, type TripApi } from '../infrastructure/api/trip-api-client.js';
import { storeSession } from '../features/auth/session.js';

type Mode = 'signIn' | 'register';

const copy: Record<Mode, { title: string; lead: string; action: string; alternative: string }> = {
  signIn: {
    title: 'Entrar',
    lead: 'Seu caderno de bordo continua exatamente onde você parou.',
    action: 'Entrar',
    alternative: 'Ainda não tenho conta',
  },
  register: {
    title: 'Criar conta',
    lead: 'Cada viagem fica na sua conta, separada de qualquer outra.',
    action: 'Criar conta',
    alternative: 'Já tenho conta',
  },
};

/** FormData yields string | File; only a text field can reach these inputs. */
const text = (data: FormData, name: string): string => {
  const value = data.get(name);
  return typeof value === 'string' ? value.trim() : '';
};

export function AuthPage({ api = tripApi }: { api?: TripApi } = {}) {
  const [mode, setMode] = useState<Mode>('signIn');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const labels = copy[mode];

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    const data = new FormData(event.currentTarget);
    const email = text(data, 'email');
    const password = text(data, 'password');
    const displayName = text(data, 'displayName');
    setBusy(true);
    try {
      storeSession(
        mode === 'register'
          ? await api.register({ email, password, displayName })
          : await api.signIn({ email, password }),
      );
    } catch (caught) {
      setError(
        caught instanceof ApiError && caught.code === 'EMAIL_TAKEN'
          ? 'Este e-mail já tem uma conta. Entre em vez de criar.'
          : caught instanceof ApiError && caught.code === 'INVALID_CREDENTIALS'
            ? 'E-mail ou senha incorretos.'
            : caught instanceof ApiError && caught.code === 'RATE_LIMITED'
              ? 'Muitas tentativas. Espere um minuto e tente de novo.'
              : caught instanceof ApiError && caught.status === 400
                ? `Confira os dados: a senha precisa de ao menos ${MINIMUM_PASSWORD_LENGTH} caracteres.`
                : 'Não conseguimos concluir. Confira sua conexão e tente novamente.',
      );
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="auth-page">
      <p className="auth-wordmark">
        <span aria-hidden="true" className="wordmark-mark">
          DE
        </span>
        Diário de Estrada
      </p>
      <div className="auth-panel">
        <header className="auth-heading">
          <h1>{labels.title}</h1>
          <p>{labels.lead}</p>
        </header>

        {/* The same dashed run between two markers the app uses for a route, so the door
            into the product carries the product's own sign. */}
        <div aria-hidden="true" className="auth-route">
          <span />
          <span />
        </div>

        <form className="auth-form" onSubmit={(event) => void submit(event)}>
          {mode === 'register' ? (
            <label>
              Como quer ser chamado?
              <input autoComplete="name" maxLength={100} name="displayName" required type="text" />
            </label>
          ) : null}
          <label>
            E-mail
            <input
              autoComplete="email"
              inputMode="email"
              name="email"
              placeholder="voce@exemplo.com"
              required
              type="email"
            />
          </label>
          <label>
            Senha
            <input
              // The hint is a description, not part of the name: inside the label a screen
              // reader would read the whole sentence back as the field's title.
              {...(mode === 'register' ? { 'aria-describedby': 'password-hint' } : {})}
              autoComplete={mode === 'register' ? 'new-password' : 'current-password'}
              minLength={MINIMUM_PASSWORD_LENGTH}
              name="password"
              required
              type="password"
            />
          </label>
          {mode === 'register' ? (
            <small className="auth-hint" id="password-hint">
              Ao menos {MINIMUM_PASSWORD_LENGTH} caracteres. Não há recuperação por e-mail ainda —
              guarde a sua.
            </small>
          ) : null}

          {error ? (
            <p role="alert" className="auth-error">
              {error}
            </p>
          ) : null}

          <button className="auth-submit" disabled={busy} type="submit">
            {busy ? 'Aguarde…' : labels.action}
          </button>
        </form>

        <button
          className="auth-switch"
          onClick={() => {
            setError('');
            setMode(mode === 'signIn' ? 'register' : 'signIn');
          }}
          type="button"
        >
          {labels.alternative}
        </button>
      </div>
    </div>
  );
}
