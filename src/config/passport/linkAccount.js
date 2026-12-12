import httpStatus from 'http-status';
import APIError from '../../errors/APIError';
import { errorCodes } from '../../errors/codes';
import Users from '../../models/Users';
import { caseInsensitive } from '../../models/constants';

/**
 * Throws OAUTH_EMAIL_REQUIRED when the provider shared no email. Facebook lets
 * users decline the email permission, and phone-registered Facebook accounts
 * have none.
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

/**
 * Runs before a Google/Facebook sign-in creates a new account, that is, when no
 * account is linked to this provider id yet.
 *
 * Sign-in never attaches to an existing account by email. It used to. Nobody
 * proves they own an email here: not at password signup, and not when changing
 * it through PUT /user/:userId. So an attacker could put a victim's address on
 * an account they control, and the victim's first Google sign-in landed in it.
 * Refusing only password accounts was not enough, because an account created
 * through Facebook can change its email to anything too.
 *
 * Accounts already linked to the provider are found by provider id before this
 * runs, so they are unaffected. A person with an account made another way keeps
 * signing in that way.
 */
export async function assertEmailUnclaimed(email) {
  requireOAuthEmail(email);

  const taken = await Users.exists({ email }).collation(caseInsensitive);

  if (taken) {
    throw new APIError(
      'An account with this email already exists. Sign in the way you did before.',
      httpStatus.CONFLICT,
      true,
      errorCodes.ACCOUNT_EXISTS_FOR_EMAIL
    );
  }
}
