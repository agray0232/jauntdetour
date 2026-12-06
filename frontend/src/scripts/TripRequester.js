import axios from "axios";
import config from "../config/config.js";
import log from "../utils/logger";

/**
 * Build the POST /api/trips payload from the current Redux state.
 *
 * The full Google route object is kept in `state.route`, so we can pull exact
 * coordinates, distance, duration, and the encoded polyline straight from it —
 * no extra API calls. `origin`/`destination` in state are the address strings
 * the user typed; we pair them with the resolved leg coordinates.
 *
 * When there are no route legs (e.g. a loaded trip that hasn't been re-routed,
 * such as a plain rename), the live route can't supply distance/duration/coords,
 * so we fall back to `fallback` — the saved values captured when the trip was
 * loaded — to avoid wiping them on update.
 *
 * @param {object} state - Redux state ({ origin, originPlaceId, destination,
 *   destinationPlaceId, route, detourList }). Endpoint place IDs are stored
 *   with their location when present.
 * @param {string} tripName - The name the user entered for the trip.
 * @param {object} [fallback] - Saved trip values ({ origin, destination,
 *   routePolyline, distanceMeters, durationSeconds }) used when no live legs.
 * @returns {object} The request body for POST/PUT /api/trips.
 */
export function buildTripPayload(state, tripName, fallback = null) {
  const {
    origin,
    originPlaceId,
    destination,
    destinationPlaceId,
    route,
    detourList,
  } = state;
  const legs = (route && route.legs) || [];
  const firstLeg = legs[0] || {};
  const lastLeg = legs[legs.length - 1] || {};
  const startLocation = firstLeg.start_location || {};
  const endLocation = lastLeg.end_location || {};

  const distanceMeters = legs.reduce(
    (sum, leg) => sum + ((leg.distance && leg.distance.value) || 0),
    0
  );
  const durationSeconds = legs.reduce(
    (sum, leg) => sum + ((leg.duration && leg.duration.value) || 0),
    0
  );
  // Only report distance/duration when there is a route; preserve a genuine 0.
  const hasLegs = legs.length > 0;
  const fb = fallback || {};
  const routePolyline =
    (route && route.overview_polyline && route.overview_polyline.points) ||
    fb.routePolyline ||
    null;

  return {
    tripName,
    origin: hasLegs
      ? {
          address: origin || "",
          lat: startLocation.lat ?? null,
          lng: startLocation.lng ?? null,
          ...(originPlaceId && { placeId: originPlaceId }),
        }
      : fb.origin || { address: origin || "", lat: null, lng: null },
    destination: hasLegs
      ? {
          address: destination || "",
          lat: endLocation.lat ?? null,
          lng: endLocation.lng ?? null,
          ...(destinationPlaceId && { placeId: destinationPlaceId }),
        }
      : fb.destination || { address: destination || "", lat: null, lng: null },
    routePolyline,
    distanceMeters: hasLegs ? distanceMeters : (fb.distanceMeters ?? null),
    durationSeconds: hasLegs ? durationSeconds : (fb.durationSeconds ?? null),
    detours: (detourList || []).map((detour) => ({
      placeName: detour.name,
      placeType: detour.type || null,
      latitude: detour.lat,
      longitude: detour.lng,
      placeId: detour.placeId || detour.id || null,
      rating: detour.rating || null,
      metadata: { addedTime: detour.addedTime },
    })),
  };
}

/**
 * TripRequester — persists a trip to the backend.
 *
 * The backend scopes the trip to the signed-in user via the session cookie, so
 * every call must send credentials.
 */
export default class TripRequester {
  getUrlBase() {
    return config.BACKEND_URL;
  }

  /**
   * Save a trip (with its detours). Resolves to the created trip on success.
   *
   * @param {object} payload - Body from buildTripPayload.
   * @returns {Promise<object>} { trip, detours }
   */
  saveTrip(payload) {
    return axios
      .post(this.getUrlBase() + "/api/trips", payload, {
        withCredentials: true,
      })
      .then((response) => response.data)
      .catch((error) => {
        log.error("Failed to save trip:", error);
        throw error;
      });
  }

  /**
   * List the signed-in user's saved trips, newest first, paginated.
   *
   * @param {number} [page=1] - 1-based page number.
   * @param {number} [limit=10] - Page size.
   * @returns {Promise<object>} { trips, total, page, limit }
   */
  listTrips(page = 1, limit = 10) {
    return axios
      .get(this.getUrlBase() + "/api/trips", {
        params: { page, limit },
        withCredentials: true,
      })
      .then((response) => response.data)
      .catch((error) => {
        log.error("Failed to load trips:", error);
        throw error;
      });
  }

  /**
   * Load a single saved trip, reconstructed for rendering.
   *
   * @param {string} tripId - The trip's UUID.
   * @returns {Promise<object>} { trip, route, detours }
   */
  getTrip(tripId) {
    return axios
      .get(this.getUrlBase() + "/api/trips/" + tripId, {
        withCredentials: true,
      })
      .then((response) => response.data)
      .catch((error) => {
        log.error("Failed to load trip:", error);
        throw error;
      });
  }

  /**
   * Update an existing saved trip (and replace its detours). Resolves to the
   * reconstructed trip view on success.
   *
   * @param {string} tripId - The trip's UUID.
   * @param {object} payload - Body from buildTripPayload.
   * @returns {Promise<object>} { trip, route, detours }
   */
  updateTrip(tripId, payload) {
    return axios
      .put(this.getUrlBase() + "/api/trips/" + tripId, payload, {
        withCredentials: true,
      })
      .then((response) => response.data)
      .catch((error) => {
        log.error("Failed to update trip:", error);
        throw error;
      });
  }

  /**
   * Duplicate a saved trip (and all of its detours). Resolves to the new trip.
   *
   * @param {string} tripId - The source trip's UUID.
   * @returns {Promise<object>} { trip, detours }
   */
  duplicateTrip(tripId) {
    return axios
      .post(
        this.getUrlBase() + "/api/trips/" + tripId + "/duplicate",
        {},
        { withCredentials: true }
      )
      .then((response) => response.data)
      .catch((error) => {
        log.error("Failed to duplicate trip:", error);
        throw error;
      });
  }

  /**
   * Delete a saved trip (and its detours, via ON DELETE CASCADE).
   *
   * @param {string} tripId - The trip's UUID.
   * @returns {Promise<object>} { message }
   */
  deleteTrip(tripId) {
    return axios
      .delete(this.getUrlBase() + "/api/trips/" + tripId, {
        withCredentials: true,
      })
      .then((response) => response.data)
      .catch((error) => {
        log.error("Failed to delete trip:", error);
        throw error;
      });
  }
}
