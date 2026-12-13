import express from 'express';
import { authenticateJwt } from '../controller/authenticate';
import {
  addPhoneNumberController,
  facebookLoginCallbackController,
  facebookLoginController,
  facebookLoginGetAccountController,
  googleLoginCallbackController,
  googleLoginController,
  googleLoginGetAccountController,
  logoutSessionController,
  refreshSessionController,
  setLocalPasswordController,
} from '../controller/user';
import {
  addPhoneNumberValidator,
  getFacebookAccoutnUserValidator,
  getGoogleAccoutnUserValidator,
  refreshTokenValidator,
  setLocalPasswordValidator,
} from '../validators/user.validators';

import parseValidationResult from '../validators/errors.parser';

const router = express.Router();

// Session renewal and logout. Unauthenticated by design: the refresh token in
// the body is the credential.
router.post(
  '/refresh',
  refreshTokenValidator(),
  parseValidationResult,
  refreshSessionController
);
router.post(
  '/logout',
  refreshTokenValidator(),
  parseValidationResult,
  logoutSessionController
);

router.post(
  '/update',
  addPhoneNumberValidator(),
  parseValidationResult,
  addPhoneNumberController
);

router.get('/google', googleLoginController);

router.get('/google/callback', googleLoginCallbackController);

router.get('/facebook', facebookLoginController);

router.get('/facebook/callback', facebookLoginCallbackController);

router.get(
  '/google/success/:googleId',
  getGoogleAccoutnUserValidator(),
  googleLoginGetAccountController
);

router.get(
  '/facebook/success/:facebookId',
  getFacebookAccoutnUserValidator(),
  facebookLoginGetAccountController
);

router.patch(
  '/local',
  authenticateJwt,
  setLocalPasswordValidator(),
  parseValidationResult,
  setLocalPasswordController
);

export default router;
