import type { Account, Credentials, Registration } from '@trip/shared';

import { hashPassword, verifyPassword } from '../../domain/accounts/password.js';
import { TripOperationError } from '../trips/start-trip.js';
import { LEGACY_USER_ID, type TripRepository } from '../trips/trip-repository.js';

/** A real hash of an unguessable password, used only to equalise timing on a missing account. */
const DECOY_HASH =
  'scrypt$16384$8$1$3qLBhbLRO0GHNBBTCbEYFA==$' +
  'BqTLcJEr8jWnq0Q0MDU4d1FBSktnZGZzbGtqaGdmZHNhcXdlcnR5dWlvcGFzZGZnaGprbHo=';

export class AuthenticationService {
  constructor(private readonly repository: TripRepository) {}

  async register(input: Registration): Promise<Account> {
    const email = input.email.trim().toLowerCase();
    if (await this.repository.findAccountByEmail(email)) {
      throw new TripOperationError(409, 'EMAIL_TAKEN', 'Este e-mail já tem uma conta.');
    }
    const passwordHash = await hashPassword(input.password);
    const account = { email, displayName: input.displayName, passwordHash };
    // The first account adopts the row the MVP shipped with, so the trips already recorded
    // stay in the history instead of being stranded behind a login nobody can pass.
    return (
      (await this.repository.claimUnclaimedAccount(LEGACY_USER_ID, account)) ??
      (await this.repository.createAccount(account))
    );
  }

  async signIn(input: Credentials): Promise<Account> {
    const stored = await this.repository.findAccountByEmail(input.email.trim().toLowerCase());
    // One message and one shape for both failures: saying which half was wrong tells an
    // attacker which addresses have accounts.
    const invalid = new TripOperationError(
      401,
      'INVALID_CREDENTIALS',
      'E-mail ou senha incorretos.',
    );
    if (!stored) {
      // Spend the work of a verification anyway, so a missing account is not measurably
      // faster to reject than a wrong password.
      await verifyPassword(input.password, DECOY_HASH);
      throw invalid;
    }
    if (!(await verifyPassword(input.password, stored.passwordHash))) throw invalid;
    return { userId: stored.userId, email: stored.email, displayName: stored.displayName };
  }
}
