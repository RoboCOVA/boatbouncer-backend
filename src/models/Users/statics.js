import bcrypt from 'bcrypt';
import httpStatus from 'http-status';
import { startSession } from 'mongoose';
import Stripe from 'stripe';
import {
  stripeFailedUrl,
  stripeSecretKey,
  stripeSuccessUrl,
} from '../../config/environments';
import APIError from '../../errors/APIError';
import {
  comparePassword,
  decryptData,
  encryptData,
  generateHashedPassword,
  generateAccessToken,
  generatePasswordResetToken,
  generatePhoneVerificationToken,
  passwordResetTokenMatches,
  verifyPasswordResetToken,
} from '../../utils';
import {
  sendVerificationCode,
  verifyPhoneCode,
} from '../../utils/identityToolkitSms';
import {
  authProviders,
  boatStatus,
  bookingStatus,
} from '../../utils/constants';
import Boats from '../Boats';
import Bookings from '../Bookings';
import { caseInsensitive, modelNames } from '../constants';
import RefreshTokens from '../RefreshTokens';
import { refreshTokenInvalid } from '../RefreshTokens/errors';
import {
  AuthProviderError,
  chargeEnableUpdateFailed,
  deleteFailed,
  doesntMatchError,
  emailAlreadyUsed,
  existingStripCustomerNotFound,
  passwordDontMatch,
  passwordResetSessionExp,
  phoneNumberAlreadyUsed,
  updateFailed,
  userAlreadyVerified,
  userHasPeningBookings,
  userNotFound,
  userNotVerifiedLogin,
} from './errors';

const stripe = new Stripe(stripeSecretKey);

/** @STATIC_FUNCTIONS */

/**
 * It saves a user's session to the database
 * @returns The user object with the session saved.
 * </code>
 */
export async function saveUserSession({
  phoneNumber,
  session,
  isForgetPassword,
}) {
  const user = await this.findOne({ phoneNumber });

  if (!user || user.isDeleted) throw userNotFound;
  if (user?.verified && !isForgetPassword) throw userAlreadyVerified;

  const sessionSaved = await this.findOneAndUpdate(
    { _id: user?._id },
    { session }
  );

  if (!sessionSaved) throw updateFailed;

  // `clean()` returns a scrubbed copy, it does not mutate. Returning the
  // mongoose document instead sent the whole record — password hash included —
  // straight out of /sendSms, which is unauthenticated.
  return sessionSaved.clean();
}

/**
 * Verifies a phone number against the Identity Toolkit session stored when the
 * SMS was sent.
 *
 * `encryption` is an opaque user handle, minted by both /forgetPassword and
 * /auth/update. It only says *which* user is being checked, so it cannot tell
 * the two flows apart — the caller states its intent with `isPasswordReset`.
 *
 * @returns the verified user plus a JWT, or — for a password reset — the
 * encrypted claim that /changePassword consumes.
 */
export async function verifyUser({
  verificationCode,
  phoneNumber,
  encryption,
  isPasswordReset = false,
}) {
  const Otp = this.model(modelNames.OTP);
  const matchQuery = { phoneNumber };
  if (encryption) {
    const decryptedId = decryptData(encryption);
    matchQuery._id = decryptedId;
  }

  const user = await this.findOne(matchQuery);

  if (!user || user.isDeleted) throw userNotFound;
  if (user?.verified && !encryption) throw userAlreadyVerified;
  if (!user?.session)
    throw new APIError('Session not found', httpStatus.BAD_REQUEST);

  // This await is load-bearing. Identity Toolkit signals a wrong, expired or
  // replayed code by rejecting, never by a falsy return, so an unawaited call
  // lets every failed check fall through to `verified: true` and a signed JWT.
  await verifyPhoneCode(
    { code: verificationCode, sessionInfo: user.session },
    { phoneNumber }
  );

  // The session is spent once its code has been accepted; leaving it in place
  // would let the same code be presented again.
  await this.findOneAndUpdate({ _id: user?._id }, { $unset: { session: 1 } });
  await Otp.findOneAndRemove({ phoneNumber });

  // A password reset only proves control of the phone number. It hands back a
  // claim for /changePassword to consume, and must not mark the account
  // verified or mint a session token — otherwise a phone number alone is
  // enough to take over an account. /otpVerify keeps the sign-in behaviour,
  // including the OAuth add-a-phone flow, which also carries `encryption`.
  if (isPasswordReset) return generatePasswordResetToken(user);

  const verifiedUser = await this.findOneAndUpdate(
    { _id: user?._id },
    {
      verified: true,
    },
    { new: true }
  );

  if (!verifiedUser) throw updateFailed;

  const cleanUser = verifiedUser.clean();
  return { ...cleanUser, ...(await this.issueSession(verifiedUser)) };
}

/**
 * It updates a user's details in the database
 * @returns The updated user.
 */
export async function updateUser({ matchQuery, updateObject }) {
  const updateQuery = { ...updateObject };
  const user = await this.findOne(matchQuery);
  if (!user || user.isDeleted) throw userNotFound;

  if (
    updateObject?.phoneNumber &&
    updateObject?.phoneNumber !== user?.phoneNumber
  )
    updateQuery.verified = false;

  /** check if email is already taken */
  if (updateObject?.email) {
    const existingEmail = await this.findOne({
      email: updateQuery?.email,
      _id: { $nin: [matchQuery?._id] },
    }).collation(caseInsensitive);
    if (existingEmail) throw emailAlreadyUsed;
  }

  /** check if phoneNumber is already taken */
  if (updateObject?.phoneNumber) {
    const existingPhoneNum = await this.findOne({
      phoneNumber: updateQuery?.phoneNumber,
      _id: { $nin: [matchQuery?._id] },
    });
    if (existingPhoneNum) throw phoneNumberAlreadyUsed;
  }

  /** if password, check with the perviously stored and hash for update */
  if (updateQuery?.password && updateQuery?.oldPassword) {
    const isMatch = await comparePassword(
      updateQuery?.oldPassword,
      user?.password
    );
    if (!isMatch) throw passwordDontMatch;

    updateQuery.password = await generateHashedPassword(updateQuery?.password);
    updateQuery.$inc = { tokenVersion: 1 };
  }

  const updatedUser = await this.findOneAndUpdate(matchQuery, updateQuery, {
    new: true,
  });

  if (!updatedUser) throw updateFailed;
  // A password change ends every session, this one included; tokenVersion was
  // bumped in the same update above.
  if (updateQuery.$inc?.tokenVersion)
    await RefreshTokens.revokeAllForUser(updatedUser._id, 'password_changed');
  const clean = updatedUser.clean();
  return clean;
}

export async function authenticateUser(email, password) {
  const user = await this.findOne({
    email: { $regex: new RegExp(`^${email}$`, 'i') },
  }).exec();
  if (!user || user.isDeleted) {
    throw doesntMatchError;
  }
  if (!user.authProviders.includes(authProviders.LOCAL)) {
    throw AuthProviderError(user.authProviders);
  }
  const passwordMatch = await bcrypt.compare(password, user.password);
  if (passwordMatch) {
    /**
     * Checked only once the password is known to be correct, so this cannot be
     * used to enumerate which accounts exist but are unverified. Issuing a
     * token here would be a lie: the JWT strategy rejects unverified users on
     * every guarded route, so the client would be told login succeeded and then
     * fail on its next call.
     *
     * The error carries the same short-lived, purpose-scoped token the OAuth
     * handoff mints, so the client can send the user on to /user/verify-account
     * and finish verification. Without it a local account that never completed
     * OTP has no route forward at all — login just fails forever. Minting it
     * only after the password matches keeps it from being a way to fish tokens
     * for arbitrary accounts.
     */
    if (!user.verified) {
      throw userNotVerifiedLogin(generatePhoneVerificationToken(user._id));
    }

    const cleanUser = user.clean();
    return { ...cleanUser, ...(await this.issueSession(user)) };
  }

  // If not match
  throw doesntMatchError;
}

export async function clearTempOAuthId(userId, tempFieldName) {
  await this.findOneAndUpdate(
    { _id: userId },
    { $unset: { [tempFieldName]: 1 } }
  );
}

async function authenticateUserByOAuth(tempFieldName, tempFieldValue) {
  const query = { [tempFieldName]: tempFieldValue };
  const user = await this.findOne(query).exec();

  if (!user || user.isDeleted) {
    throw userNotFound;
  }

  const cleanUser = user.clean();
  clearTempOAuthId.call(this, user._id, tempFieldName);

  // Only a verified account gets a session. An unverified one is sent on to
  // phone verification with the phoneVerificationToken below, and the JWT
  // strategy would refuse a session token for it anyway.
  if (user.verified) Object.assign(cleanUser, await this.issueSession(user));

  // An unverified OAuth user is handed on to /user/verify-account, which has to
  // tell /auth/update which account it is adding a phone number to. That used
  // to be the permanent provider id, re-attached here — but a stable id that
  // leaks is a password, and /auth/update took it as one. Mint a short-lived,
  // purpose-scoped token instead, and only for the account that actually needs
  // it. It is issued only when no session is, and never inside one.
  if (!user.verified) {
    cleanUser.phoneVerificationToken = generatePhoneVerificationToken(user._id);
  }

  return cleanUser;
}

export async function setOAuthId(userId, updateObject) {
  await this.findOneAndUpdate({ _id: userId }, { $set: updateObject });
}

export async function authClearTempOAuthId(userId, tempFieldName) {
  setTimeout(() => {
    clearTempOAuthId.call(this, userId, tempFieldName);
  }, 3 * 60 * 1000);
}
export async function authenticateUserWithGoogle(googleIdTemp) {
  return authenticateUserByOAuth.call(this, 'googleIdTemp', googleIdTemp);
}

export async function authenticateUserWithFacebook(facebookIdTemp) {
  return authenticateUserByOAuth.call(this, 'facebookIdTemp', facebookIdTemp);
}

export async function authenticateUserWithApple(facebookIdTemp) {
  return authenticateUserByOAuth.call(this, 'facebookIdTemp', facebookIdTemp);
}

export async function getUserById({ userId }) {
  const user = await this.findOne({ _id: userId });
  if (!user || user.isDeleted) throw userNotFound;

  const clean = await user.clean();
  return clean;
}
export async function getUserByEmail(email) {
  return this.findOne({ email });
}

export async function getUserByGoogleId(googleId) {
  return this.findOne({ googleId });
}
export async function getUserByAppleId(appleId) {
  return this.findOne({ appleId });
}
export async function getUserByFacebookId(facebookId) {
  return this.findOne({ facebookId });
}

export async function getCurrentUser({ userId }) {
  const user = await this.findOne({ _id: userId });
  if (!user || user.isDeleted) throw userNotFound;

  if (user?.stripeAccountId) {
    const decryptedId = decryptData(user.stripeAccountId);
    const accountId = await stripe.accounts.retrieve(decryptedId);
    user.chargesEnabled = accountId?.charges_enabled || false;
  } else {
    user.chargesEnabled = false;
  }

  const activeListingsCount = await this.model(modelNames.BOATS).countDocuments(
    {
      owner: userId,
      status: 'active',
    }
  );
  user.activeListingsCount = activeListingsCount;

  const clean = await user.clean();
  return { ...clean, activeListingsCount };
}

export async function createStripeAccount({ userId, country = 'US' }) {
  const session = await startSession();

  return new Promise(async (resolve, reject) => {
    try {
      await session.withTransaction(async () => {
        const user = await this.findOne({ _id: userId });
        if (!user?.email) throw userNotFound;
        const { email } = user;
        if (user?.stripeAccountId) {
          const decryptedId = decryptData(user?.stripeAccountId);

          const savedAccount = await stripe.accounts.retrieve(decryptedId);

          if (savedAccount) {
            const allowRecivePayment = await this.findOneAndUpdate(
              { _id: userId },
              { chargesEnabled: savedAccount?.charges_enabled }
            );

            if (!allowRecivePayment) throw chargeEnableUpdateFailed;

            if (savedAccount?.charges_enabled)
              resolve('User already have account registered');
          }
        }

        const account = await stripe.accounts.create({
          type: 'express',
          country,
          email,
          capabilities: {
            card_payments: { requested: true },
            transfers: { requested: true },
            tax_reporting_us_1099_k: { requested: true },
          },
          business_type: 'individual',
          individual: {
            email,
          },
        });

        const encryptedId = encryptData(account.id);
        const updatedUser = await this.findOneAndUpdate(
          { _id: userId },
          { stripeAccountId: encryptedId },
          { new: true }
        ).session(session);

        if (!updatedUser) throw updateFailed;

        const onboarding = await stripe.accountLinks.create({
          account: account.id,
          refresh_url: stripeFailedUrl,
          return_url: stripeSuccessUrl,
          type: 'account_onboarding',
        });

        await session.commitTransaction();
        resolve(onboarding);
      });
    } catch (error) {
      reject(error);
    } finally {
      await session.endSession();
    }
  });
}

export async function attachPaymentMethod({ userId, methodId }) {
  const user = await this.findOne({ _id: userId });
  if (!user || user.isDeleted) throw userNotFound;
  if (!user?.stripeCustomerId) throw existingStripCustomerNotFound;

  const attachedMethod = await stripe.paymentMethods.attach(methodId, {
    customer: user?.stripeCustomerId,
  });

  return attachedMethod;
}

export async function getPaymentMethod({ userId }) {
  const user = await this.findOne({ _id: userId });
  if (!user || user.isDeleted) throw userNotFound;
  if (!user?.stripeCustomerId) throw existingStripCustomerNotFound;

  const customerPaymentMethods = await stripe.customers.listPaymentMethods(
    user?.stripeCustomerId,
    {
      type: 'card',
    }
  );

  return customerPaymentMethods;
}

export async function hasPaymentMethod({ userId }) {
  return true;
  // const user = await this.findOne({ _id: userId });
  // if (!user||user.isDeleted) throw userNotFound;
  // if (!user?.stripeCustomerId) throw existingStripCustomerNotFound;

  // const customerPaymentMethods = await stripe.customers.listPaymentMethods(
  //   user?.stripeCustomerId,
  //   {
  //     type: 'card',
  //   }
  // );

  // return customerPaymentMethods?.data?.length > 0;
}

export async function detachPaymentMethod({ userId, methodId }) {
  const user = await this.findOne({ _id: userId });
  if (!user || user.isDeleted) throw userNotFound;
  if (!user?.stripeCustomerId) throw existingStripCustomerNotFound;

  const detached = await stripe.paymentMethods.detach(methodId);
  return detached;
}

export async function updatePaymentMethod({ userId, methodId, updateObject }) {
  const user = await this.findOne({ _id: userId });
  if (!user || user.isDeleted) throw userNotFound;
  if (!user?.stripeCustomerId) throw existingStripCustomerNotFound;

  const data = {};

  if (updateObject?.metadata) data.metadata = updateObject?.metadata;
  if (updateObject?.billing_details)
    data.billing_details = updateObject?.billing_details;
  if (updateObject?.card) data.card = updateObject?.card;

  const updatedMethod = await stripe.paymentMethods.update(methodId, data);
  return updatedMethod;
}

export async function forgetPassword({ phoneNumber, recaptchaToken }) {
  const user = await this.findOne({ phoneNumber });

  if (!user || user.isDeleted) throw userNotFound;

  if (!user.authProviders.includes(authProviders.LOCAL)) {
    throw new APIError(
      `You signed up using ${user.authProviders.join(
        ','
      )}. Please set up a local password before trying to reset it.`,
      httpStatus.BAD_REQUEST,
      true
    );
  }
  if (!user || user.isDeleted) throw userNotFound;
  // Unverified accounts may reset too. A signup that stalled before phone
  // verification can no longer be replaced by signing up again, so this is
  // how its owner gets back in when the password is forgotten. The reset only
  // proves control of the phone number: it changes the password and does not
  // mark the account verified (see verifyUser), so the owner still verifies
  // on their next login.

  const encryption = encryptData(user?._id?.toString());

  const response = await sendVerificationCode({ phoneNumber, recaptchaToken });

  await this.model(modelNames.USERS).saveUserSession({
    phoneNumber,
    session: response.data.sessionInfo,
    isForgetPassword: true,
  });

  return encryption;
}

export async function changeForgottenPassword({ newPassword, encryption }) {
  // `encryption` is the reset token from /validateResetOTP. The field keeps its
  // old name so the frontend, which treats it as opaque, needs no change.
  let claim;
  try {
    claim = verifyPasswordResetToken(encryption);
  } catch (error) {
    throw passwordResetSessionExp;
  }

  const { _id, phoneNumber } = claim;

  const user = await this.findOne({ _id, phoneNumber });
  if (!user || user.isDeleted) throw userNotFound;

  // Single use: the token is bound to the password it was issued against.
  if (!passwordResetTokenMatches(claim, user.password))
    throw passwordResetSessionExp;

  const hashedPassword = await generateHashedPassword(newPassword);

  // Matching on the old hash as well keeps two concurrent uses of one token
  // from both succeeding.
  const updatePassword = await this.findOneAndUpdate(
    { _id, phoneNumber, password: user.password },
    { password: hashedPassword }
  );

  if (!updatePassword) throw passwordResetSessionExp;

  // A reset is the "someone else may be in my account" path: end every session.
  await this.revokeAllSessions(user._id, 'password_reset');

  // `clean()` returns a scrubbed copy rather than mutating, so discarding it
  // sent the raw document — password hash included — out of /changePassword,
  // which is unauthenticated.
  return updatePassword.clean();
}

export async function setLocalPassword({ password, userId }) {
  const user = await this.findOne({ _id: userId });
  if (!user || user.isDeleted) throw userNotFound;
  const hashedPassword = await generateHashedPassword(password);
  const updatePassword = await this.findOneAndUpdate(
    { _id: userId },
    {
      password: hashedPassword,
      authProviders: [...user.authProviders, authProviders.LOCAL],
    }
  );

  if (!updatePassword) throw updateFailed;
  return updatePassword.clean();
}

export async function addPhoneNumber({ phoneNumber, userId }) {
  // Check if the phone number is already taken by another user
  const existingUser = await this.findOne({ phoneNumber });
  if (existingUser && existingUser._id.toString() !== userId.toString()) {
    throw phoneNumberAlreadyUsed;
  }

  const user = await this.findOne({ _id: userId });
  if (!user || user.isDeleted) throw userNotFound;

  const userUpdated = await this.findOneAndUpdate(
    { _id: userId },
    { phoneNumber },
    { new: true }
  );

  if (!userUpdated) throw updateFailed;
  return userUpdated.clean();
}

export async function deleteUserAccount({ userId }) {
  const existingUser = await this.findOne({ _id: userId });
  if (!existingUser) {
    throw userNotFound;
  }

  // Pending on either side blocks deletion. Only the renter side used to be
  // checked, so an owner could delete their account (and with it their
  // boats) while renters were still waiting on their bookings.
  const activeBookings = await Bookings.find({
    status: bookingStatus.PENDING,
    $or: [{ renter: userId }, { owner: userId }],
  });
  if (activeBookings && activeBookings.length > 0) throw userHasPeningBookings;

  await Boats.updateMany({ owner: userId }, { status: boatStatus.DELETED });

  const deletionSuffix = `_deleted_${Date.now()}_${Math.random()
    .toString(36)
    .substring(2, 8)}`;

  const updateFields = {
    $unset: {
      session: 1,
      stripeCustomerId: 1,
      stripeAccountId: 1,
    },
    $set: {
      verified: false,
      chargesEnabled: false,
      isDeleted: true,
    },
    $inc: { tokenVersion: 1 },
  };

  if (existingUser.email) {
    updateFields.$set.email = `${existingUser.email}_${deletionSuffix}`;
  }
  if (existingUser.phoneNumber) {
    updateFields.$set.phoneNumber = `${existingUser.phoneNumber}_${deletionSuffix}`;
  }
  if (existingUser.userName) {
    updateFields.$set.userName = `${existingUser.userName}_${deletionSuffix}`;
  }
  if (existingUser.googleId) {
    updateFields.$set.googleId = `${existingUser.googleId}_${deletionSuffix}`;
  }
  if (existingUser.facebookId) {
    updateFields.$set.facebookId = `${existingUser.facebookId}_${deletionSuffix}`;
  }
  if (existingUser.appleId) {
    updateFields.$set.appleId = `${existingUser.appleId}_${deletionSuffix}`;
  }

  const userUpdated = await this.findOneAndUpdate(
    { _id: userId },
    updateFields,
    { new: true }
  );

  if (!userUpdated) throw deleteFailed;
  await RefreshTokens.revokeAllForUser(userId, 'account_deleted');
  return userId;
}

/**
 * Push registration. The client hands us the same token on every page load, and
 * FCM hands the same token to more than one account when a browser is shared,
 * so the token is pulled off every other user before being attached here. That
 * keeps a stale registration from delivering one user's notifications to
 * whoever logged in after them.
 */
export async function registerDeviceToken({ userId, token, platform }) {
  const user = await this.findOne({ _id: userId });
  if (!user || user.isDeleted) throw userNotFound;

  await this.updateMany(
    { _id: { $ne: userId }, 'deviceTokens.token': token },
    { $pull: { deviceTokens: { token } } }
  );

  const existing = user.deviceTokens?.find((device) => device.token === token);

  if (existing) {
    await this.updateOne(
      { _id: userId, 'deviceTokens.token': token },
      {
        $set: {
          'deviceTokens.$.lastSeenAt': new Date(),
          ...(platform ? { 'deviceTokens.$.platform': platform } : {}),
        },
      }
    );
    return { registered: true };
  }

  await this.updateOne(
    { _id: userId },
    {
      $push: {
        deviceTokens: {
          token,
          ...(platform ? { platform } : {}),
          lastSeenAt: new Date(),
        },
      },
    }
  );

  return { registered: true };
}

export async function removeDeviceToken({ userId, token }) {
  await this.updateOne({ _id: userId }, { $pull: { deviceTokens: { token } } });
  return { removed: true };
}

/**
 * Called with whatever FCM reported as unregistered after a send, so revoked
 * permissions and reinstalled browsers do not accumulate.
 */
export async function pruneDeviceTokens({ tokens }) {
  if (!tokens || tokens.length === 0) return { pruned: 0 };

  await this.updateMany(
    { 'deviceTokens.token': { $in: tokens } },
    { $pull: { deviceTokens: { token: { $in: tokens } } } }
  );

  return { pruned: tokens.length };
}

/**
 * Issues a fresh session: a short-lived access token plus a refresh token
 * starting a new family. Only called for verified users.
 */
export async function issueSession(user) {
  const { token, accessTokenExpiresAt } = generateAccessToken(user);
  const { refreshToken, refreshTokenExpiresAt } = await RefreshTokens.issue({
    userId: user._id,
  });
  return { token, accessTokenExpiresAt, refreshToken, refreshTokenExpiresAt };
}

/**
 * POST /auth/refresh. Rotates the refresh token and issues a new access token.
 * A user who no longer qualifies for a session (deleted or unverified) loses
 * the whole login.
 */
export async function refreshSession({ refreshToken }) {
  const rotated = await RefreshTokens.rotate(refreshToken);
  const user = await this.findById(rotated.userId);
  if (!user || user.isDeleted || !user.verified) {
    await RefreshTokens.revokeFamily(rotated.family, 'user_inactive');
    throw refreshTokenInvalid;
  }
  const { token, accessTokenExpiresAt } = generateAccessToken(user);
  return {
    token,
    accessTokenExpiresAt,
    refreshToken: rotated.refreshToken,
    refreshTokenExpiresAt: rotated.refreshTokenExpiresAt,
  };
}

/** POST /auth/logout. Ends the login the refresh token belongs to. */
export async function logoutSession({ refreshToken }) {
  await RefreshTokens.revokeByToken(refreshToken, 'logout');
}

/**
 * Ends every session for a user: bumps tokenVersion so outstanding access
 * tokens stop working at once, and revokes all refresh tokens.
 */
export async function revokeAllSessions(userId, reason) {
  await this.updateOne({ _id: userId }, { $inc: { tokenVersion: 1 } });
  await RefreshTokens.revokeAllForUser(userId, reason);
}
