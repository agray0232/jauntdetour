const { test, expect } = require("@playwright/test");
const {
  installAuthorizedAuth,
  installSavedJauntApi,
  readGoogleMapsQr,
} = require("./support/plannerFixtures");

test.beforeEach(async ({ page }) => {
  await installAuthorizedAuth(page);
  await installSavedJauntApi(page);
});

test("saved Jaunt renders its endpoint markers", async ({ page }) => {
  await page.goto("/trips/trip-1", { waitUntil: "domcontentloaded" });

  await expect(
    page.getByRole("heading", { name: "Carolinas weekend" })
  ).toBeVisible();
  await expect(page.getByTitle("Jaunt start")).toHaveCount(1);
  await expect(page.getByTitle("Jaunt destination")).toHaveCount(1);
});

test("saved Jaunt QR handoff contains the saved itinerary", async ({
  page,
}, testInfo) => {
  await page.goto("/trips/trip-1", { waitUntil: "domcontentloaded" });
  if (testInfo.project.metadata.compact) {
    await expect(
      page.getByRole("button", { name: "Take your Jaunt with you" })
    ).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Open in Google Maps" })
    ).toBeEnabled();
    return;
  }
  await page.getByRole("button", { name: "Take your Jaunt with you" }).click();
  const dialog = page.getByRole("dialog", { name: "Take your Jaunt with you" });
  await expect(dialog).toBeVisible();
  await expect(dialog).not.toContainText("Anyone with this");
  const decodedURL = await readGoogleMapsQr(page);
  expect(decodedURL).not.toBeNull();
  // The destination was saved without a place ID, so only the origin and
  // detour carry IDs.
  expect(Object.fromEntries(new URL(decodedURL).searchParams)).toEqual({
    api: "1",
    origin: "Atlanta, GA",
    origin_place_id: "origin-place",
    destination: "Charlotte, NC",
    travelmode: "driving",
    waypoints: "Paris Mountain",
    waypoint_place_ids: "place-1",
  });
  await dialog.getByRole("button", { name: "Close" }).click();
  await expect(dialog).toHaveCount(0);
});

test("saved Jaunt selects an added marker to show details", async ({
  page,
}, testInfo) => {
  await page.goto("/trips/trip-1", { waitUntil: "domcontentloaded" });
  const marker = page.getByTitle("Paris Mountain, added stop");
  if (testInfo.project.metadata.compact) await marker.tap();
  else await marker.click();

  const details = page.getByLabel("Paris Mountain details");
  await expect(details).toContainText("Hike");
  await expect(details.getByText("Rating")).toBeVisible();
  await expect(details.getByText("4.7", { exact: true })).toBeVisible();
  await expect(details).toContainText("+ 18 min");
  await expect(
    details.getByRole("img", { name: "Paris Mountain" })
  ).toBeVisible();
  await expect(
    details.getByRole("link", { name: "Avery Traveler" })
  ).toHaveCount(0);
  await details.getByRole("button", { name: "Next photo" }).click();
  await expect(details.getByText("2 / 5")).toBeVisible();
  await details.getByRole("button", { name: /enlarge photo/i }).click();
  await expect(
    page
      .getByRole("dialog", { name: "Paris Mountain", exact: true })
      .getByText("Contributor 2")
  ).toBeVisible();
});
