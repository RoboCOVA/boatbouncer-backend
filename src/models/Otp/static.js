import { canResendVerificationSMS } from './utils';
// eslint-disable-next-line import/no-cycle
import OTP from './index';
import { sendVerificationCode } from '../../utils/identityToolkitSms';
import { modelNames } from '../constants';
import { userNotFound } from '../Users/errors';

/**
 * POST /user/resendSms, used by signup verification, adding a phone to an
 * OAuth account, and password reset. In all three the account already holds
 * the phone number.
 *
 * Identity Toolkit binds each code to the `sessionInfo` returned when it was
 * sent, and verification checks the code against the session stored on the
 * user. Resend used to send a new code without storing its session, so a
 * resent code could never verify.
 *
 * Responses: a string (the time resending is allowed again) when throttled,
 * which the frontend shows as a countdown; otherwise `{ data }`.
 */
export async function handleResendSMSCode({ phoneNumber, recaptchaToken }) {
  const Users = this.model(modelNames.USERS);

  // Checked before sending, so no SMS goes to a number with no account.
  const user = await Users.findOne({ phoneNumber });
  if (!user || user.isDeleted) throw userNotFound;

  const existingEntry = await this.findOne({ phoneNumber });

  if (existingEntry) {
    const { proceed, canResendAt } = canResendVerificationSMS(
      existingEntry.lastSMSTime,
      existingEntry.numberOfTrials
    );
    if (!proceed) return canResendAt;
  }

  const response = await sendVerificationCode({ phoneNumber, recaptchaToken });

  // isForgetPassword: a verified user resends during password reset too.
  // Storing a pending code session neither verifies the account nor signs
  // anyone in.
  await Users.saveUserSession({
    phoneNumber,
    session: response.data.sessionInfo,
    isForgetPassword: true,
  });

  const entry = existingEntry
    ? Object.assign(existingEntry, {
        lastSMSTime: new Date(),
        numberOfTrials: existingEntry.numberOfTrials + 1,
      })
    : new OTP({ phoneNumber, numberOfTrials: 1, lastSMSTime: new Date() });
  const saved = await entry.save();

  const { canResendAt: nextValidTime } = canResendVerificationSMS(
    saved.lastSMSTime,
    saved.numberOfTrials
  );

  return {
    data: {
      phoneNumber,
      lastSMSTime: saved.lastSMSTime,
      numberOfTrials: saved.numberOfTrials,
      canResendAt: nextValidTime,
    },
  };
}
