import httpStatus from 'http-status';
import { Strategy, ExtractJwt } from 'passport-jwt';
import APIError from '../../errors/APIError';
import { errorCodes } from '../../errors/codes';
import { jwtKey } from '../environments';
import Users from '../../models/Users';

const strategy = new Strategy(
  {
    jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
    secretOrKey: jwtKey,
  },
  async (payload, done) => {
    try {
      // Scoped tokens (phone verification, password reset) are signed with
      // the same key, and carry an `_id` too. A session token has no
      // `purpose`; without this check a 15-minute phone-verification token
      // became a full session the moment the account was verified.
      if (payload?.purpose || !payload?._id) {
        return done(
          new APIError('Unuathorized', httpStatus.UNAUTHORIZED, true),
          false
        );
      }

      const user = await Users.findOne({ _id: payload._id });
      // `tv` must match the user's current tokenVersion. A password change,
      // reset or account deletion bumps it, ending every outstanding access
      // token at once. Tokens issued before refresh tokens existed carry no
      // `tv` and were valid for six months, so they are refused too: those
      // users log in once more.
      const tokenRevoked =
        typeof payload.tv !== 'number' ||
        payload.tv !== (user?.tokenVersion || 0);
      if (!user || user.isDeleted || tokenRevoked) {
        const NotFound = new APIError(
          'Unuathorized',
          httpStatus.UNAUTHORIZED,
          true
        );

        return done(NotFound, false);
      }

      if (!user?.verified) {
        const NotVerified = new APIError(
          'User not verified',
          httpStatus.FORBIDDEN,
          true,
          errorCodes.USER_NOT_VERIFIED
        );

        return done(NotVerified, false);
      }

      return done(false, user);
    } catch (error) {
      return done(error, null);
    }
  }
);

export default strategy;
