import httpStatus from 'http-status';
import passport from 'passport';
import * as environments from '../config/environments';
import APIError from '../errors/APIError';
import Boats from '../models/Boats';
import Otp from '../models/Otp';
import Users from '../models/Users';
import {
  emailToUsername,
  encryptData,
  verifyPhoneVerificationToken,
} from '../utils';
import { sendVerificationCode } from '../utils/identityToolkitSms';
import { authProviders } from '../utils/constants';

export const createUserController = async (req, res, next) => {
  try {
    const {
      email,
      password,
      firstName,
      lastName,
      phoneNumber,
      address,
      city,
      state,
      zipCode,
    } = req.body;

    const newUser = new Users({
      userName: emailToUsername(email),
      email: email.toLowerCase(),
      password,
      firstName,
      lastName,
      phoneNumber,
      address,
      city,
      state,
      zipCode,
      verified: false,
    });

    const savedNewUser = await newUser.createNewUser();
    res.send(savedNewUser);
  } catch (error) {
    next(error);
  }
};

export const formValidatedController = async (req, res, next) => {
  try {
    res.send('ok');
  } catch (error) {
    next(error);
  }
};

export const sendSmsController = async (req, res, next) => {
  const { phoneNumber, recaptchaToken } = req.body;
  try {
    const response = await sendVerificationCode(
      { phoneNumber, recaptchaToken },
      { reqIp: req.ip }
    );

    const user = await Users.saveUserSession({
      phoneNumber,
      session: response.data.sessionInfo,
    });

    // This endpoint is unauthenticated, and anyone can name any phone number.
    // It used to return the whole profile of the unverified account behind it:
    // email, name, address. The signup page only checks these two fields.
    res.send({ _id: user._id, phoneNumber: user.phoneNumber });
  } catch (error) {
    next(error);
  }
};

export const resendSmsController = async (req, res, next) => {
  try {
    const { phoneNumber, recaptchaToken } = req.body;

    const resendOTP = await Otp.handleResendSMSCode({
      phoneNumber,
      recaptchaToken,
    });

    res.send(resendOTP);
  } catch (error) {
    next(error);
  }
};

export const forgetPasswordController = async (req, res, next) => {
  try {
    const { phoneNumber, recaptchaToken } = req.body;

    const encryption = await Users.forgetPassword({
      phoneNumber,
      recaptchaToken,
    });

    res.send(encryption);
  } catch (error) {
    next(error);
  }
};

export const changeForgottenPasswordController = async (req, res, next) => {
  try {
    const { newPassword, encryption } = req.body;

    const user = await Users.changeForgottenPassword({
      newPassword,
      encryption,
    });

    res.send(user);
  } catch (error) {
    next(error);
  }
};

export const verifyUserController = async (req, res, next) => {
  try {
    const { verificationCode, phoneNumber, encryption } = req.body;
    const user = await Users.verifyUser({
      verificationCode,
      phoneNumber,
      encryption,
    });
    res.send(user);
  } catch (error) {
    next(error);
  }
};

/**
 * Shares `verifyUser` with /otpVerify but not its outcome: proving control of
 * the phone during a reset must not verify the account or issue a token. It
 * returns the claim `/changePassword` consumes.
 */
export const validateResetOTPController = async (req, res, next) => {
  try {
    const { verificationCode, phoneNumber, encryption } = req.body;
    const resetClaim = await Users.verifyUser({
      verificationCode,
      phoneNumber,
      encryption,
      isPasswordReset: true,
    });
    res.send(resetClaim);
  } catch (error) {
    next(error);
  }
};

export const updateUserController = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const {
      email,
      password,
      oldPassword,
      firstName,
      lastName,
      phoneNumber,
      address,
      city,
      state,
      zipCode,
    } = req.body;

    const updateObject = {};
    const matchQuery = { _id: userId };

    if (email) {
      updateObject.email = email.toLowerCase();
      updateObject.userName = emailToUsername(email);
    }
    if (password) updateObject.password = password;
    if (firstName) updateObject.firstName = firstName;
    if (lastName) updateObject.lastName = lastName;
    if (phoneNumber) updateObject.phoneNumber = phoneNumber;
    if (address) updateObject.address = address;
    if (city) updateObject.city = city;
    if (state) updateObject.state = state;
    if (zipCode) updateObject.zipCode = zipCode;
    if (oldPassword) updateObject.oldPassword = oldPassword;

    const user = await Users.updateUser({ matchQuery, updateObject });
    res.send(user);
  } catch (error) {
    next(error);
  }
};

export const updateUserProfilePictureController = async (req, res, next) => {
  try {
    const { userId } = req.params;
    const { profilePicture } = req.body;

    const updateObject = {};
    const matchQuery = { _id: userId };

    if (profilePicture) updateObject.profilePicture = profilePicture;

    const user = await Users.updateUser({ matchQuery, updateObject });
    res.send(user);
  } catch (error) {
    next(error);
  }
};

export const loginController = (req, res, next) => {
  passport.authenticate('local', (error, user, message) => {
    if (error || !user) {
      return next(error || message);
    }

    return res.json(user);
  })(req, res, next);
};

export const createStripeAccountController = async (req, res, next) => {
  try {
    const userId = req?.user?._id;
    const createAccount = await Users.createStripeAccount({ userId });
    res.send(createAccount);
  } catch (error) {
    next(error);
  }
};

export const attachPaymentMethodController = async (req, res, next) => {
  try {
    const userId = req?.user?._id;
    const { methodId } = req.params;
    const createAccount = await Users.attachPaymentMethod({ userId, methodId });
    Boats.updateBoat({ owner: userId }, { searchable: true });
    res.send(createAccount);
  } catch (error) {
    next(error);
  }
};

export const getPaymentMethodController = async (req, res, next) => {
  try {
    const userId = req?.user?._id;
    const createAccount = await Users.getPaymentMethod({ userId });
    res.send(createAccount);
  } catch (error) {
    next(error);
  }
};

export const detachMethodController = async (req, res, next) => {
  try {
    const userId = req?.user?._id;
    const { methodId } = req.params;
    const detached = await Users.detachPaymentMethod({ userId, methodId });
    res.send(detached);
  } catch (error) {
    next(error);
  }
};

export const updateMethodController = async (req, res, next) => {
  try {
    const userId = req?.user?._id;
    const { methodId } = req.params;
    const { metadata, billingDetails, card } = req.body;

    const updateObject = {};
    if (metadata) updateObject.metadata = metadata;
    if (billingDetails) updateObject.billingDetails = billingDetails;
    if (card) updateObject.card = card;

    const updatedMethod = await Users.updatePaymentMethod({
      userId,
      methodId,
      updateObject,
    });

    res.send(updatedMethod);
  } catch (error) {
    next(error);
  }
};

export const getCurrentUserController = async (req, res, next) => {
  try {
    const userId = req?.user?._id;
    const createAccount = await Users.getCurrentUser({ userId });
    res.send(createAccount);
  } catch (error) {
    next(error);
  }
};

/** ========== Auth Related============   */

export const updtePhoneNumber = (req, res, next) => {};
export const googleLoginController = (req, res, next) => {
  passport.authenticate('google', {
    scope: ['profile', 'email', 'phone'],
    accessType: 'offline',
    prompt: 'consent',
  })(req, res, next);
};

export const googleLoginCallbackController = (req, res, next) => {
  passport.authenticate(
    'google',
    {
      failureRedirect: environments.oAuthSuccessRedict,
    },
    (err, user, info) => {
      if (err) {
        // A stable code, never the raw message: the frontend maps known codes
        // to its own wording, and internal error text stays out of the URL.
        return res.redirect(
          `${environments.oAuthfailureRedict}?error=${encodeURIComponent(
            (err instanceof APIError && err.code) || 'authentication_failed'
          )}`
        );
      }
      if (!user || user.isDeleted) {
        return res.redirect(
          `${environments.oAuthfailureRedict}?error=authentication_failed`
        );
      }

      return req.logIn(user, (loginErr) => {
        if (!user || user.isDeleted) {
          return res.redirect(
            `${environments.oAuthfailureRedict}?error=${encodeURIComponent(
              'user not found'
            )}`
          );
        }

        const { googleId } = user;
        const redirectUrl = new URL(environments.oAuthSuccessRedict);
        redirectUrl.searchParams.append('id', googleId);
        redirectUrl.searchParams.append('provider', authProviders.GOOGLE);

        return res.redirect(redirectUrl.toString());
      });
    }
  )(req, res, next);
};

export const googleLoginGetAccountController = async (req, res, next) => {
  try {
    const { googleId } = req.params;
    const authUser = await Users.authenticateUserWithGoogle(googleId);
    return res.json(authUser);
  } catch (error) {
    return next(error);
  }
};

export const facebookLoginController = (req, res, next) => {
  passport.authenticate('facebook', {
    scope: ['public_profile', 'email'],
    accessType: 'offline',
    prompt: 'consent',
  })(req, res, next);
};

export const facebookLoginCallbackController = (req, res, next) => {
  passport.authenticate(
    'facebook',
    {
      failureRedirect: environments.oAuthSuccessRedict,
    },
    (err, user, info) => {
      if (err) {
        // A stable code, never the raw message: the frontend maps known codes
        // to its own wording, and internal error text stays out of the URL.
        return res.redirect(
          `${environments.oAuthfailureRedict}?error=${encodeURIComponent(
            (err instanceof APIError && err.code) || 'authentication_failed'
          )}`
        );
      }
      if (!user || user.isDeleted) {
        return res.redirect(
          `${environments.oAuthfailureRedict}?error=authentication_failed`
        );
      }

      return req.logIn(user, (loginErr) => {
        if (!user || user.isDeleted) {
          return res.redirect(
            `${environments.oAuthfailureRedict}?error=${encodeURIComponent(
              'user not found'
            )}`
          );
        }
        const { facebookId } = user;
        const redirectUrl = new URL(environments.oAuthSuccessRedict);
        redirectUrl.searchParams.append('id', facebookId);
        redirectUrl.searchParams.append('provider', authProviders.FACEBOOK);

        return res.redirect(redirectUrl.toString());
      });
    }
  )(req, res, next);
};

export const facebookLoginGetAccountController = async (req, res, next) => {
  try {
    const { facebookId } = req.params;
    const authUser = await Users.authenticateUserWithFacebook(facebookId);
    return res.json(authUser);
  } catch (error) {
    return next(error);
  }
};

export const setLocalPasswordController = async (req, res, next) => {
  try {
    const { password } = req.body;
    const userId = req?.user?._id || '';

    const user = await Users.setLocalPassword({
      password,
      userId,
    });

    res.send(user);
  } catch (error) {
    next(error);
  }
};

/**
 * Adds a phone number to an OAuth account that signed up without one, and sends
 * the OTP that will verify it.
 *
 * Reachable without a session by necessity — the account is unverified, so
 * `authenticateJwt` would refuse it. It used to take the caller's word for who
 * they were in the form of a permanent `googleId`/`facebookId`, which is stable
 * and leaks: anyone holding one could point a victim's account at their own
 * phone, receive a genuine OTP and sign in as them. Identity now comes from the
 * short-lived, purpose-scoped token minted during the OAuth handoff.
 */
export const addPhoneNumberController = async (req, res, next) => {
  try {
    const { phoneNumber, recaptchaToken, verificationToken } = req.body;

    let userId;
    try {
      userId = verifyPhoneVerificationToken(verificationToken);
    } catch (error) {
      throw new APIError(
        'This verification session is no longer valid. Please sign in again.',
        httpStatus.UNAUTHORIZED,
        true
      );
    }

    const userAccount = await Users.findOne({ _id: userId });

    if (!userAccount || userAccount.isDeleted) {
      throw new APIError('User not found', httpStatus.NOT_FOUND, true);
    }

    // The token is only minted for unverified accounts, but it outlives the
    // moment it was minted in. Re-check rather than trust it to still be true.
    if (userAccount.verified) {
      throw new APIError(
        'This account is already verified.',
        httpStatus.BAD_REQUEST,
        true
      );
    }

    await Users.addPhoneNumber({ phoneNumber, userId: userAccount._id });
    const response = await sendVerificationCode(
      { phoneNumber, recaptchaToken },
      { reqIp: req.ip }
    );

    const user = await Users.saveUserSession({
      phoneNumber,
      session: response.data.sessionInfo,
    });

    const encryption = encryptData(user?._id?.toString());
    res.send(encryption);
  } catch (error) {
    next(error);
  }
};

export const deleteUserAccount = async (req, res, next) => {
  try {
    const userId = req.user._id;
    const result = await Users.deleteUserAccount({ userId });

    res.send(result);
  } catch (error) {
    next(error);
  }
};

/**
 * Web push registration. The browser produces an FCM token after the user
 * grants notification permission; the client posts it here on every load, and
 * `registerDeviceToken` treats a repeat as a refresh rather than a duplicate.
 */
export const registerDeviceTokenController = async (req, res, next) => {
  try {
    const userId = req?.user?._id;
    const { token, platform } = req.body;

    const result = await Users.registerDeviceToken({ userId, token, platform });
    res.send(result);
  } catch (error) {
    next(error);
  }
};

export const removeDeviceTokenController = async (req, res, next) => {
  try {
    const userId = req?.user?._id;
    const { token } = req.body;

    const result = await Users.removeDeviceToken({ userId, token });
    res.send(result);
  } catch (error) {
    next(error);
  }
};

/**
 * POST /auth/refresh. Swaps a refresh token for a new access token and a new
 * refresh token; the old refresh token stops working (see RefreshTokens.rotate).
 */
export const refreshSessionController = async (req, res, next) => {
  try {
    const session = await Users.refreshSession({
      refreshToken: req.body.refreshToken,
    });
    res.send(session);
  } catch (error) {
    next(error);
  }
};

/**
 * POST /auth/logout. Revokes the login the refresh token belongs to. Always
 * 204, so it cannot be used to probe whether a token exists.
 */
export const logoutSessionController = async (req, res, next) => {
  try {
    await Users.logoutSession({ refreshToken: req.body.refreshToken });
    res.status(204).end();
  } catch (error) {
    next(error);
  }
};
