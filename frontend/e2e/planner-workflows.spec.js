const { test, expect } = require("@playwright/test");
const {
  createPlannerRoute,
  installAnonymousAuth,
  installPlannerApi,
  moveCompactSheetToPeek,
  readGoogleMapsQr,
  searchForDetours,
  seedPlannerWithDetour,
} = require("./support/plannerFixtures");

test.beforeEach(async ({ page }) => {
  await installAnonymousAuth(page);
  await installPlannerApi(page);
});

test("planner initializes a route", async ({ page }) => {
  await createPlannerRoute(page);

  await expect(page.getByRole("region", { name: "Itinerary" })).toContainText(
    "Atlanta, GA"
  );
  await expect(page.getByTitle("Jaunt start")).toHaveCount(1);
  await expect(page.getByTitle("Jaunt destination")).toHaveCount(1);
  await expect(page.getByText("Not saved")).toBeVisible();

  const jauntName = page.getByRole("textbox", { name: "Jaunt name" });
  await expect(jauntName).toHaveAttribute(
    "placeholder",
    "Atlanta, GA to Charlotte, NC"
  );
  await jauntName.fill("Carolinas weekend");
  await expect(jauntName).toHaveValue("Carolinas weekend");
  await expect(page.getByRole("tab", { name: "Discover" })).toBeEnabled();
});

test("planner discovers and adds a detour from results", async ({ page }) => {
  await createPlannerRoute(page);
  await searchForDetours(page);

  await expect(page.getByRole("heading", { name: "2 places" })).toBeVisible();
  await expect(page.getByRole("listitem")).toHaveCount(2);
  await page.getByRole("button", { name: "Select Paris Mountain" }).click();
  await page.getByRole("button", { name: "Add", exact: true }).click();

  await expect(
    page.getByRole("button", { name: "Dismiss added detour notification" })
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: /places?$/ })).toHaveCount(0);
  await page.getByRole("tab", { name: "Build" }).click();
  await expect(page.getByRole("region", { name: "Itinerary" })).toContainText(
    "Paris Mountain"
  );
  await expect(page.getByRole("region", { name: "Itinerary" })).toContainText(
    "Adds 18 min"
  );
});

test("planner removes a detour and restores it with Undo", async ({
  page,
}, testInfo) => {
  await seedPlannerWithDetour(page);
  await page.goto("/plan", { waitUntil: "domcontentloaded" });

  if (testInfo.project.metadata.compact) {
    await moveCompactSheetToPeek(page);
  }

  await page.getByTitle("Paris Mountain, added stop").click();
  await page
    .getByRole("button", { name: "Actions for Paris Mountain" })
    .click();
  await page.getByRole("menuitem", { name: "Remove detour" }).click();

  await expect(
    page.getByRole("button", { name: "Dismiss removal notification" })
  ).toBeVisible();
  await expect(page.getByTitle("Paris Mountain, added stop")).toHaveCount(0);
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(page.getByTitle("Paris Mountain, added stop")).toHaveCount(1);

  await expect(page.getByRole("region", { name: "Itinerary" })).toContainText(
    "Paris Mountain"
  );
});

test("planner QR handoff preserves stops and fits desktop and compact layouts", async ({
  page,
}, testInfo) => {
  const detourList = Array.from({ length: 4 }, (_, index) => ({
    name: `Stop ${index + 1}`,
    placeId: `place-${index + 1}`,
    lat: 34 + index / 10,
    lng: -82,
  }));
  await seedPlannerWithDetour(page, { detourList });
  await page.addInitScript(() => {
    window.open = (url) => {
      window.mapsExportURL = url;
      return null;
    };
  });
  await page.goto("/plan", { waitUntil: "domcontentloaded" });
  await page.getByRole("tab", { name: "Export" }).click();
  const warning = page.getByRole("button", { name: "Google Maps stop limits" });
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  if (testInfo.project.metadata.supportsHover) {
    await warning.hover();
  } else {
    await warning.tap();
  }
  await expect(page.getByRole("tooltip")).toContainText(
    "only 3 in mobile browsers"
  );
  await page.getByRole("button", { name: "Open in Google Maps" }).focus();
  await page.mouse.move(0, 0);
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  if (testInfo.project.metadata.supportsKeyboard) {
    await warning.focus();
    await expect(page.getByRole("tooltip")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("tooltip")).toHaveCount(0);
  }
  await page.getByRole("button", { name: "Open in Google Maps" }).click();
  const directURL = await page.evaluate(() => window.mapsExportURL);
  const warningBounds = await warning.boundingBox();
  const providerTitle = await page
    .getByRole("article", { name: "Google Maps" })
    .getByText("Google Maps", { exact: true })
    .boundingBox();
  const description = await page
    .getByText("Your start, destination, and detours in itinerary order.")
    .boundingBox();
  const warningCenter = warningBounds.y + warningBounds.height / 2;
  expect(warningCenter).toBeGreaterThanOrEqual(providerTitle.y);
  expect(warningCenter).toBeLessThanOrEqual(description.y + description.height);
  expect(warningBounds.x).toBeGreaterThanOrEqual(
    description.x + description.width
  );
  expect(new URL(directURL).searchParams.get("waypoints")).toBe(
    detourList.map((detour) => detour.name).join("|")
  );
  await testInfo.attach("maps-handoff-panel", {
    body: await page.screenshot(),
    contentType: "image/png",
  });
  const trigger = page.getByRole("button", {
    name: "Take your Jaunt with you",
  });
  if (testInfo.project.metadata.compact) {
    await expect(trigger).toHaveCount(0);
    await expect(
      page.getByRole("dialog", { name: "Take your Jaunt with you" })
    ).toHaveCount(0);
    return;
  }
  await trigger.click();

  const dialog = page.getByRole("dialog", { name: "Take your Jaunt with you" });
  await expect(dialog).toBeVisible();
  await expect(
    dialog.getByRole("button", { name: "Google Maps stop limits" })
  ).toHaveCount(0);
  await expect(dialog).not.toContainText("only 3 in mobile browsers");
  await expect(dialog).not.toContainText("Anyone with this");
  const expectCenteredTitle = async () => {
    const textCenter = await dialog
      .getByRole("heading", { name: "Take your Jaunt with you" })
      .evaluate((element) => {
        const range = element.ownerDocument.createRange();
        range.selectNodeContents(element);
        const bounds = range.getBoundingClientRect();
        return bounds.x + bounds.width / 2;
      });
    const qrBounds = await dialog
      .getByRole("img", { name: "Google Maps route QR code" })
      .boundingBox();
    expect(
      Math.abs(textCenter - (qrBounds.x + qrBounds.width / 2))
    ).toBeLessThan(1);
  };
  await expectCenteredTitle();
  await expect(page.getByRole("tooltip")).toHaveCount(0);
  const decodedURL = await readGoogleMapsQr(page);
  expect(decodedURL).toBe(directURL);
  const url = new URL(decodedURL);
  expect(url.origin + url.pathname).toBe("https://www.google.com/maps/dir/");
  expect(Object.fromEntries(url.searchParams)).toEqual({
    api: "1",
    origin: "Atlanta, GA",
    destination: "Charlotte, NC",
    travelmode: "driving",
    waypoints: detourList.map((detour) => detour.name).join("|"),
    waypoint_place_ids: detourList.map((detour) => detour.placeId).join("|"),
  });
  await expect(
    dialog.getByRole("link", { name: "Open in Google Maps" })
  ).toHaveAttribute("href", decodedURL);
  await testInfo.attach("qr-handoff", {
    body: await page.screenshot(),
    contentType: "image/png",
  });

  await page.setViewportSize({ width: 1024, height: 768 });
  await expect(dialog).toBeVisible();
  await expectCenteredTitle();
  expect(await readGoogleMapsQr(page)).toBe(decodedURL);
  for (const viewport of [
    { width: 768, height: 1024 },
    { width: 390, height: 844 },
    { width: 320, height: 568 },
    { width: 667, height: 375 },
    { width: 844, height: 390 },
  ]) {
    await page.setViewportSize(viewport);
    await expect(dialog).toHaveCount(0);
    await expect(trigger).toHaveCount(0);
    await expect(
      page.getByRole("button", { name: "Open in Google Maps" })
    ).toBeEnabled();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth
      )
    ).toBe(true);
    await testInfo.attach(`qr-handoff-${viewport.width}`, {
      body: await page.screenshot(),
      contentType: "image/png",
    });
  }
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(trigger).toBeVisible();
  await expect(dialog).toHaveCount(0);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "200%";
  });
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth
    )
  ).toBe(true);
  await page.evaluate(() => {
    document.documentElement.style.fontSize = "";
  });
  await trigger.click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(trigger).toBeFocused();
  await expect(dialog).toHaveCount(0);
});

test("planner QR handoff blocks routes over the Maps stop limit", async ({
  page,
}, testInfo) => {
  await seedPlannerWithDetour(page, {
    detourList: Array.from({ length: 10 }, (_, index) => ({
      name: `Stop ${index + 1}`,
      placeId: `place-${index + 1}`,
      lat: 34 + index / 10,
      lng: -82,
    })),
  });
  await page.goto("/plan", { waitUntil: "domcontentloaded" });
  await page.getByRole("tab", { name: "Export" }).click();
  await expect(
    page.getByText(/Google Maps supports up to 9 detours per link/)
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Open in Google Maps" })
  ).toBeDisabled();
  const qrButton = page.getByRole("button", {
    name: "Take your Jaunt with you",
  });
  if (testInfo.project.metadata.compact) {
    await expect(qrButton).toHaveCount(0);
  } else {
    await expect(qrButton).toBeDisabled();
  }
  await expect(
    page.getByRole("img", { name: "Google Maps route QR code" })
  ).toHaveCount(0);
});
test("planner handoff keeps mixed place IDs aligned in direct and QR URLs", async ({
  page,
}, testInfo) => {
  await seedPlannerWithDetour(page, {
    originPlaceId: "origin-place",
    detourList: [
      { name: "Stop 1", placeId: "place-1", lat: 34.1, lng: -82 },
      { name: "Stop 2", lat: 34.2, lng: -82 },
    ],
  });
  await page.addInitScript(() => {
    window.open = (url) => {
      window.mapsExportURL = url;
      return null;
    };
  });
  await page.goto("/plan", { waitUntil: "domcontentloaded" });
  await page.getByRole("tab", { name: "Export" }).click();
  await page.getByRole("button", { name: "Open in Google Maps" }).click();
  const directURL = await page.evaluate(() => window.mapsExportURL);
  expect(Object.fromEntries(new URL(directURL).searchParams)).toEqual({
    api: "1",
    origin: "Atlanta, GA",
    origin_place_id: "origin-place",
    destination: "Charlotte, NC",
    travelmode: "driving",
    waypoints: "34.1,-82|34.2,-82",
  });
  if (testInfo.project.metadata.compact) return;

  await page.getByRole("button", { name: "Take your Jaunt with you" }).click();
  expect(await readGoogleMapsQr(page)).toBe(directURL);
});
