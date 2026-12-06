function normalizeEndpoint(endpoint) {
  if (typeof endpoint === "string") {
    return endpoint.trim();
  }
  return endpoint?.address || "";
}

function endpointPlaceId(endpoint, placeId) {
  if (typeof endpoint === "string") return placeId || null;
  return endpoint?.placeId || null;
}

export function createPlannerFingerprint({
  destination,
  destinationPlaceId,
  detourList = [],
  origin,
  originPlaceId,
  route,
  tripName,
}) {
  const placeIds = {
    destinationPlaceId: endpointPlaceId(destination, destinationPlaceId),
    originPlaceId: endpointPlaceId(origin, originPlaceId),
  };
  return JSON.stringify({
    destination: normalizeEndpoint(destination),
    // Omitted when absent so fingerprints of Jaunts saved without endpoint
    // IDs are unchanged.
    ...(placeIds.destinationPlaceId && {
      destinationPlaceId: placeIds.destinationPlaceId,
    }),
    detours: detourList.map((detour) => ({
      addedTime: detour.addedTime ?? null,
      id: detour.placeId || detour.id || null,
      latitude: detour.lat,
      longitude: detour.lng,
      name: detour.name,
      type: detour.type || null,
    })),
    origin: normalizeEndpoint(origin),
    ...(placeIds.originPlaceId && { originPlaceId: placeIds.originPlaceId }),
    routePolyline:
      route?.overview_polyline?.points ||
      route?.overview_polyline?.encodedPoints ||
      null,
    tripName: (tripName || "").trim(),
  });
}

export function getPlannerSaveState({ currentTrip, fingerprint, operation }) {
  if (operation === "saving" || operation === "failed") {
    return operation;
  }
  if (!currentTrip) {
    return "unsaved";
  }
  if (!currentTrip.savedFingerprint) {
    return currentTrip.tripName === JSON.parse(fingerprint).tripName
      ? "loaded"
      : "dirty";
  }
  return currentTrip.savedFingerprint === fingerprint ? "saved" : "dirty";
}

export const saveStatus = {
  dirty: { color: "warning", label: "Unsaved changes" },
  failed: { color: "danger", label: "Save failed" },
  loaded: { color: "informative", label: "Loaded" },
  saved: { color: "success", label: "Saved" },
  saving: { color: "informative", label: "Saving" },
  unsaved: { color: "warning", label: "Not saved" },
};
