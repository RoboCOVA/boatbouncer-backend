import crypto from 'crypto';
import { refreshTokenExpiresIn } from '../../config/environments';
import { durationToMs } from '../../utils';
import { refreshTokenInvalid } from './errors';

/**
 * A rotated token presented again within this window is treated as a benign
 * race (two tabs, or a server render and the browser, refreshing at the same
 * moment) rather than theft.
 */
export const REUSE_GRACE_MS = 30 * 1000;

const hashToken = (raw) =>
  crypto.createHash('sha256').update(String(raw)).digest('hex');

/** Issues a new refresh token, optionally continuing an existing family. */
export async function issue({ userId, family }) {
  const refreshToken = crypto.randomBytes(32).toString('base64url');
  const refreshTokenExpiresAt = new Date(
    Date.now() + durationToMs(refreshTokenExpiresIn)
  );
  const doc = await this.create({
    user: userId,
    tokenHash: hashToken(refreshToken),
    family: family || crypto.randomUUID(),
    expiresAt: refreshTokenExpiresAt,
  });
  return {
    refreshToken,
    refreshTokenExpiresAt: refreshTokenExpiresAt.getTime(),
    doc,
  };
}

export async function revokeFamily(family, reason) {
  await this.updateMany(
    { family, revokedAt: null },
    { $set: { revokedAt: new Date(), revokedReason: reason } }
  );
}

export async function revokeAllForUser(userId, reason) {
  await this.updateMany(
    { user: userId, revokedAt: null },
    { $set: { revokedAt: new Date(), revokedReason: reason } }
  );
}

/**
 * Exchanges a refresh token for its successor. Returns the user id and the new
 * token. Throws refreshTokenInvalid for anything else.
 *
 * The claim is a single conditional update, so two concurrent refreshes with
 * the same token cannot both win. The loser lands in the grace-window branch.
 */
export async function rotate(rawToken) {
  if (typeof rawToken !== 'string' || !rawToken) throw refreshTokenInvalid;
  const tokenHash = hashToken(rawToken);
  const now = new Date();

  const claimed = await this.findOneAndUpdate(
    { tokenHash, revokedAt: null, expiresAt: { $gt: now } },
    { $set: { revokedAt: now, revokedReason: 'rotated' } }
  );

  if (claimed) {
    const next = await this.issue({
      userId: claimed.user,
      family: claimed.family,
    });
    await this.updateOne(
      { _id: claimed._id },
      { $set: { replacedBy: next.doc._id } }
    );
    return { userId: claimed.user, family: claimed.family, ...next };
  }

  const existing = await this.findOne({ tokenHash });
  if (!existing || existing.expiresAt <= now) throw refreshTokenInvalid;

  if (
    existing.revokedReason === 'rotated' &&
    now - existing.revokedAt <= REUSE_GRACE_MS
  ) {
    const next = await this.issue({
      userId: existing.user,
      family: existing.family,
    });
    return { userId: existing.user, family: existing.family, ...next };
  }

  // A rotated token replayed after the grace window: someone holds a copy.
  // End the whole login, legitimate holder included.
  if (existing.revokedReason === 'rotated') {
    await this.revokeFamily(existing.family, 'reuse_detected');
  }
  throw refreshTokenInvalid;
}

/** Logout: revokes the login this token belongs to. Unknown tokens are ignored. */
export async function revokeByToken(rawToken, reason = 'logout') {
  if (typeof rawToken !== 'string' || !rawToken) return;
  const existing = await this.findOne({ tokenHash: hashToken(rawToken) });
  if (existing) await this.revokeFamily(existing.family, reason);
}
