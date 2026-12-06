import RouteRequester from "../../../scripts/RouteRequester";
import {
  createDetourPreviewer,
  moveDetour,
  recalculateItinerary,
} from "./routeMutations";

jest.mock("../../../scripts/RouteRequester");

test("previews the route with existing stops in order and shares a lookup for the same candidate", async () => {
  const route = { summary: { time: { hours: 4, min: 5 } } };
  const requester = {
    getRoute: jest.fn().mockResolvedValue({ routes: [route] }),
  };
  const preview = createDetourPreviewer({
    origin: "Start",
    destination: "End",
    detours: [{ placeId: "first" }],
    baselineTime: { hours: 3, min: 47 },
    requester,
  });
  const pending = preview("candidate");
  expect(preview("candidate")).toBe(pending);
  await expect(pending).resolves.toEqual({ route, addedTime: 18 });
  expect(requester.getRoute).toHaveBeenCalledWith("Start", "End", "Address", {
    waypoints: ["first", "candidate"],
    timeout: 12000,
  });
  expect(requester.getRoute).toHaveBeenCalledTimes(1);
});

test("does not invent a duration and retries after a failed estimate", async () => {
  const requester = {
    getRoute: jest
      .fn()
      .mockResolvedValueOnce({ routes: [{}] })
      .mockResolvedValueOnce({ routes: [{ summary: { time: { min: 40 } } }] }),
  };
  const preview = createDetourPreviewer({
    origin: "Start",
    destination: "End",
    detours: [],
    baselineTime: { min: 40 },
    requester,
  });
  await expect(preview("candidate")).rejects.toThrow("duration unavailable");
  await expect(preview("candidate")).resolves.toMatchObject({ addedTime: 0 });
});

test("preloads two at a time and retains completed zero-minute results across candidate visits", async () => {
  const finish = [];
  const requester = {
    getRoute: jest.fn(
      () =>
        new Promise((resolve) =>
          finish.push(() =>
            resolve({ routes: [{ summary: { time: { min: 40 } } }] })
          )
        )
    ),
  };
  const preview = createDetourPreviewer({
    origin: "Start",
    destination: "End",
    detours: [],
    baselineTime: { min: 40 },
    requester,
  });
  const cancel = preview.preload(["a", "a", "b", "c", "d"]);
  expect(finish).toHaveLength(2);
  expect(preview.getAddedTime("a")).toBeUndefined();
  const pending = preview("a");
  finish[0]();
  await pending;
  await Promise.resolve();
  expect(finish).toHaveLength(3);
  cancel();
  finish[1]();
  finish[2]();
  await preview("b");
  expect(preview.getAddedTime("a")).toBe(0);
  await preview("a");
  expect(finish).toHaveLength(3);
  preview.preload(["b"]);
  expect(preview.getAddedTime("a")).toBeUndefined();
});

test("shares pending routes and two slots across search refresh, hover, and Add", async () => {
  const started = [];
  const finish = new Map();
  const requester = {
    getRoute: jest.fn((_origin, _destination, _type, { waypoints }) => {
      const placeId = waypoints[waypoints.length - 1];
      started.push(placeId);
      return new Promise((resolve) => {
        finish.set(placeId, () =>
          resolve({ routes: [{ summary: { time: { min: 45 } } }] })
        );
      });
    }),
  };
  const preview = createDetourPreviewer({
    origin: "Start",
    destination: "End",
    detours: [],
    baselineTime: { min: 40 },
    requester,
  });
  const cancelOld = preview.preload(["a", "b", "obsolete"]);
  const hover = preview("a");
  const removed = preview("b");
  cancelOld();
  preview.preload([])();
  preview.preload(["a", "c", "d"]);
  cancelOld();
  expect(preview("a")).toBe(hover);
  const add = preview("d");
  expect(preview("d")).toBe(add);
  expect(started).toEqual(["a", "b"]);

  finish.get("b")();
  await expect(removed).resolves.toMatchObject({ addedTime: 5 });
  expect(preview.getAddedTime("b")).toBeUndefined();
  expect(started).toEqual(["a", "b", "d"]);
  finish.get("a")();
  await hover;
  expect(started).toEqual(["a", "b", "d", "c"]);
  expect(preview.getAddedTime("a")).toBe(5);
  finish.get("c")();
  finish.get("d")();
  await Promise.all([preview("c"), add]);
  expect(started).toEqual(["a", "b", "d", "c"]);
});

describe("route mutations", () => {
  it("moves detours immutably and resets calculated added time", () => {
    const detours = [
      { placeId: "one", addedTime: 10 },
      { placeId: "two", addedTime: 20 },
    ];

    const result = moveDetour(detours, 0, 1);

    expect(result.map((detour) => detour.placeId)).toEqual(["two", "one"]);
    expect(result.map((detour) => detour.addedTime)).toEqual([-1, -1]);
    expect(detours.map((detour) => detour.placeId)).toEqual(["one", "two"]);
  });

  it("recalculates with waypoint place IDs", async () => {
    const route = { summary: { distance: 12 } };
    const getRoute = jest.fn().mockResolvedValue({ routes: [route] });
    RouteRequester.mockImplementation(() => ({ getRoute }));

    await expect(
      recalculateItinerary({
        origin: "Atlanta",
        destination: "Charlotte",
        detours: [{ placeId: "one" }, { placeId: "two" }],
      })
    ).resolves.toBe(route);
    expect(getRoute).toHaveBeenCalledWith("Atlanta", "Charlotte", "Address", {
      waypoints: ["one", "two"],
    });
  });

  it("rejects a response without a route", async () => {
    RouteRequester.mockImplementation(() => ({
      getRoute: jest.fn().mockResolvedValue({ routes: [] }),
    }));

    await expect(
      recalculateItinerary({
        origin: "Atlanta",
        destination: "Charlotte",
        detours: [],
      })
    ).rejects.toThrow("No route returned");
  });
});
