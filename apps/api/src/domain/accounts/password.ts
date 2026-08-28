import { randomBytes, scrypt, timingSafeEqual, type ScryptOptions } from 'node:crypto';

// promisify() drops the options overload, and the cost parameters are the whole point.
const derive = (
  password: string,
  salt: Buffer,
  keyLength: number,
  options: ScryptOptions,
): Promise<Buffer> =>
  new Promise((resolve, reject) => {
    scrypt(password, salt, keyLength, options, (error, key) =>
      error ? reject(error) : resolve(key),
    );
  });

/**
 * scrypt from Node's own crypto, so hashing a password adds no dependency to audit.
 * The cost parameters are stored inside the hash: raising them later must not invalidate
 * passwords already on disk, so verification always reads the parameters it finds.
 */
const COST = 16_384;
const BLOCK_SIZE = 8;
const PARALLELIZATION = 1;
const KEY_LENGTH = 64;
const SALT_LENGTH = 16;

export const MINIMUM_PASSWORD_LENGTH = 10;

export async function hashPassword(password: string): Promise<string> {
  const salt = randomBytes(SALT_LENGTH);
  const key = await derive(password.normalize('NFKC'), salt, KEY_LENGTH, {
    N: COST,
    r: BLOCK_SIZE,
    p: PARALLELIZATION,
  });
  return [
    'scrypt',
    COST,
    BLOCK_SIZE,
    PARALLELIZATION,
    salt.toString('base64'),
    key.toString('base64'),
  ].join('$');
}

export async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, cost, blockSize, parallelization, salt, expected] = parts;
  const expectedKey = Buffer.from(expected ?? '', 'base64');
  if (expectedKey.length === 0) return false;
  let key: Buffer;
  try {
    key = await derive(
      password.normalize('NFKC'),
      Buffer.from(salt ?? '', 'base64'),
      expectedKey.length,
      {
        N: Number(cost),
        r: Number(blockSize),
        p: Number(parallelization),
      },
    );
  } catch {
    return false;
  }
  // Constant-time: a length check that returns early would leak nothing here, but the
  // comparison itself must not leak how many bytes matched.
  return key.length === expectedKey.length && timingSafeEqual(key, expectedKey);
}
