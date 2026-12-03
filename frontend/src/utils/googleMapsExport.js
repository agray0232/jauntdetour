function locationQuery(location) {
  if (typeof location === "string") return location.trim();
  if (Number.isFinite(location?.lat) && Number.isFinite(location?.lng)) {
    return `${location.lat},${location.lng}`;
  }
  return (location?.address || location?.name || "").trim();
}

export function generateGoogleMapsURL(origin, destination, detourList = []) {
  const url = new URL("https://www.google.com/maps/dir/");
  url.search = new URLSearchParams({
    api: "1",
    origin: locationQuery(origin),
    destination: locationQuery(destination),
    travelmode: "driving",
  }).toString();
  const waypoints = detourList.map(locationQuery).filter(Boolean);
  if (waypoints.length) {
    url.searchParams.set("waypoints", waypoints.join("|"));
  }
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
 * @param {string} origin - Starting location
 * @param {string} destination - Ending location
 * @param {Array} detourList - Array of detour objects
 */
export function exportToGoogleMaps(origin, destination, detourList = []) {
  const error = getGoogleMapsExportError(origin, destination, detourList);
  if (error) throw new Error(error);
  const url = generateGoogleMapsURL(origin, destination, detourList);
  window.open(url, "_blank", "noopener,noreferrer");
}
