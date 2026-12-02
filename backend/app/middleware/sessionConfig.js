/**
 * Session middleware factory.
 *
 * Builds the `express-session` middleware backed by a persistent PostgreSQL
 * store (`connect-pg-simple`) so sessions survive restarts and are shared
 * across instances. The shared `pg` pool is injected so this module never owns
 * a second pool. Cookie and session semantics match the previous inline config.
 */

const session = require("express-session");
const PgSession = require("connect-pg-simple")(session);

/**
 * Create the session middleware.
 *
 * @param {object} deps
 * @param {import('pg').Pool} deps.pool - Shared PostgreSQL pool (from db.pool).
 * @param {string} deps.secret - Session signing secret (SESSION_SECRET).
 * @param {boolean} [deps.isProduction] - Enables secure cookies when true.
 * @param {{ error: Function }} deps.logger - Leveled logger for store errors.
 * @returns {import('express').RequestHandler} Configured session middleware.
 */
function createSessionMiddleware({ pool, secret, isProduction, logger }) {
  if (!pool) {
    throw new Error("createSessionMiddleware requires a PostgreSQL pool");
  }
  if (!secret) {
    throw new Error("createSessionMiddleware requires a session secret");
  }

  const store = new PgSession({
    pool,
    tableName: "session",
    // The table is provisioned by the DB schema/migration, not at runtime, so
    // the app role never needs CREATE privileges.
    createTableIfMissing: false,
    // Prune expired rows every 15 minutes (randomized) to spread DB load.
    pruneSessionInterval: 900,
    // rolling is false, so touching never extends the browser cookie; skip the
    // per-request expiry UPDATE.
    disableTouch: true,
    // Bound so `this` stays safe regardless of how the store invokes it.
    errorLog: (...args) => logger.error(...args),
  });

  return session({
    store,
    secret,
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      // The production frontend and API use sibling jauntdetour.com hosts, so
      // credentialed requests are cross-origin but same-site. Lax avoids any
      // reliance on third-party cookies while still supporting those requests.
      sameSite: "lax",
      secure: Boolean(isProduction),
      maxAge: 1000 * 60 * 60 * 24, // 24 hours
    },
  });
}

module.exports = createSessionMiddleware;
