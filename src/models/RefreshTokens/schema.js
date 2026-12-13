import { Schema, Types } from 'mongoose';
import { modelNames } from '../constants';

/**
 * One row per refresh token ever issued. Only a SHA-256 hash of the token is
 * stored, so a database leak does not hand out sessions.
 *
 * `family` groups the chain of tokens produced by rotating one login. Reusing
 * an already-rotated token (outside a short grace window) means a copy is
 * being replayed, and the whole family is revoked.
 */
const refreshTokenSchema = new Schema(
  {
    user: { type: Types.ObjectId, ref: modelNames.USERS, required: true },
    tokenHash: { type: String, required: true },
    family: { type: String, required: true },
    expiresAt: { type: Date, required: true },
    revokedAt: { type: Date, default: null },
    revokedReason: { type: String, default: null },
    replacedBy: { type: Types.ObjectId, default: null },
  },
  { timestamps: true }
);

refreshTokenSchema.index({ tokenHash: 1 }, { unique: true });
refreshTokenSchema.index({ user: 1, revokedAt: 1 });
refreshTokenSchema.index({ family: 1 });
// Mongo removes rows once they are past expiresAt; a dead token needs no row.
refreshTokenSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export default refreshTokenSchema;
