const express = require("express");
const request = require("supertest");

// Capture the options passed to the connect-pg-simple store constructor so we
// can assert on wiring without touching a real database.
const capturedStoreOptions = [];

jest.mock("connect-pg-simple", () => {
  // The real factory receives `session` (connect) and returns a Store subclass.
  return function connectPgSimpleFactory(session) {
    return class MockPgStore extends session.Store {
      constructor(options) {
        super();
        capturedStoreOptions.push(options);
        this.options = options;
      }
      // express-session probes for these on the store during middleware setup.
      get(sid, cb) {
        cb(null, null);
      }
      set(sid, sess, cb) {
        cb(null);
      }
      destroy(sid, cb) {
        cb(null);
      }
    };
  };
});

const createSessionMiddleware = require("./sessionConfig");

describe("createSessionMiddleware", () => {
  const mockPool = { query: jest.fn() };
  const logger = { error: jest.fn() };

  beforeEach(() => {
    capturedStoreOptions.length = 0;
    logger.error.mockClear();
  });

  it("constructs the store with the injected pool and safe defaults", () => {
    createSessionMiddleware({
      pool: mockPool,
      secret: "s3cret",
      isProduction: false,
      logger,
    });

    expect(capturedStoreOptions).toHaveLength(1);
    const options = capturedStoreOptions[0];
    expect(options.pool).toBe(mockPool);
    expect(options.tableName).toBe("session");
    expect(options.createTableIfMissing).toBe(false);
    expect(options.pruneSessionInterval).toBe(900);
    expect(options.disableTouch).toBe(true);
    expect(typeof options.errorLog).toBe("function");
  });

  it("routes store errors through the injected logger", () => {
    createSessionMiddleware({
      pool: mockPool,
      secret: "s3cret",
      isProduction: false,
      logger,
    });

    capturedStoreOptions[0].errorLog("boom", { detail: 1 });

    expect(logger.error).toHaveBeenCalledWith("boom", { detail: 1 });
  });

  it("returns a usable express middleware function", () => {
    const middleware = createSessionMiddleware({
      pool: mockPool,
      secret: "s3cret",
      isProduction: false,
      logger,
    });

    expect(typeof middleware).toBe("function");
    // express-session middleware has arity 3 (req, res, next).
    expect(middleware.length).toBe(3);
  });

  it("uses hardened cookie flags with insecure cookies in development", async () => {
    const cookie = await readSessionCookie({ isProduction: false });

    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).not.toMatch(/Secure/i);
    expectTwentyFourHourExpiry(cookie);
  });

  it("marks the cookie Secure in production", async () => {
    const cookie = await readSessionCookie({ isProduction: true });

    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(cookie).toMatch(/Secure/i);
  });

  it("throws when the pool is missing", () => {
    expect(() => createSessionMiddleware({ secret: "s3cret", logger })).toThrow(
      /pool/i
    );
  });

  it("throws when the secret is missing", () => {
    expect(() => createSessionMiddleware({ pool: mockPool, logger })).toThrow(
      /secret/i
    );
  });

  // Drives the middleware through a request so express-session emits the
  // Set-Cookie header we assert cookie flags against.
  async function readSessionCookie({ isProduction }) {
    const middleware = createSessionMiddleware({
      pool: mockPool,
      secret: "s3cret",
      isProduction,
      logger,
    });

    const app = express();
    if (isProduction) {
      app.set("trust proxy", 1);
    }
    app.use(middleware);
    app.get("/", (req, res) => {
      req.session.value = "written";
      res.sendStatus(200);
    });

    const response = await request(app)
      .get("/")
      .set("X-Forwarded-Proto", "https");
    const setCookie = response.headers["set-cookie"];
    expect(setCookie).toBeDefined();
    return setCookie[0];
  }

  // Confirms the cookie expires ~24h out (maxAge is serialized as Expires).
  function expectTwentyFourHourExpiry(cookie) {
    const match = cookie.match(/Expires=([^;]+)/i);
    expect(match).not.toBeNull();
    const expires = new Date(match[1]).getTime();
    const twentyFourHours = 1000 * 60 * 60 * 24;
    const delta = expires - Date.now();
    // Allow a minute of slack for test execution time.
    expect(delta).toBeGreaterThan(twentyFourHours - 60000);
    expect(delta).toBeLessThanOrEqual(twentyFourHours + 1000);
  }
});
