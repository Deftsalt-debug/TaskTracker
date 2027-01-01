import crypto from 'node:crypto';

/*
 * A session token contains the database identifier, user ID and expiry.
 * The HMAC covers all three so a new database can safely reuse numeric IDs
 * even when the deployment keeps the same signing secret.
 */

const TOKEN_LIFETIME_MS = 7 * 24 * 60 * 60 * 1000;

/**
 * The signing secret. Set SESSION_SECRET in production so tokens survive a
 * restart; without it a random secret is used and everyone is signed out
 * whenever the server restarts.
 */
export function resolveSecret(env = process.env) {
  if (env.SESSION_SECRET && env.SESSION_SECRET.length >= 32) return env.SESSION_SECRET;
  if (env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET must be set to at least 32 characters in production.');
  }
  return crypto.randomBytes(32).toString('hex');
}

/** @param {string} payload @param {string} secret */
const sign = (payload, secret) =>
  crypto.createHmac('sha256', secret).update(payload).digest('base64url');

/** @param {number} userId @param {string} secret @param {string} namespace */
export function issueToken(userId, secret, namespace, now = Date.now()) {
  const claims = { uid: userId, namespace, exp: now + TOKEN_LIFETIME_MS };
  const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
  return `${payload}.${sign(payload, secret)}`;
}

/** @param {unknown} token @param {string} secret @param {string} namespace @returns {number|null} */
export function verifyToken(token, secret, namespace, now = Date.now()) {
  if (typeof token !== 'string') return null;
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra !== undefined) return null;
  const expected = sign(payload, secret);
  const given = Buffer.from(signature);
  const wanted = Buffer.from(expected);
  // timingSafeEqual: comparing signatures must not leak how many characters matched.
  if (given.length !== wanted.length || !crypto.timingSafeEqual(given, wanted)) return null;
  try {
    const { uid, exp, namespace: issuedFor } = JSON.parse(Buffer.from(payload, 'base64url').toString());
    // Older tokens have no database identity. They need a fresh sign-in.
    if (typeof issuedFor !== 'string' || issuedFor !== namespace) return null;
    return Number.isInteger(uid) && typeof exp === 'number' && exp > now ? uid : null;
  } catch {
    return null;
  }
}

/** Express middleware: reject the request unless it carries a valid token; sets req.userId. */
/** @param {string} secret @param {string} namespace @returns {import("express").RequestHandler} */
export function requireAuth(secret, namespace) {
  return (req, res, next) => {
    const header = req.get('authorization') || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : null;
    const userId = verifyToken(token, secret, namespace);
    if (userId === null) {
      return res.status(401).json({ status: 'error', message: 'Sign in to continue' });
    }
    req.userId = userId;
    next();
  };
}

// Browser metadata only selects the compatibility checks for older clients.
// It cannot authenticate a caller or establish ownership of a timer.
/** @param {import("express").Request} req */
export function isBrowserRequest(req) {
  return req.get('Origin') !== undefined || req.get('Sec-Fetch-Site') !== undefined;
}

/**
 * A small in-memory limiter for the sign-in routes, so a password cannot be
 * guessed at machine speed. Counts attempts per client address in a window.
 */
/** @returns {import("express").RequestHandler} */
export function rateLimit({ max = 20, windowMs = 15 * 60 * 1000 } = {}) {
  const hits = new Map();
  return (req, res, next) => {
    const now = Date.now();
    const key = req.ip;
    const entry = hits.get(key);
    if (!entry || entry.resetAt <= now) {
      hits.set(key, { count: 1, resetAt: now + windowMs });
      if (hits.size > 10_000) for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
      return next();
    }
    entry.count += 1;
    if (entry.count > max) {
      res.set('Retry-After', String(Math.ceil((entry.resetAt - now) / 1000)));
      return res
        .status(429)
        .json({ status: 'error', message: 'Too many attempts. Try again in a few minutes.' });
    }
    next();
  };
}
