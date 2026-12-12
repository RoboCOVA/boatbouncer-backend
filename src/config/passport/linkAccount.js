import httpStatus from 'http-status';
import APIError from '../../errors/APIError';
import { errorCodes } from '../../errors/codes';
import Users from '../../models/Users';
import { authProviders } from '../../utils/constants';

/**
 * Finds the existing account a Google/Facebook sign-in may attach to by email,
 * for a provider id we have not seen before.
 *
 * Two rules, each closing an account takeover:
 *
 * - **No email, no lookup.** Facebook lets users decline the email permission,
 *   and phone-registered Facebook accounts have none. `findOne({ email:
 *   undefined })` reaches Mongo as `findOne({})`, so a sign-in without an email
 *   used to attach to — and log in as — the first account in the collection.
 *
 * - **Never attach to a password account.** Nobody proves they own an email
 *   when signing up with a password. Someone could register a victim's address
 *   first, and the victim's later Google sign-in silently logged them into the
 *   attacker's account. A password account can only be entered with its
 *   password. Accounts already linked to the provider are found by provider id
 *   before this runs, so they are unaffected.
 */
/**
 * Throws the OAUTH_EMAIL_REQUIRED error when the provider shared no email.
 * Strategies call it before building anything from the email, so the user
 * sees "share your email" rather than a crash deeper in.
 */
export function requireOAuthEmail(email) {
  if (!email) {
    throw new APIError(
      'Your provider did not share an email address',
      httpStatus.BAD_REQUEST,
      true,
      errorCodes.OAUTH_EMAIL_REQUIRED
    );
  }
}

export default async function findAccountToLinkByEmail(email) {
  requireOAuthEmail(email);

  const existing = await Users.getUserByEmail(email);
  if (!existing) return null;

  if (existing.authProviders?.includes(authProviders.LOCAL)) {
    throw new APIError(
      'An account with this email already exists. Log in with your email and password.',
      httpStatus.CONFLICT,
      true,
      errorCodes.ACCOUNT_EXISTS_WITH_PASSWORD
    );
  }

  return existing;
}
