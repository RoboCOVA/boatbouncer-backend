import httpStatus from 'http-status';
import APIError from '../../errors/APIError';
import { errorCodes } from '../../errors/codes';

// eslint-disable-next-line import/prefer-default-export
export const refreshTokenInvalid = new APIError(
  'Your session has expired. Please log in again.',
  httpStatus.UNAUTHORIZED,
  true,
  errorCodes.REFRESH_TOKEN_INVALID
);
