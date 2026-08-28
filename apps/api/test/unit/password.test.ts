import { describe, expect, it } from 'vitest';

import { hashPassword, verifyPassword } from '../../src/domain/accounts/password.js';

describe('password hashing', () => {
  it('accepts the password it hashed', async () => {
    const stored = await hashPassword('estrada-longa-2026');

    await expect(verifyPassword('estrada-longa-2026', stored)).resolves.toBe(true);
  });

  it('rejects a wrong password', async () => {
    const stored = await hashPassword('estrada-longa-2026');

    await expect(verifyPassword('estrada-longa-2025', stored)).resolves.toBe(false);
    await expect(verifyPassword('', stored)).resolves.toBe(false);
  });

  it('never produces the same hash twice for the same password', async () => {
    const [first, second] = await Promise.all([
      hashPassword('mesma-senha'),
      hashPassword('mesma-senha'),
    ]);

    expect(first).not.toBe(second);
    await expect(verifyPassword('mesma-senha', first)).resolves.toBe(true);
    await expect(verifyPassword('mesma-senha', second)).resolves.toBe(true);
  });

  it('records the cost parameters so they can be raised later', async () => {
    const stored = await hashPassword('qualquer-senha');

    expect(stored.split('$').slice(0, 4)).toEqual(['scrypt', '16384', '8', '1']);
  });

  it('treats a malformed or foreign hash as a failed attempt, never a crash', async () => {
    for (const stored of [
      '',
      'not-a-hash',
      'scrypt$1$2$3',
      '$2b$10$abcdefghijklmnop',
      'scrypt$a$b$c$d$e',
    ]) {
      await expect(verifyPassword('qualquer', stored)).resolves.toBe(false);
    }
  });

  it('compares unicode passwords by their normalised form', async () => {
    const composed = 'senhão-forte-1';
    const decomposed = 'senhão-forte-1'.normalize('NFD');
    const stored = await hashPassword(composed);

    await expect(verifyPassword(decomposed, stored)).resolves.toBe(true);
  });
});
