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
});
