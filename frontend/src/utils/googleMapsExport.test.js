import {
  exportToGoogleMaps,
  generateGoogleMapsURL,
  getGoogleMapsExportError,
} from "./googleMapsExport";

describe("googleMapsExport", () => {
  describe("handoff validation", () => {
    it("allows nine detours but rejects ten without truncating the route", () => {
      const detours = Array.from({ length: 10 }, (_, index) => ({
        name: `Stop ${index}`,
      }));
      expect(
        getGoogleMapsExportError("Start", "End", detours.slice(0, 9))
      ).toBeNull();
      expect(getGoogleMapsExportError("Start", "End", detours)).toMatch(
        /up to 9 detours/
      );
    });

    it.each([
      ["", "End", []],
      ["Start", " ", []],
      [undefined, {}, []],
      ["Start", "End", [{}]],
    ])(
      "rejects incomplete locations: %p, %p, %p",
      (origin, destination, detours) => {
        expect(
          getGoogleMapsExportError(origin, destination, detours)
        ).toBeTruthy();
      }
    );

    it("enforces the encoded 2048-character URL boundary", () => {
      const baseLength = generateGoogleMapsURL("", "End").length;
      const origin = "A".repeat(2048 - baseLength);
      expect(generateGoogleMapsURL(origin, "End")).toHaveLength(2048);
      expect(getGoogleMapsExportError(origin, "End")).toBeNull();
      expect(getGoogleMapsExportError(`${origin}A`, "End")).toMatch(
        /link length limit/
      );
    });

    it("opens the same URL with no opener and rejects invalid handoffs", () => {
      const open = jest.spyOn(window, "open").mockImplementation(() => null);
      try {
        exportToGoogleMaps("Start", "End", [{ lat: 0, lng: 0 }]);
        expect(open).toHaveBeenCalledWith(
          generateGoogleMapsURL("Start", "End", [{ lat: 0, lng: 0 }]),
          "_blank",
          "noopener,noreferrer"
        );
        expect(() => exportToGoogleMaps("", "End")).toThrow(
          /start and destination/
        );
        expect(open).toHaveBeenCalledTimes(1);
      } finally {
        open.mockRestore();
      }
    });
  });

  describe("generateGoogleMapsURL", () => {
    it("should generate a basic URL with origin and destination", () => {
      const url = new URL(generateGoogleMapsURL("New York, NY", "Boston, MA"));
      expect(url.origin + url.pathname).toBe(
        "https://www.google.com/maps/dir/"
      );
      expect(Object.fromEntries(url.searchParams)).toEqual({
        api: "1",
        origin: "New York, NY",
        destination: "Boston, MA",
        travelmode: "driving",
      });
    });

    it("should include detours with coordinates", () => {
      const detours = [{ lat: 41.7658, lng: -72.6734, name: "Hartford, CT" }];
      const url = generateGoogleMapsURL("New York, NY", "Boston, MA", detours);
      expect(new URL(url).searchParams.get("waypoints")).toBe(
        "41.7658,-72.6734"
      );
    });

    it("should handle multiple detours", () => {
      const detours = [
        { lat: 41.7658, lng: -72.6734, name: "Hartford, CT" },
        { lat: 42.3601, lng: -71.0589, name: "Cambridge, MA" },
      ];
      const url = generateGoogleMapsURL("New York, NY", "Boston, MA", detours);
      expect(new URL(url).searchParams.get("waypoints")).toBe(
        "41.7658,-72.6734|42.3601,-71.0589"
      );
    });

    it("should fallback to name if coordinates are not available", () => {
      const detours = [{ name: "Hartford, CT" }];
      const url = generateGoogleMapsURL("New York, NY", "Boston, MA", detours);
      expect(new URL(url).searchParams.get("waypoints")).toBe("Hartford, CT");
    });

    it("should handle empty detour list", () => {
      const url = generateGoogleMapsURL("New York, NY", "Boston, MA", []);
      expect(new URL(url).searchParams.has("waypoints")).toBe(false);
    });

    it("should handle undefined detour list", () => {
      const url = generateGoogleMapsURL("New York, NY", "Boston, MA");
      expect(new URL(url).searchParams.has("waypoints")).toBe(false);
    });

    it("should skip detours without coordinates or name", () => {
      const detours = [
        { lat: 41.7658, lng: -72.6734, name: "Hartford, CT" },
        {}, // Empty detour object
        { lat: 42.3601, lng: -71.0589, name: "Cambridge, MA" },
      ];
      const url = generateGoogleMapsURL("New York, NY", "Boston, MA", detours);
      expect(new URL(url).searchParams.get("waypoints")).toBe(
        "41.7658,-72.6734|42.3601,-71.0589"
      );
    });

    it("supports endpoint objects and zero-valued coordinates", () => {
      const url = new URL(
        generateGoogleMapsURL({ address: "New York, NY" }, { lat: 0, lng: 0 }, [
          { lat: 0, lng: 12 },
          { lat: 45, lng: 0 },
        ])
      );
      expect(url.searchParams.get("origin")).toBe("New York, NY");
      expect(url.searchParams.get("destination")).toBe("0,0");
      expect(url.searchParams.get("waypoints")).toBe("0,12|45,0");
    });

    it("encodes reserved characters without adding URL parameters", () => {
      const url = new URL(
        generateGoogleMapsURL(" A & B / Station ", "C?travelmode=walking#end", [
          { name: "D & E" },
        ])
      );
      expect(url.searchParams.get("origin")).toBe("A & B / Station");
      expect(url.searchParams.get("destination")).toBe(
        "C?travelmode=walking#end"
      );
      expect(url.searchParams.get("travelmode")).toBe("driving");
      expect(url.searchParams.get("waypoints")).toBe("D & E");
      expect(url.hash).toBe("");
    });
  });

  describe("place IDs", () => {
    const params = (...args) =>
      Object.fromEntries(new URL(generateGoogleMapsURL(...args)).searchParams);

    it("pairs every ID with its place name when all stops have IDs", () => {
      expect(
        params(
          { address: "Atlanta, GA", placeId: "origin-id" },
          { address: "Charlotte, NC", placeId: "destination-id" },
          [
            { name: "A", lat: 34.1, lng: -82, placeId: "a-id" },
            { name: "B", lat: 34.2, lng: -82, placeId: "b-id" },
          ]
        )
      ).toEqual({
        api: "1",
        origin: "Atlanta, GA",
        origin_place_id: "origin-id",
        destination: "Charlotte, NC",
        destination_place_id: "destination-id",
        travelmode: "driving",
        waypoints: "A|B",
        waypoint_place_ids: "a-id|b-id",
      });
    });

    it("keeps the coordinate/address URL unchanged when no IDs exist", () => {
      const detours = [{ name: "A", lat: 34.1, lng: -82 }];
      expect(
        generateGoogleMapsURL(
          { address: "Atlanta, GA" },
          { address: "Charlotte, NC", placeId: "  " },
          detours
        )
      ).toBe(generateGoogleMapsURL("Atlanta, GA", "Charlotte, NC", detours));
    });

    it("omits waypoint IDs for mixed detours while keeping every stop in order", () => {
      const result = params(
        { address: "Atlanta, GA", placeId: "origin-id" },
        "Charlotte, NC",
        [
          { name: "A", lat: 34.1, lng: -82, placeId: "a-id" },
          { name: "B", lat: 34.2, lng: -82 },
          { name: "C", lat: 34.3, lng: -82, placeId: "c-id" },
        ]
      );
      expect(result).toMatchObject({
        origin_place_id: "origin-id",
        waypoints: "34.1,-82|34.2,-82|34.3,-82",
      });
      expect(result).not.toHaveProperty("destination_place_id");
      expect(result).not.toHaveProperty("waypoint_place_ids");
    });

    it("falls back to coordinates when a separator could misalign the lists", () => {
      const result = params("Start", "End", [
        { name: "A | B", lat: 1, lng: 2, placeId: "a-id" },
        { name: "C", lat: 3, lng: 4, placeId: "c-id" },
      ]);
      expect(result.waypoints).toBe("1,2|3,4");
      expect(result).not.toHaveProperty("waypoint_place_ids");
    });

    it("uses coordinates for ID'd stops without a name", () => {
      const result = params("Start", "End", [
        { lat: 1, lng: 2, placeId: "a-id" },
      ]);
      expect(result.waypoints).toBe("1,2");
      expect(result).not.toHaveProperty("waypoint_place_ids");
    });

    it("never sends an endpoint ID without its location value", () => {
      expect(params({ placeId: "origin-id" }, "End")).not.toHaveProperty(
        "origin_place_id"
      );
    });

    it("counts place IDs toward the encoded URL length limit", () => {
      const detours = [
        { name: "1,2", lat: 1, lng: 2, placeId: "x".repeat(40) },
      ];
      const withoutIds = generateGoogleMapsURL("", "End", [{ lat: 1, lng: 2 }]);
      const origin = "A".repeat(2048 - withoutIds.length);
      expect(
        getGoogleMapsExportError(origin, "End", [{ lat: 1, lng: 2 }])
      ).toBeNull();
      expect(getGoogleMapsExportError(origin, "End", detours)).toMatch(
        /link length limit/
      );
    });
  });
});
