/* eslint-disable camelcase */
import crypto from 'crypto';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import { isBefore, setMonth, setYear } from 'date-fns';
import { PhoneNumberUtil, PhoneNumberFormat } from 'google-libphonenumber';
import {
  accessTokenExpiresIn,
  cryptoSecret,
  jwtKey,
} from '../config/environments';

// Encryption function
export function encryptData(data) {
  const iv = crypto.randomBytes(16);
  const cipher = crypto.createCipheriv(
    'aes-256-cbc',
    Buffer.from(cryptoSecret, 'hex'),
    iv
  );
  let encryptedData = cipher.update(data, 'utf-8', 'hex');
  encryptedData += cipher.final('hex');
  return iv.toString('hex') + encryptedData;
}

// Decryption function
export function decryptData(encryptedData) {
  const iv = Buffer.from(encryptedData.slice(0, 32), 'hex');
  // eslint-disable-next-line no-param-reassign
  encryptedData = encryptedData.slice(32);
  const decipher = crypto.createDecipheriv(
    'aes-256-cbc',
    Buffer.from(cryptoSecret, 'hex'),
    iv
  );
  let decryptedData = decipher.update(encryptedData, 'hex', 'utf-8');
  decryptedData += decipher.final('utf-8');
  return decryptedData;
}

const phoneNumberUtil = PhoneNumberUtil.getInstance();
/**
 * Checks wheter a given phone nuber string is a valid format. Then returns a formatted phone if ok.
 * @param {string} phoneNumber the phone number to be checked
 */
export const validPhoneFormat = (phoneNumber) => {
  let parsedNumber;

  try {
    parsedNumber = phoneNumberUtil.parse(phoneNumber);
  } catch (__) {
    return false;
  }

  if (phoneNumberUtil.isValidNumber(parsedNumber)) {
    return parsedNumber;
  }

  return false;
};

/**
 * Validates phone number and sanitizes it
 * @param {string} phoneNumber phone number string
 */
export const cleanPhoneNumber = (phoneNumber) => {
  if (typeof phoneNumber === 'string' && validPhoneFormat(phoneNumber)) {
    const parsedNumber = phoneNumberUtil.parse(phoneNumber);
    return phoneNumberUtil.format(parsedNumber, PhoneNumberFormat.E164);
  }

  return null;
};

/**
 * It takes a clean password, generates a salt, and then hashes the password with the salt.
 * @param cleanPassword - The password that the user entered in the form.
 * @returns The hashed password.
 */
export const generateHashedPassword = async (cleanPassword) => {
  const salt = await bcrypt.genSalt(10);
  const hashedPassword = await bcrypt.hash(cleanPassword, salt);
  return hashedPassword;
};

const DURATION_UNITS_MS = {
  s: 1000,
  m: 60 * 1000,
  h: 60 * 60 * 1000,
  d: 24 * 60 * 60 * 1000,
};

/**
 * Converts a lifetime such as `15m` or `30d` (the format the env schema
 * enforces for ACCESS_TOKEN_EXPIRES_IN / REFRESH_TOKEN_EXPIRES_IN) to ms.
 */
export const durationToMs = (duration) => {
  const match = /^([1-9][0-9]*)([smhd])$/.exec(String(duration));
  if (!match) throw new Error(`Invalid duration: ${duration}`);
  return Number(match[1]) * DURATION_UNITS_MS[match[2]];
};

/**
 * Short-lived access token for the Authorization header.
 *
 * Used to be a single 6-month token with the whole user profile embedded, and
 * nothing could revoke it. It now lives ACCESS_TOKEN_EXPIRES_IN (15m by
 * default) and is renewed through a refresh token. It carries only the user id
 * and `tv`, the user's tokenVersion, which the JWT strategy compares on every
 * request so a password change kills outstanding access tokens immediately.
 */
export const generateAccessToken = (user) => {
  const expiresInMs = durationToMs(accessTokenExpiresIn);
  const token = jwt.sign(
    { _id: user._id, tv: user.tokenVersion || 0 },
    jwtKey,
    { expiresIn: Math.floor(expiresInMs / 1000) }
  );
  return { token, accessTokenExpiresAt: Date.now() + expiresInMs };
};

export const comparePassword = async (newPassword, oldPassword) => {
  const valid = bcrypt.compare(newPassword, oldPassword);
  return valid;
};

/**
 * Provided an object of string constants it returns all values as an array to be used as an enum
 * @param {{}} typesObject an object of types constant
 * @param {string} valueKey if value of key is an object pass in the value key
 */
export const generateEnumArrayFromObject = (typesObject, valueKey) => {
  const enumArray = [];
  if (typeof typesObject === 'object') {
    const keys = Object.keys(typesObject);
    // use for loop to make syncronous
    for (let index = 0; index < keys.length; index += 1) {
      const value = typesObject[keys[index]];

      if (value) {
        const valueToBeAdded = valueKey ? value[valueKey] : value;
        enumArray.push(valueToBeAdded);
      }
    }
  }

  return enumArray;
};

export const getPaginationValues = (pageNo = 1, size = 10) => {
  const page = Number.parseInt(pageNo || '1', 10);
  const limit = Number.parseInt(size || '10', 10);

  const skip = limit * (page - 1);

  return { limit, skip };
};

/**
 * Changes a coordinate obj to mongo Geo Json
 * @param {{lat:number, lng:number}} param0 coordinate object
 */
export const coordinateObjToGeoJson = ({
  latitude,
  longitude,
  landElevation,
}) => {
  if (Number.isNaN(latitude) || Number.isNaN(longitude)) {
    return null;
  }

  return {
    type: 'Point',
    coordinates: [longitude, latitude],
    landElevation,
  };
};

/**
 * Express-validator custom date validator
 * @param {String} date Date String
 * @returns {Boolean}
 */
export const customDateValidator = (date) => {
  const validDate = Date.parse(date);
  if (validDate) {
    return true;
  }
  return false;
};

/**
 * Query parameters always arrive as strings, so `?isRenter=false` reaches a
 * controller as the truthy string "false". Everything downstream treats these
 * flags as real booleans.
 * @param {*} value Raw query value
 * @returns {Boolean}
 */
export const parseBooleanQuery = (value) =>
  value === true || value === 'true' || value === '1';

export function checkMethodExpiration({ paymentMethod }) {
  const { exp_month, exp_year } = paymentMethod;
  const now = new Date();
  const expirationDate = setMonth(setYear(new Date(), exp_year), exp_month);
  return !isBefore(now, expirationDate);
}

export function getMinutesDifference(date1, date2) {
  const diffMs = date1 - date2;
  return Math.floor(diffMs / 60000); // 60000 ms in one minute
}

export function emailToUsername(email) {
  return email.split('@')[0];
}

export function addHoursToDate(originalDate, hoursToAdd) {
  const newDate = new Date(originalDate);
  const millisecondsToAdd = hoursToAdd * 60 * 60 * 1000;
  newDate.setTime(newDate.getTime() + millisecondsToAdd);
  return newDate;
}

export const generateUserNameFromEmail = (email) => {
  const emailUsername = email.split('@')[0];
  const randomBytes = crypto.randomBytes(2).toString('hex');
  return `${emailUsername}.${randomBytes}`;
};

/**
 * Backs the `*IdTemp` handoff value. `GET /auth/{provider}/success/:id` trades
 * one of these for a signed session token, so it is a bearer credential and
 * must be unguessable.
 *
 * It used to return `Date.now()`. A millisecond timestamp is neither random
 * nor unique: an attacker who can bound when a victim signed in brute-forces a
 * small integer range inside the three-minute window and is handed a session.
 */
export const generateRandomOAuthId = () => {
  return crypto.randomBytes(32).toString('hex');
};

const PHONE_VERIFICATION_PURPOSE = 'phone_verification';

/**
 * Proof that the bearer just completed an OAuth sign-in for this account and
 * still owes us a phone number.
 *
 * `/auth/update` cannot sit behind `authenticateJwt`, because the whole point
 * of the account at that moment is that it is unverified and the JWT strategy
 * refuses it. It used to accept the permanent provider id instead, which is
 * stable and leaks — anyone holding one could rebind the victim's phone number
 * and take the account over. This is the narrow replacement: short-lived, and
 * scoped so it cannot be replayed as a session token.
 */
export const generatePhoneVerificationToken = (userId) =>
  jwt.sign({ _id: userId, purpose: PHONE_VERIFICATION_PURPOSE }, jwtKey, {
    expiresIn: '15m',
  });

/**
 * Returns the user id the token was minted for. Throws — never returns falsy —
 * when the token is missing, expired, tampered with, or is some other kind of
 * token that merely happens to be signed with the same key.
 */
export const verifyPhoneVerificationToken = (token) => {
  const payload = jwt.verify(token, jwtKey);

  if (payload?.purpose !== PHONE_VERIFICATION_PURPOSE || !payload?._id) {
    throw new Error('Token is not valid for phone verification');
  }

  return payload._id;
};

const PASSWORD_RESET_PURPOSE = 'password_reset';

/**
 * A short fingerprint of the account's current password hash. Embedded in a
 * reset token and compared on use, it makes the token single-use: once the
 * password changes, through this reset or any other way, every outstanding
 * reset token stops working.
 */
const passwordFingerprint = (passwordHash) =>
  crypto
    .createHash('sha256')
    .update(String(passwordHash))
    .digest('hex')
    .slice(0, 16);

/**
 * The claim /validateResetOTP hands to /changePassword once the SMS code is
 * accepted.
 *
 * It used to be AES-encrypted `{ _id, phoneNumber }`: no expiry and nothing
 * consumed it, so one intercepted claim reset the password forever. It also had
 * no integrity check, because CBC is malleable. It is now signed, expires after
 * 15 minutes, and is single-use.
 */
export const generatePasswordResetToken = (user) =>
  jwt.sign(
    {
      _id: user._id,
      phoneNumber: user.phoneNumber,
      pwf: passwordFingerprint(user.password),
      purpose: PASSWORD_RESET_PURPOSE,
    },
    jwtKey,
    { expiresIn: '15m' }
  );

/**
 * Verifies a reset token's signature, expiry and purpose, and returns its
 * payload. Throws otherwise. The caller must still check single use with
 * `passwordResetTokenMatches` against the account's current hash.
 */
export const verifyPasswordResetToken = (token) => {
  const payload = jwt.verify(token, jwtKey);
  if (payload?.purpose !== PASSWORD_RESET_PURPOSE || !payload?._id) {
    throw new Error('Token is not valid for password reset');
  }
  return payload;
};

export const passwordResetTokenMatches = (payload, currentPasswordHash) =>
  payload.pwf === passwordFingerprint(currentPasswordHash);

export function formatDuration(durationObj) {
  const durationMs = durationObj.end - durationObj.start;
  const durationHours = Math.floor(durationMs / (1000 * 60 * 60));

  /**
   * Anything shorter than an hour floored to zero and read as "0 hours". Report
   * those in minutes, which is also how the offer summary renders them.
   */
  if (durationHours < 1) {
    const minutes = Math.max(1, Math.round(durationMs / (1000 * 60)));
    return `${minutes} minute${minutes !== 1 ? 's' : ''}`;
  }

  if (durationHours >= 24) {
    const days = Math.floor(durationHours / 24);
    const hours = durationHours % 24;
    return `${days} day${days !== 1 ? 's' : ''}`.concat(
      hours > 0 ? ` ${hours} hour${hours !== 1 ? 's' : ''}` : ''
    );
  }
  return `${durationHours} hour${durationHours !== 1 ? 's' : ''}`;
}

export function getRemainingTime(departureTime) {
  // Convert to Date object if it's not already
  const departureDate = new Date(departureTime);
  const now = new Date();

  // Calculate remaining time in milliseconds
  const remainingMs = departureDate - now;
  let remainingTime = '';
  if (remainingMs <= 0) remainingTime = 'an hour';

  // Convert to minutes
  const remainingMinutes = Math.floor(remainingMs / (1000 * 60));

  // Format the remaining time
  if (remainingMinutes < 60) {
    remainingTime = `${remainingMinutes} minute${
      remainingMinutes !== 1 ? 's' : ''
    }`;
  } else {
    const hours = Math.floor(remainingMinutes / 60);
    const mins = remainingMinutes % 60;
    let result = `${hours} hour${hours !== 1 ? 's' : ''}`;
    if (mins > 0) {
      result += ` ${mins} minute${mins !== 1 ? 's' : ''}`;
    }
    remainingTime = result;
  }
  return remainingTime;
}
