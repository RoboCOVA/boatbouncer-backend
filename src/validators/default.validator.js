import { body, query } from 'express-validator';
import { cleanPhoneNumber, validPhoneFormat } from '../utils';

/**
 * Getters, not shared instances. An express-validator chain is mutable:
 * `defaultValidators.phoneNumber.optional()` in `updateUserValidator` used to
 * mark the *one* shared phoneNumber chain optional for every route that used
 * it, so `POST /user/createAccount` accepted a body with no phone number at
 * all. Each read now builds a fresh chain, so a modifier applies to its own
 * route only.
 */
const defaultValidators = {
  get phoneNumber() {
    return body('phoneNumber')
      .custom(validPhoneFormat)
      .withMessage('Provide a valid phone number')
      .customSanitizer(cleanPhoneNumber);
  },
  get queryPhoneNumber() {
    return query('phoneNumber')
      .custom(validPhoneFormat)
      .withMessage('Provide a valid phone number')
      .customSanitizer(cleanPhoneNumber);
  },
  /**
   * Bounded, not merely integral: `getPaginationValues` computes
   * `skip = limit * (page - 1)`, so `?pageNo=-5` produced a negative $skip and
   * Mongo threw. The size cap keeps a single request from asking for the whole
   * collection.
   */
  get pageNo() {
    return query('pageNo')
      .optional()
      .isInt({ min: 1 })
      .withMessage('pageNo must be 1 or greater');
  },
  get size() {
    return query('size')
      .optional()
      .isInt({ min: 1, max: 100 })
      .withMessage('size must be between 1 and 100');
  },
};

export default defaultValidators;
