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
  const interactiveQueue = [];
  const concurrency = 2;
  let active = 0;
  let wanted;
  let backgroundQueue = new Set();

  function drain() {
    while (active < concurrency) {
      if (interactiveQueue.length) {
        interactiveQueue.shift()();
      } else {
        const next = backgroundQueue.values().next();
        if (next.done) return;
        backgroundQueue.delete(next.value);
        if (!entries.has(next.value))
          preview(next.value).catch(() => undefined);
      }
    }
  }

  function preview(placeId) {
    if (!placeId || !origin || !destination)
      return Promise.reject(new Error("Missing route endpoints or stop ID"));
    if (entries.has(placeId)) return entries.get(placeId).request;

    const entry = {};
    entries.set(placeId, entry);
    backgroundQueue.delete(placeId);
    entry.request = new Promise((resolve, reject) => {
      async function run() {
        active++;
        try {
          const route = await recalculateItinerary({
            origin,
            destination,
            detours: [...detours, { placeId }],
            requester,
            timeout: 12000,
          });
          const addedTime =
            durationMinutes(route.summary?.time) -
            durationMinutes(baselineTime);
          if (!wanted || wanted.has(placeId)) entry.addedTime = addedTime;
          else entries.delete(placeId);
          resolve({ route, addedTime });
        } catch (error) {
          entries.delete(placeId);
          reject(error);
        } finally {
          active--;
          drain();
        }
      }
      if (active < concurrency) run();
      else interactiveQueue.push(run);
    });
    return entry.request;
  }
  preview.getAddedTime = (placeId) => entries.get(placeId)?.addedTime;
  preview.preload = (placeIds) => {
    wanted = new Set(placeIds.filter(Boolean));
    for (const [id, entry] of entries) {
      if (entry.addedTime != null && !wanted.has(id)) entries.delete(id);
    }
    const queue = new Set([...wanted].filter((id) => !entries.has(id)));
    backgroundQueue = queue;
    drain();
    return () => queue.clear();
  };
  return preview;
}
