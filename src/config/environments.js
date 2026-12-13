import Joi from 'joi';
import dotenv from 'dotenv';

// Initiate dotenv to interact with .env file values
dotenv.config();

const envSchema = Joi.object({
  NODE_ENV: Joi.string()
    .allow('development', 'test', 'production')
    .default('development'),
  MONGO_URL: Joi.string().required().description('MongoDb connection URL'),
  PORT: Joi.number().default(5000),
  JWT_KEY: Joi.string().required(),
  // Session lifetimes, as a number plus s/m/h/d (e.g. 15m, 30d). The access
  // token is sent on every request and cannot be revoked before it expires,
  // so keep it short. The refresh token is stored hashed server-side,
  // rotated on every use and revocable.
  ACCESS_TOKEN_EXPIRES_IN: Joi.string()
    .pattern(/^[1-9][0-9]*[smhd]$/)
    .default('15m'),
  REFRESH_TOKEN_EXPIRES_IN: Joi.string()
    .pattern(/^[1-9][0-9]*[smhd]$/)
    .default('30d'),
  GOOGLE_CONSOLE_KEY: Joi.string().required(),
  CLOUDINARY_API_KEY: Joi.string().required(),
  CLOUDINARY_API_SECRET: Joi.string().required(),
  CLOUD_NAME: Joi.string().required(),
  UPLOAD_IMAGE_SIZE_LIMIT_IN_MB: Joi.number().required(),
  STRIPE_PUBLISHABLE_KEY: Joi.string().required(),
  STRIPE_SECRET_KEY: Joi.string().required(),
  WEBHOOK_SECRET: Joi.string().required(),
  COOKIE_NAME: Joi.string().required(),
  COOKIE_PASSWORD: Joi.string().required(),
  CRYPTO_SECRET: Joi.string().required(),
  ADMIN_PASSWORD: Joi.string().required(),
  ADMIN_EMAIL: Joi.string().email().required(),
  STRIPE_SUCCESS_URL: Joi.string().required(),
  STRIPE_FAILED_URL: Joi.string().required(),
  // SMS is opt-in now that email and push carry these notifications, so the
  // Twilio credentials are only required when SMS_ENABLED is true.
  SMS_ENABLED: Joi.boolean().default(false),
  TWILIO_ACCOUNT_SID: Joi.string().when('SMS_ENABLED', {
    is: true,
    then: Joi.required(),
    otherwise: Joi.optional(),
  }),
  TWILIO_AUTH_TOKEN: Joi.string().when('SMS_ENABLED', {
    is: true,
    then: Joi.required(),
    otherwise: Joi.optional(),
  }),
  FROM_PHONE_NUMBER: Joi.string().when('SMS_ENABLED', {
    is: true,
    then: Joi.required(),
    otherwise: Joi.optional(),
  }),

  // Email (Resend). Sends are skipped with a warning when the key is absent,
  // so a missing key degrades the channel instead of breaking the boot.
  RESEND_API_KEY: Joi.string().optional(),
  EMAIL_FROM: Joi.string().default('BoatBouncer <no-reply@boatbouncer.com>'),
  MAPBOX_API_TOKEN: Joi.string().required(),

  //  O Auth

  O_AUTH_SUCCESS_REDIRECT: Joi.string().required(),
  O_AUTH_FAILURE_REDIRECT: Joi.string().required(),

  // Google auth envs
  GOOGLE_CLIENT_ID: Joi.string().required(),
  GOOGLE_CLIENT_SECRET: Joi.string().required(),
  GOOGLE_CALLBACK_URL: Joi.string().required(),

  // Facebook auth envs

  FACEBOOK_APP_ID: Joi.string().required(),
  FACEBOOK_APP_SECRET: Joi.string().required(),
  FACEBOOK_CALLBACK_URL: Joi.string().required(),

  FRONTEND_URL: Joi.string().required(),
})
  .unknown()
  .required();

const { error, value } = envSchema.validate(process.env);

if (error) {
  throw new Error(`Env vars validation error: ${error.message}`);
}

export const nodeEnv = value.NODE_ENV;
export const port = value.PORT;
export const mongoUrl =
  value.NODE_ENV === 'test' ? value.MONGO_TEST_URL : value.MONGO_URL;
export const jwtKey = value.JWT_KEY;
export const accessTokenExpiresIn = value.ACCESS_TOKEN_EXPIRES_IN;
export const refreshTokenExpiresIn = value.REFRESH_TOKEN_EXPIRES_IN;
export const googleConsoleKey = value.GOOGLE_CONSOLE_KEY;
export const cloudinaryApiKey = value.CLOUDINARY_API_KEY;
export const cloudinaryName = value.CLOUD_NAME;
export const cloudinaryApiSecret = value.CLOUDINARY_API_SECRET;
export const uploadImageSizeLimitInMB = value.UPLOAD_IMAGE_SIZE_LIMIT_IN_MB;
export const stripePublishKey = value.STRIPE_PUBLISHABLE_KEY;
export const stripeSecretKey = value.STRIPE_SECRET_KEY;
export const endpointSecret = value.WEBHOOK_SECRET;
export const cookieName = value.COOKIE_NAME;
export const cookiePassword = value.COOKIE_PASSWORD;
export const cryptoSecret = value.CRYPTO_SECRET;
export const adminPass = value.ADMIN_PASSWORD;
export const adminEmail = value.ADMIN_EMAIL;
export const stripeSuccessUrl = value.STRIPE_SUCCESS_URL;
export const stripeFailedUrl = value.STRIPE_FAILED_URL;
export const smsEnabled = value.SMS_ENABLED;
export const twilioAccountSid = value.TWILIO_ACCOUNT_SID;
export const twilioAuthToken = value.TWILIO_AUTH_TOKEN;
export const fromPhoneNumber = value.FROM_PHONE_NUMBER;
export const mapboxApiToken = value.MAPBOX_API_TOKEN;

export const resendApiKey = value.RESEND_API_KEY;
export const emailFrom = value.EMAIL_FROM;

export const oAuthfailureRedict = value.O_AUTH_FAILURE_REDIRECT;
export const oAuthSuccessRedict = value.O_AUTH_SUCCESS_REDIRECT;

export const googleClientId = process.env.GOOGLE_CLIENT_ID;
export const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET;
export const googleCallbackUrl = process.env.GOOGLE_CALLBACK_URL;

export const facebookAppId = process.env.FACEBOOK_APP_ID;
export const facebookAppSecret = process.env.FACEBOOK_APP_SECRET;
export const facebookCallbackUrl = process.env.FACEBOOK_CALLBACK_URL;

export const frontendUrl = process.env.FRONTEND_URL;
