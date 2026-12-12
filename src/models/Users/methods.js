import Stripe from 'stripe';
import httpStatus from 'http-status';
import { startSession } from 'mongoose';
import APIError from '../../errors/APIError';
import { generateHashedPassword } from '../../utils';
import { modelNames } from '../constants';
import { stripeSecretKey } from '../../config/environments';
import { phoneNumberAlreadyUsed, stripeUpdateFailed } from './errors';

const stripe = new Stripe(stripeSecretKey);

const userEmailExists = new APIError(
  'User with this email already exists',
  httpStatus.CONFLICT,
  true
);

export async function createNewUser() {
  const session = await startSession();
  const Users = this.model(modelNames.USERS);

  // eslint-disable-next-line no-async-promise-executor
  return new Promise(async (resolve, reject) => {
    try {
      await session.withTransaction(async () => {
        const { password, email, phoneNumber } = this;

        /**
         * Signup never deletes an existing account. It used to: an *unverified*
         * account holding the same email or phone was removed once the new one
         * was saved. Nobody proves they own an email at signup, so anyone could
         * delete another person's account. Every Google/Facebook user who had
         * not yet added a phone number was exposed, and the attacker then held
         * the victim's email.
         *
         * Email: any existing account blocks signup, verified or not. The owner
         * of an unfinished local signup resumes it by logging in (the backend
         * answers with a phoneVerificationToken once the password matches), and
         * an OAuth user resumes it through their provider.
         */
        const existingEmail = await Users.findOne({
          email: email.toLowerCase(),
        }).session(session);
        if (existingEmail) throw userEmailExists;

        /**
         * Phone: a verified owner blocks signup. An unverified account only
         * *claims* the number. It never proved it, so it must not be able to
         * squat it forever. Detach the number from that account instead of
         * deleting the account. The new account still has to prove the number
         * by OTP before it is verified.
         *
         * Skipped when there is no phone number. The BSON serializer drops
         * undefined keys, so `findOne({ phoneNumber: undefined })` reached
         * Mongo as `findOne({})` and returned the first account in the
         * collection, verified or not. The old code then deleted that account.
         */
        let existingPhoneNumber = null;
        if (phoneNumber) {
          existingPhoneNumber = await Users.findOne({ phoneNumber }).session(
            session
          );
          if (existingPhoneNumber?.verified) throw phoneNumberAlreadyUsed;
        }

        const hashedPassword = await generateHashedPassword(password);

        this.password = hashedPassword;

        const user = await this.save({ session });

        if (existingPhoneNumber)
          await Users.updateOne(
            { _id: existingPhoneNumber._id, verified: false },
            { $unset: { phoneNumber: 1 } }
          ).session(session);

        /** @CREATE_STRIPE_CUSTOMER ----- */
        // const Customer = await stripe.customers.create({
        //   phone: user.phoneNumber,
        //   email: user.email,
        //   name: user.userName,
        //   metadata: {
        //     id: user._id,
        //   },
        // });

        // const userStripe = await Users.findOneAndUpdate(
        //   { _id: user._id },
        //   { stripeCustomerId: Customer.id },
        //   { new: true }
        // ).session(session);

        // if (!userStripe?.stripeCustomerId) throw stripeUpdateFailed;
        /** @END ----- */

        const cleanUser = user.clean();
        await session.commitTransaction();
        resolve(cleanUser);
      });
    } catch (error) {
      await session.endSession();
      reject(error);
    } finally {
      await session.endSession();
    }
  });
}

export function clean() {
  const userObj = this.toObject({ virtuals: true });
  delete userObj.password;

  // delete userObj?.authProviders;

  // The permanent provider ids identify an account for as long as it exists and
  // can never be rotated, so they must not ride along in responses that other
  // users can read. Nothing re-attaches them any more: the verify-account
  // handoff carries a short-lived `phoneVerificationToken` instead.
  delete userObj?.appleId;
  delete userObj?.appleIdTemp;
  delete userObj?.googleId;
  delete userObj?.googleIdTemp;
  delete userObj?.facebookId;
  delete userObj?.facebookIdTemp;

  // The Identity Toolkit session backs OTP verification. No client needs it.
  delete userObj?.session;

  // Push registration targets are for the server to hold, not for API
  // responses to carry back out.
  delete userObj?.deviceTokens;

  // delete userObj.stripeCustomerId;
  // Delete other sensetive fields like this
  return userObj;
}
