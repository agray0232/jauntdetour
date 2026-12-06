function locationQuery(location) {
  if (typeof location === "string") return location.trim();
  if (Number.isFinite(location?.lat) && Number.isFinite(location?.lng)) {
    return `${location.lat},${location.lng}`;
  }
  return (location?.address || location?.name || "").trim();
}

function locationPlaceId(location) {
  const placeId = typeof location === "object" ? location?.placeId : null;
  return typeof placeId === "string" ? placeId.trim() : "";
}

function locationLabel(location) {
  if (typeof location === "string") return location.trim();
  return (location?.name || location?.address || "").trim();
}

// Google Maps apps show coordinate waypoints as "Dropped pin" even when a place
// ID is supplied, so ID'd stops use their label as the location value.
function placeQuery(location) {
  const placeId = locationPlaceId(location);
  const label = locationLabel(location);
  return placeId && label ? { query: label, placeId } : null;
}

function setEndpoint(params, key, location) {
  const place = placeQuery(location);
  params.set(key, place ? place.query : locationQuery(location));
  if (place) params.set(`${key}_place_id`, place.placeId);
}

function isSafeListValue(value) {
  return !value.includes("|");
}

export function generateGoogleMapsURL(origin, destination, detourList = []) {
  const url = new URL("https://www.google.com/maps/dir/");
  const params = new URLSearchParams({ api: "1" });
  setEndpoint(params, "origin", origin);
  setEndpoint(params, "destination", destination);
  params.set("travelmode", "driving");

  const stops = detourList.filter((detour) => locationQuery(detour));
  const places = stops.map(placeQuery);
  // waypoint_place_ids is positional, so IDs are only sent when every stop has
  // one and no value contains the "|" separator; otherwise every stop falls
  // back to its coordinates so no ID can attach to the wrong stop.
  const usePlaceIds =
    places.length > 0 &&
    places.every(
      (place) =>
        place && isSafeListValue(place.query) && isSafeListValue(place.placeId)
    );
  if (usePlaceIds) {
    params.set("waypoints", places.map(({ query }) => query).join("|"));
    params.set(
      "waypoint_place_ids",
      places.map(({ placeId }) => placeId).join("|")
    );
  } else if (stops.length) {
    params.set("waypoints", stops.map(locationQuery).join("|"));
  }
  url.search = params.toString();
  return url.toString();
}

export function getGoogleMapsExportError(origin, destination, detourList = []) {
  if (!locationQuery(origin) || !locationQuery(destination)) {
    return "Add a start and destination to open this Jaunt.";
  }
  if (detourList.length > 9) {
    return "Google Maps supports up to 9 detours per link. Remove detours to open this Jaunt.";
  }
  if (detourList.some((detour) => !locationQuery(detour))) {
    return "A detour is missing its location. Remove it or choose it again.";
  }
  if (generateGoogleMapsURL(origin, destination, detourList).length > 2048) {
    return "This Jaunt exceeds Google Maps' link length limit. Shorten addresses or remove detours.";
  }
  return null;
}

/**
 * Opens the Google Maps route in a new tab/window
 * @param {string|object} origin - Starting location; objects may include placeId
 * @param {string|object} destination - Ending location; objects may include placeId
 * @param {Array} detourList - Array of detour objects, optionally with placeId
 */
export function exportToGoogleMaps(origin, destination, detourList = []) {
  const error = getGoogleMapsExportError(origin, destination, detourList);
  if (error) throw new Error(error);
  const url = generateGoogleMapsURL(origin, destination, detourList);
  window.open(url, "_blank", "noopener,noreferrer");
}
