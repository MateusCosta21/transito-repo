import { useSyncExternalStore } from 'react';

import { readSession, subscribeToSession, type Session } from './session.js';

let snapshot: Session | null = readSession();
let raw = JSON.stringify(snapshot);

/**
 * `useSyncExternalStore` needs a stable reference between unchanged reads, so the parsed
 * session is cached and only replaced when the stored text actually differs.
 */
function getSnapshot(): Session | null {
  const current = readSession();
  const serialized = JSON.stringify(current);
  if (serialized !== raw) {
    raw = serialized;
    snapshot = current;
  }
  return snapshot;
}

export function useSession(): Session | null {
  return useSyncExternalStore(subscribeToSession, getSnapshot, () => null);
}
