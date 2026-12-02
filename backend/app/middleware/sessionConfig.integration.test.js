/**
 * PostgreSQL-backed session persistence acceptance test.
 *
 * Exercises the real `connect-pg-simple` store against a live PostgreSQL
 * database to prove sessions are shared across instances, survive a simulated
 * restart, are removed on destroy, and are pruned when expired.
 *
 * Connection: reads `SESSION_TEST_DATABASE_URL` (a libpq/`pg` connection
 * string, e.g. `postgres://user:pass@host:5432/dbname`). This env var is
 * REQUIRED — the suite fails loudly if it is absent so the CI acceptance gate
 * cannot silently pass. Run with: `npm run test:session-integration`.
 */

const express = require("express");
const request = require("supertest");
const session = require("express-session");
const PgSession = require("connect-pg-simple")(session);
const { Pool } = require("pg");
const createSessionMiddleware = require("./sessionConfig");

const CONNECTION_STRING = process.env.SESSION_TEST_DATABASE_URL;
const SECRET = "integration-session-secret";
const COOKIE_NAME = "connect.sid";

let pool;
// Session ids created by this run, cleaned up in afterAll.
const createdSids = new Set();

/**
 * Build an independent Express app that shares the pool + secret. Each app
 * simulates a separate backend instance.
 */
function buildApp() {
  const app = express();
  app.use(
    createSessionMiddleware({
      pool,
      secret: SECRET,
      isProduction: false,
      logger: { error: () => {} },
    })
  );

  app.get("/write", (req, res) => {
    req.session.value = req.query.value || "written";
    createdSids.add(req.sessionID);
    res.sendStatus(200);
  });

  app.get("/read", (req, res) => {
    res.status(200).json({ value: req.session.value || null });
  });

  app.get("/destroy", (req, res) => {
    const sid = req.sessionID;
    req.session.destroy(() => {
      res.status(200).json({ sid });
    });
  });

  return app;
}

/** Extract the raw `connect.sid` Set-Cookie value for cross-instance replay. */
function extractSessionCookie(response) {
  const setCookie = response.headers["set-cookie"];
  if (!setCookie) {
    throw new Error("Expected a Set-Cookie header");
  }
  const cookie = setCookie.find((c) => c.startsWith(`${COOKIE_NAME}=`));
  if (!cookie) {
    throw new Error(`Expected a ${COOKIE_NAME} cookie`);
  }
  return cookie.split(";")[0];
}

/** Decode the signed cookie value into the raw session id stored in Postgres. */
function sidFromCookie(cookieHeader) {
  const raw = decodeURIComponent(cookieHeader.split("=")[1]);
  // Format is `s:<sid>.<signature>`.
  return raw.slice(2, raw.indexOf(".", 2));
}

beforeAll(() => {
  if (!CONNECTION_STRING) {
    throw new Error(
      "SESSION_TEST_DATABASE_URL is required to run the session persistence " +
        "acceptance test. Set it to a PostgreSQL connection string pointing at " +
        "a database that has the `session` table (see " +
        "docs/database/migrations/20260822_add_session_store.sql)."
    );
  }
  pool = new Pool({ connectionString: CONNECTION_STRING });
});

afterAll(async () => {
  if (pool) {
    if (createdSids.size > 0) {
      await pool.query('DELETE FROM "session" WHERE sid = ANY($1)', [
        Array.from(createdSids),
      ]);
    }
    await pool.query('DELETE FROM "session" WHERE sid LIKE $1', [
      "itest-expired-%",
    ]);
    await pool.end();
  }
});

describe("session persistence (PostgreSQL)", () => {
  it("shares a session across two independent instances via the cookie", async () => {
    const instanceA = buildApp();
    const instanceB = buildApp();

    const writeResponse = await request(instanceA).get(
      "/write?value=cross-instance"
    );
    expect(writeResponse.status).toBe(200);
    const cookie = extractSessionCookie(writeResponse);

    const readResponse = await request(instanceB)
      .get("/read")
      .set("Cookie", cookie);

    expect(readResponse.status).toBe(200);
    expect(readResponse.body.value).toBe("cross-instance");
  });

  it("keeps the session readable after an app instance is recreated", async () => {
    const original = buildApp();

    const writeResponse = await request(original).get("/write?value=survives");
    const cookie = extractSessionCookie(writeResponse);

    // Recreating the app simulates a process restart; the store is unaffected.
    const restarted = buildApp();
    const readResponse = await request(restarted)
      .get("/read")
      .set("Cookie", cookie);

    expect(readResponse.status).toBe(200);
    expect(readResponse.body.value).toBe("survives");
  });

  it("removes the persisted row when the session is destroyed", async () => {
    const app = buildApp();

    const writeResponse = await request(app).get("/write?value=temp");
    const cookie = extractSessionCookie(writeResponse);
    const sid = sidFromCookie(cookie);

    const before = await pool.query('SELECT 1 FROM "session" WHERE sid = $1', [
      sid,
    ]);
    expect(before.rowCount).toBe(1);

    const destroyResponse = await request(app)
      .get("/destroy")
      .set("Cookie", cookie);
    expect(destroyResponse.status).toBe(200);

    const after = await pool.query('SELECT 1 FROM "session" WHERE sid = $1', [
      sid,
    ]);
    expect(after.rowCount).toBe(0);
  });

  it("prunes expired sessions through the explicit prune API", async () => {
    const store = new PgSession({
      pool,
      tableName: "session",
      createTableIfMissing: false,
      pruneSessionInterval: false,
    });

    const expiredSid = `itest-expired-${Date.now()}`;
    // Insert a row that expired in the past so pruning must remove it. Use
    // to_timestamp(epoch) like the store does so Node/PG time zones can't skew it.
    await pool.query(
      'INSERT INTO "session" (sid, sess, expire) VALUES ($1, $2, to_timestamp($3))',
      [
        expiredSid,
        { cookie: {}, value: "stale" },
        Math.floor((Date.now() - 60000) / 1000),
      ]
    );

    await new Promise((resolve, reject) => {
      store.pruneSessions((err) => (err ? reject(err) : resolve()));
    });

    const result = await pool.query('SELECT 1 FROM "session" WHERE sid = $1', [
      expiredSid,
    ]);
    expect(result.rowCount).toBe(0);
  });
});
