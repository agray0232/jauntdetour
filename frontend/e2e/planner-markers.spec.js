const { test, expect } = require("@playwright/test");
const {
  createPlannerRoute,
  createSinglePlaceResponse,
  installAnonymousAuth,
  installPlannerApi,
  installStopPhotoApi,
  seedPlannerWithDetour,
  moveCompactSheetToPeek,
  searchForDetours,
} = require("./support/plannerFixtures");

test.beforeEach(async ({ page }) => {
  await installAnonymousAuth(page);
  await installPlannerApi(page, { places: createSinglePlaceResponse() });
});

async function expectOriginalItinerary(page) {
  const state = await page.evaluate(() =>
    JSON.parse(sessionStorage.getItem("jaunt.tripState"))
  );
  expect(state.tripSummary).toMatchObject({
    distance: 245,
    time: { hours: 3, min: 47 },
  });
  expect(state.detourList).toEqual([]);
}

test("planner adds a detour from a candidate marker", async ({
  page,
}, testInfo) => {
  const detourRequests = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.pathname === "/route" && url.search.includes("waypoints"))
      detourRequests.push(url);
  });
  await createPlannerRoute(page);
  await searchForDetours(page);
  await expect(page.getByRole("heading", { name: "1 place" })).toBeVisible();
  await expect.poll(() => detourRequests.length).toBe(1);
  await expect(page.getByLabel("Paris Mountain details")).toHaveCount(0);

  if (testInfo.project.metadata.compact) {
    await moveCompactSheetToPeek(page);
  }

  const candidateMarker = page.getByTitle("1. Paris Mountain");
  await expect(candidateMarker).toBeVisible();
  await candidateMarker.click();

  const candidateDetails = page.getByLabel("Paris Mountain details");
  await expect(candidateDetails.getByText("Detour type")).toBeVisible();
  await expect(
    candidateDetails.getByText("4.7", { exact: true })
  ).toBeVisible();
  await expect(
    candidateDetails.getByText("Potential added time", { exact: true })
  ).toBeVisible();
  await expect(
    candidateDetails.getByText("+ 18 min", { exact: true })
  ).toBeVisible();
  await expectOriginalItinerary(page);
  await expect(page.getByTitle("Paris Mountain, added stop")).toHaveCount(0);
  expect(detourRequests).toHaveLength(1);
  await expect(
    candidateDetails.getByRole("img", { name: "Paris Mountain" })
  ).toBeVisible();
  await candidateDetails.getByRole("button", { name: "Next photo" }).click();
  await candidateDetails
    .getByRole("button", { name: /enlarge photo/i })
    .click();
  const viewer = page.getByRole("dialog", {
    name: "Paris Mountain",
    exact: true,
  });
  await expect(viewer.getByText("Contributor 2")).toBeVisible();
  await viewer.getByRole("button", { name: "Close photo" }).click();
  await expect(candidateDetails).not.toContainText("Greenville County");
  await candidateDetails.getByRole("button", { name: "Add to Jaunt" }).click();

  await expect(
    page.getByRole("button", { name: "Dismiss added detour notification" })
  ).toBeVisible();
  await expect(page.getByTitle("Paris Mountain, added stop")).toHaveCount(1);
  await expect(candidateMarker).toHaveCount(0);
  expect(detourRequests).toHaveLength(1);
});

test("desktop marker hover previews details before selection", async ({
  page,
}, testInfo) => {
  test.skip(!testInfo.project.metadata.supportsHover, "Requires hover input");

  await createPlannerRoute(page);
  await searchForDetours(page);
  const candidateMarker = page.getByTitle("1. Paris Mountain");

  await candidateMarker.hover();
  const candidateDetails = page.getByLabel("Paris Mountain details");
  await expect(candidateDetails).toBeVisible();
  await expect(
    candidateDetails.getByText("+ 18 min", { exact: true })
  ).toBeVisible();
  await expect(
    candidateDetails.getByRole("img", { name: "Paris Mountain" })
  ).toBeVisible();
  await expect(
    candidateDetails.getByRole("button", { name: "Add to Jaunt" })
  ).toHaveCount(0);

  await candidateMarker.click();
  await expect(
    candidateDetails.getByRole("button", { name: "Add to Jaunt" })
  ).toBeVisible();
});

test("a failed candidate estimate leaves the route unchanged and Add available", async ({
  page,
}, testInfo) => {
  await createPlannerRoute(page);
  await page.route(
    (url) => url.pathname === "/route" && url.search.includes("waypoints"),
    (route) =>
      route.fulfill({ status: 502, json: { error: "Route unavailable" } })
  );
  await searchForDetours(page);
  if (testInfo.project.metadata.compact) await moveCompactSheetToPeek(page);
  await page.getByTitle("1. Paris Mountain").click();
  const card = page.getByLabel("Paris Mountain details");
  await expect(card.getByText("Unavailable", { exact: true })).toBeVisible();
  await expect(
    card.getByRole("button", { name: "Add to Jaunt" })
  ).toBeEnabled();
  await expect(page.getByTitle("Paris Mountain, added stop")).toHaveCount(0);
  await expectOriginalItinerary(page);
});

async function measureCard(details, name) {
  return details.getByText(name, { exact: true }).evaluate((heading) => {
    const { width, height } = heading
      .closest(".gm-style-iw")
      .getBoundingClientRect();
    const range = document.createRange();
    range.selectNodeContents(heading);
    return {
      width,
      height,
      lineWidths: Array.from(range.getClientRects(), (rect) => rect.width),
    };
  });
}

test("added stop photo keeps native card size and wrapping from loading through selection", async ({
  page,
}, testInfo) => {
  let release;
  const waitFor = new Promise((resolve) => {
    release = resolve;
  });
  const requests = await installStopPhotoApi(page, { waitFor });
  const name = "Paris Mountain State Park Visitor Center";
  await seedPlannerWithDetour(page, { name });
  await page.goto("/plan");
  if (testInfo.project.metadata.compact) await moveCompactSheetToPeek(page);
  const marker = page.getByTitle(`${name}, added stop`);
  await expect(marker).toBeVisible();
  await marker.evaluate(
    (pin) =>
      new Promise((resolve) => {
        let bounds = pin.getBoundingClientRect();
        let stationarySince = performance.now();
        function checkPosition(now) {
          const current = pin.getBoundingClientRect();
          if (current.x !== bounds.x || current.y !== bounds.y)
            stationarySince = now;
          bounds = current;
          if (now - stationarySince >= 500) resolve();
          else requestAnimationFrame(checkPosition);
        }
        requestAnimationFrame(checkPosition);
      })
  );
  expect(requests).toEqual([]);
  const hover = testInfo.project.metadata.supportsHover;
  if (hover) await marker.hover();
  else await marker.tap();
  const details = page.getByLabel(`${name} details`);
  await expect(details.getByLabel("Loading place photo")).toBeVisible();
  const before = await measureCard(details, name);
  const close = details.getByRole("button", { name: /close/i });
  if (hover) {
    await expect(close).toHaveCount(0);
    await marker.click();
  }
  await expect(close).toBeVisible();
  release();
  await expect(details.getByRole("img", { name })).toBeVisible();
  const expand = details.getByRole("button", { name: /enlarge photo/i });
  await expect(details.getByText("Avery Traveler")).toHaveCount(0);
  if (hover) await expand.press("Enter");
  else await expand.tap();
  const viewer = page.getByRole("dialog", { name, exact: true });
  const credit = viewer.getByRole("link", { name: "Avery Traveler" });
  await expect(
    viewer.getByRole("link", { name: /view photo/i })
  ).toHaveAttribute("href", "https://maps.google.com/photo");
  await expect(credit).toHaveAttribute(
    "href",
    "https://maps.google.com/contrib/1"
  );
  await expect(
    viewer.getByText("Carolina Mountain Photography Club")
  ).toBeVisible();
  if (hover)
    await viewer.getByRole("button", { name: "Close photo" }).press("Escape");
  else await viewer.getByRole("button", { name: "Close photo" }).tap();
  await expect(viewer).toHaveCount(0);
  expect(await measureCard(details, name)).toEqual(before);
  expect(requests).toEqual(["/api/places/place-1/photo"]);
  const gallery = details.locator("figure");
  const geometry = await gallery.evaluate((element) => {
    const frame = element.getBoundingClientRect();
    const card = element.closest(".gm-style-iw").getBoundingClientRect();
    const next = element.querySelector('[aria-label="Next photo"]');
    const facts = element.parentElement.querySelector("dl");
    return {
      insetDifference: Math.abs(
        frame.left - card.left - (card.right - frame.right)
      ),
      buttonBackground: getComputedStyle(next).backgroundColor,
      divider: getComputedStyle(facts).borderTopWidth,
    };
  });
  expect(geometry.insetDifference).toBeLessThanOrEqual(2);
  expect(geometry.buttonBackground).toBe("rgba(0, 0, 0, 0)");
  expect(geometry.divider).toBe("1px");
  const next = details.getByRole("button", { name: "Next photo" });
  const previous = details.getByRole("button", { name: "Previous photo" });
  if (hover) await next.press("ArrowLeft");
  else await previous.tap();
  await expect(details.getByText("5 / 5")).toBeVisible();
  await expect(expand).toBeVisible();
  await expand.click();
  await expect(viewer.getByText("Contributor 5")).toBeVisible();
  await viewer.getByRole("button", { name: "Close photo" }).click();
  await expect(credit).toHaveCount(0);
  await next.click();
  await expect(details.getByText("1 / 5")).toBeVisible();
  await expect(expand).toBeVisible();
  expect(requests).toEqual([
    "/api/places/place-1/photo",
    "/api/places/place-1/photo?index=4",
    "/api/places/place-1/photo",
  ]);
  expect(await measureCard(details, name)).toEqual(before);
  expect(
    await page.evaluate(() => sessionStorage.getItem("jaunt.tripState"))
  ).not.toContain("photo-fixture");
});

for (const outcome of ["empty", "quota", "image-error"]) {
  test(`added stop preserves details and dimensions for ${outcome}`, async ({
    page,
  }, testInfo) => {
    let release;
    const waitFor = new Promise((resolve) => {
      release = resolve;
    });
    await installStopPhotoApi(page, { outcome, waitFor });
    await seedPlannerWithDetour(page);
    await page.goto("/plan");
    if (testInfo.project.metadata.compact) await moveCompactSheetToPeek(page);
    await page.getByTitle("Paris Mountain, added stop").click();
    const details = page.getByLabel("Paris Mountain details");
    await expect(details.getByLabel("Loading place photo")).toBeVisible();
    const before = await measureCard(details, "Paris Mountain");
    release();
    await expect(details.getByText("No photo available")).toBeVisible();
    await expect(details.getByRole("img")).toHaveCount(0);
    await expect(details.getByText("4.7", { exact: true })).toBeVisible();
    await expect(details).toContainText("+ 18 min");
    expect(await measureCard(details, "Paris Mountain")).toEqual(before);
  });
}

test("compact planner resizes tools over its tappable map", async ({
  page,
}, testInfo) => {
  test.skip(!testInfo.project.metadata.compact, "Requires compact layout");

  await createPlannerRoute(page);
  await searchForDetours(page);
  const sheetHandle = page.getByRole("slider", {
    name: "Resize planning tools",
  });
  await expect(sheetHandle).toHaveAttribute("aria-valuetext", "mid position");
  await moveCompactSheetToPeek(page);
  await expect(
    page.getByRole("region", { name: "Jaunt route map" })
  ).toBeVisible();
  await expect(
    page.getByRole("complementary", { name: "Jaunt planning tools" })
  ).toBeAttached();

  await page.getByTitle("1. Paris Mountain").click();
  await expect(page.getByLabel("Paris Mountain details")).toBeVisible();
  await sheetHandle.click();
  await expect(sheetHandle).toHaveAttribute("aria-valuetext", "mid position");
  await expect(
    page.getByRole("complementary", { name: "Jaunt planning tools" })
  ).toBeVisible();
});
