require("./config/telemetry").initializeBackendTelemetry();

var express = require("express");
var cors = require("cors");
var cookieParser = require("cookie-parser");
var bodyParser = require("body-parser");
const routeAPI = require("./app/modules/routeAPI");
const placesAPI = require("./app/modules/placesAPI");
const placeAutocompleteAPI = require("./app/modules/placeAutocompleteAPI");
const placePhotoAPI = require("./app/modules/placePhotoAPI");
const createPlacePhotoRouter = require("./app/routes/placePhoto");

const db = require("./app/db/pool");
const UserRepository = require("./app/repositories/UserRepository");
const TripRepository = require("./app/repositories/TripRepository");
const DetourRepository = require("./app/repositories/DetourRepository");
const createAuthRouter = require("./app/routes/auth");
const createTripsRouter = require("./app/routes/trips");
const createPlaceAutocompleteRouter = require("./app/routes/placeAutocomplete");
const createCorsOptions = require("./app/middleware/corsConfig");
const createSessionMiddleware = require("./app/middleware/sessionConfig");
const logger = require("./app/utils/logger");

const IS_PROD = process.env.NODE_ENV === "production";
const FRONTEND_URL = process.env.FRONTEND_URL || "http://localhost:3001";
const CORS_ALLOWED_ORIGINS = process.env.CORS_ALLOWED_ORIGINS;
const SESSION_SECRET = process.env.SESSION_SECRET;

if (!SESSION_SECRET) {
  throw new Error("SESSION_SECRET environment variable is required");
}

var app = express();

// Behind a reverse proxy in production (e.g. Azure), trust the first proxy so
// secure cookies work over the terminated TLS connection.
if (IS_PROD) {
  app.set("trust proxy", 1);
}

app.use(cookieParser());

// This body parser is needed to access the body of a request cleanly
app.use(bodyParser.json({ limit: "50mb" }));
app.use(bodyParser.urlencoded({ extended: true, limit: "50mb" }));

// Explicit origins + credentials allow trusted frontends to use the session
// cookie. A wildcard origin cannot be combined with credentials.
app.use(
  cors(
    createCorsOptions({
      allowedOrigins: CORS_ALLOWED_ORIGINS,
      fallbackOrigin: FRONTEND_URL,
    })
  )
);

// Sessions are persisted in PostgreSQL (shared across instances, survive
// restarts) via the shared pool. Enabled in every environment.
app.use(
  createSessionMiddleware({
    pool: db.pool,
    secret: SESSION_SECRET,
    isProduction: IS_PROD,
    logger,
  })
);

// Compose the data-access layer once and inject it into the routers.
const userRepository = new UserRepository(db);
const tripRepository = new TripRepository(db);
const detourRepository = new DetourRepository(db);

app.use("/auth", createAuthRouter({ userRepository }));
app.use(
  "/api/trips",
  createTripsRouter({ tripRepository, detourRepository, db })
);
app.use(
  "/api/places/autocomplete",
  createPlaceAutocompleteRouter({ placeAutocompleteAPI })
);
app.use("/api/places", createPlacePhotoRouter({ placePhotoAPI }));

app.get("/test", function (req, res) {
  res.send({ message: "Hello" });
});

app.get("/route", async (req, res) => {
  try {
    res.json(await routeAPI.getRoute(req.query));
  } catch (error) {
    logger.warn("Route lookup failed", { status: error.response?.status });
    res.status(502).json({ error: "Route unavailable" });
  }
});

app.get("/places", async (req, res) => {
  try {
    res.json(await placesAPI.getPlaces(req.query));
  } catch (error) {
    logger.warn("Place search failed", { status: error.response?.status });
    res.status(502).json({ error: "Places unavailable" });
  }
});

app.listen(3000, () => {
  console.log("HTTP Server running on port 3000");
});
