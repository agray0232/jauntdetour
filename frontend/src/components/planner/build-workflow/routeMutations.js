import RouteRequester from "../../../scripts/RouteRequester";

export function moveDetour(detours, fromIndex, toIndex) {
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= detours.length ||
    toIndex >= detours.length ||
    fromIndex === toIndex
  ) {
    return detours;
  }

  const nextDetours = detours.slice();
  const [movedDetour] = nextDetours.splice(fromIndex, 1);
  nextDetours.splice(toIndex, 0, movedDetour);
  return nextDetours.map((detour) => ({ ...detour, addedTime: -1 }));
}

export async function recalculateItinerary({
  destination,
  detours,
  origin,
  requester = new RouteRequester(),
  timeout,
}) {
  const data = await requester.getRoute(origin, destination, "Address", {
    waypoints: detours.map((detour) => detour.placeId),
    ...(timeout && { timeout }),
  });
  const route = data.routes && data.routes[0];
  if (!route) {
    throw new Error("No route returned");
  }
  return route;
}

function durationMinutes(time) {
  const { hours = 0, min = 0 } = time || {};
  if (
    (!Number.isFinite(time?.hours) && !Number.isFinite(time?.min)) ||
    !Number.isFinite(hours) ||
    !Number.isFinite(min) ||
    hours < 0 ||
    min < 0
  ) {
    throw new Error("Route duration unavailable");
  }
  return hours * 60 + min;
}

export function createDetourPreviewer({
  origin,
  destination,
  detours,
  baselineTime,
  requester,
}) {
  const entries = new Map();
  function preview(placeId) {
    if (!placeId || !origin || !destination)
      return Promise.reject(new Error("Missing route endpoints or stop ID"));
    if (!entries.has(placeId)) {
      const entry = {};
      entry.request = recalculateItinerary({
        origin,
        destination,
        detours: [...detours, { placeId }],
        requester,
        timeout: 12000,
      })
        .then((route) => {
          const addedTime =
            durationMinutes(route.summary?.time) -
            durationMinutes(baselineTime);
          entry.addedTime = addedTime;
          return { route, addedTime };
        })
        .catch((error) => {
          if (entries.get(placeId) === entry) entries.delete(placeId);
          throw error;
        });
      entries.set(placeId, entry);
    }
    return entries.get(placeId).request;
  }
  preview.getAddedTime = (placeId) => entries.get(placeId)?.addedTime;
  preview.preload = (placeIds) => {
    const wanted = new Set(placeIds.filter(Boolean));
    for (const id of entries.keys()) {
      if (!wanted.has(id)) entries.delete(id);
    }
    let cancelled = false;
    const remaining = wanted.values();
    async function worker() {
      while (!cancelled) {
        const next = remaining.next();
        if (next.done) return;
        await preview(next.value).catch(() => undefined);
      }
    }
    for (let slot = 0; slot < Math.min(2, wanted.size); slot++) worker();
    return () => {
      cancelled = true;
    };
  };
  return preview;
}
