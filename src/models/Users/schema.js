import mongoose from 'mongoose';
import {
  authProviders,
  authProvidersEnum,
  devicePlatforms,
} from '../../utils/constants';

const userSchema = new mongoose.Schema(
  {
    userName: { type: String, required: false },
    email: { type: String, required: true },
    // email: { type: String, required: true },
    password: { type: String, required: true },
    firstName: { type: String, required: true },
    // lastName: { type: String, required: true },
    lastName: { type: String },
    phoneNumber: { type: String },
    // phoneNumber: { type: String, required: true },
    verified: { type: Boolean, required: true },
    profilePicture: { type: String, required: false },
    session: { type: String },
    address: { type: String },
    city: { type: String },
    state: { type: String },
    zipCode: { type: String },
    stripeCustomerId: { type: String },
    stripeAccountId: { type: String },
    chargesEnabled: { type: Boolean },

    authProviders: {
      type: [
        {
          type: String,
          enum: Object.values(authProvidersEnum),
        },
      ],
      default: [authProviders.LOCAL],
      validate: {
        validator: (providers) => providers.length > 0,
        message: 'User must have at least one authentication provider',
      },
    },
    googleId: { type: String, sparse: true },
    appleId: { type: String, sparse: true },
    facebookId: { type: String, sparse: true },
    googleIdTemp: { type: String },
    appleIdTemp: { type: String },
    facebookIdTemp: { type: String },
    isDeleted: { type: Boolean, default: false },

    /**
     * Web push targets registered by the client after the user grants
     * notification permission. One user can hold several (a laptop and a phone
     * browser), and FCM rotates them, so entries are matched on `token` and
     * pruned when FCM reports them as unregistered.
     */
    /**
     * Incremented to revoke every outstanding session at once: on a password
     * change or reset, and on account deletion. Access tokens carry it as `tv`
     * and the JWT strategy rejects a mismatch.
     */
    tokenVersion: { type: Number, default: 0 },
    deviceTokens: {
      type: [
        {
          token: { type: String, required: true },
          platform: {
            type: String,
            enum: Object.values(devicePlatforms),
            default: devicePlatforms.WEB,
          },
          lastSeenAt: { type: Date, default: Date.now },
        },
      ],
      default: [],
    },
  },
  { timestamps: true }
);

export default userSchema;
