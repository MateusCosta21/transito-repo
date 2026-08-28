import { accountSchema, type Account } from '@trip/shared';

const KEY = 'trip-session';

export interface Session {
  token: string;
  account: Account;
}

const sessionSchema = accountSchema;

/**
 * The session lives in localStorage rather than a cookie: on Android every request goes
 * through CapacitorHttp, which does not carry the WebView's cookie jar, and the native
 * upload plugin makes its own calls outside the WebView entirely.
 */
export function readSession(): Session | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { token?: unknown; account?: unknown };
    if (typeof parsed.token !== 'string' || parsed.token.length === 0) return null;
    const account = sessionSchema.safeParse(parsed.account);
    return account.success ? { token: parsed.token, account: account.data } : null;
  } catch {
    return null;
  }
}

export function storeSession(session: Session): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(session));
  } catch {
    // A device that refuses storage still works for this session; it just signs out on reload.
  }
  notify();
}

export function clearSession(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Nothing to clean up if storage is unavailable.
  }
  notify();
}

const listeners = new Set<() => void>();

function notify(): void {
  for (const listener of listeners) listener();
}

/** Subscribes to sign-in and sign-out, including a sign-out forced by a rejected token. */
export function subscribeToSession(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
