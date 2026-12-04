import React from "react";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import MapContainer from "./MapContainer";
import { getPlacePhoto } from "../scripts/PlacePhotoRequester";

jest.mock("../scripts/PlacePhotoRequester");

const mockMapProps = jest.fn();
const mockInfoWindowProps = jest.fn();
const mockPinProps = jest.fn();
const mockUseMap = jest.fn();
const mockMapsLibrary = {};

jest.mock("@vis.gl/react-google-maps", () => {
  const React = require("react");

  function MockInfoWindow({
    ariaLabel,
    children,
    className,
    headerContent,
    onClose,
    pixelOffset,
    shouldFocus,
  }) {
    mockInfoWindowProps({
      ariaLabel,
      className,
      pixelOffset,
      shouldFocus,
    });
    const onCloseRef = React.useRef(onClose);
    onCloseRef.current = onClose;
    React.useEffect(() => () => onCloseRef.current(), []);

    return (
      <section
        aria-label={ariaLabel}
        data-should-focus={`${shouldFocus}`}
        role="dialog"
      >
        <header>{headerContent}</header>
        {children}
        <button onClick={onClose}>Close details</button>
      </section>
    );
  }

  return {
    AdvancedMarker: React.forwardRef(function MockAdvancedMarker(
      {
        children,
        onClick,
        onKeyDown,
        onMouseEnter,
        onMouseLeave,
        position,
        title,
      },
      ref
    ) {
      return (
        <div
          ref={ref}
          aria-label={title || undefined}
          data-testid={title ? `marker-${title}` : undefined}
          data-position={
            position ? `${position.lat},${position.lng}` : undefined
          }
          onClick={onClick}
          onKeyDown={onKeyDown}
          onMouseEnter={onMouseEnter}
          onMouseLeave={onMouseLeave}
          role={title ? "button" : undefined}
        >
          {children}
        </div>
      );
    }),
    APIProvider: ({ children }) => <>{children}</>,
    InfoWindow: MockInfoWindow,
    Map: React.forwardRef(function MockMap({ children, ...props }, ref) {
      mockMapProps(props);
      return <div ref={ref}>{children}</div>;
    }),
    Pin: (props) => {
      mockPinProps(props);
      return null;
    },
    useMap: () => mockUseMap(),
    useAdvancedMarkerRef: () => {
      const [marker, setMarker] = React.useState(null);
      return [setMarker, marker];
    },
    useMapsLibrary: () => mockMapsLibrary,
  };
});

function createProps(overrides = {}) {
  return {
    route: null,
    showRoute: false,
    detourSearchLocation: 50,
    detourSearchRadius: 20000,
    showDetourSearchPoint: false,
    detourOptions: [],
    detourHighlight: [],
    detourList: [],
    onRemoveDetour: jest.fn(),
    onDetourHover: jest.fn(),
    setDetourHighlight: jest.fn(),
    ...overrides,
  };
}

describe("MapContainer", () => {
  beforeEach(() => {
    getPlacePhoto.mockImplementation(() => new Promise(() => {}));
    mockMapProps.mockClear();
    mockInfoWindowProps.mockClear();
    mockPinProps.mockClear();
    mockUseMap.mockReturnValue(null);
  });

  test("starts over the contiguous United States with constrained navigation", () => {
    render(<MapContainer {...createProps()} />);

    expect(mockMapProps).toHaveBeenCalledWith(
      expect.objectContaining({
        cameraControl: true,
        defaultBounds: {
          north: 49.384358,
          south: 24.396308,
          east: -66.93457,
          west: -124.848974,
          padding: 24,
        },
        mapTypeControl: true,
        minZoom: 4,
        restriction: {
          latLngBounds: {
            north: 85.051129,
            south: -85.051129,
            east: 180,
            west: -180,
          },
          strictBounds: true,
        },
        zoomControl: true,
      })
    );
  });

  test("forwards touch gesture and compact control options", () => {
    render(
      <MapContainer
        {...createProps({
          cameraControl: false,
          mapGestureHandling: "greedy",
          mapTypeControl: false,
          zoomControl: false,
        })}
      />
    );

    expect(mockMapProps).toHaveBeenCalledWith(
      expect.objectContaining({
        cameraControl: false,
        gestureHandling: "greedy",
        mapTypeControl: false,
        zoomControl: false,
      })
    );
  });

  test("fits the map to a newly loaded route", () => {
    jest.useFakeTimers();

    const extend = jest.fn();
    const fitBounds = jest.fn();
    mockUseMap.mockReturnValue({
      fitBounds,
      getDiv: () => document.createElement("div"),
    });
    window.google = {
      maps: {
        LatLng: jest.fn(function LatLng(lat, lng) {
          this.lat = lat;
          this.lng = lng;
        }),
        LatLngBounds: jest.fn(() => ({ extend })),
      },
    };

    render(
      <MapContainer
        {...createProps({
          route: {
            bounds: {
              northeast: { lat: 49.1, lng: -66.9 },
              southwest: { lat: 24.4, lng: -124.8 },
            },
          },
        })}
      />
    );

    act(() => {
      jest.advanceTimersByTime(100);
    });

    expect(extend).toHaveBeenCalledTimes(2);
    expect(fitBounds).toHaveBeenCalledTimes(1);

    delete window.google;
    jest.useRealTimers();
  });

  test("shows itinerary-consistent endpoints from a live multi-leg route", () => {
    jest.useFakeTimers();
    render(
      <MapContainer
        {...createProps({
          showRoute: true,
          route: {
            legs: [
              {
                start_address: "Atlanta, GA",
                start_location: { lat: 0, lng: -84.388 },
                end_location: { lat: 34.9, lng: -82.4 },
              },
              {
                end_address: "Charlotte, NC",
                start_location: { lat: 34.9, lng: -82.4 },
                end_location: { lat: 35.2271, lng: 0 },
              },
            ],
          },
        })}
      />
    );

    expect(screen.getByTestId("marker-Jaunt start")).toHaveAttribute(
      "data-position",
      "0,-84.388"
    );
    expect(screen.getByTestId("marker-Jaunt destination")).toHaveAttribute(
      "data-position",
      "35.2271,0"
    );
    expect(mockPinProps).toHaveBeenNthCalledWith(
      1,
      expect.objectContaining({
        background: "#14282f",
        borderColor: "#ffffff",
        glyphColor: "#ffffff",
        scale: 1.1,
      })
    );
    expect(mockPinProps).toHaveBeenNthCalledWith(
      2,
      expect.objectContaining({
        background: "#14282f",
        borderColor: "#ffffff",
        glyphColor: "#ffffff",
        scale: 1.1,
      })
    );

    const startMarker = screen.getByRole("button", { name: "Jaunt start" });
    const destinationMarker = screen.getByRole("button", {
      name: "Jaunt destination",
    });

    fireEvent.mouseEnter(startMarker);
    expect(
      screen.getByRole("dialog", { name: "Start details" })
    ).toHaveAttribute("data-should-focus", "false");
    expect(mockInfoWindowProps).toHaveBeenLastCalledWith(
      expect.objectContaining({
        className: "jaunt-marker-details--hovered",
        pixelOffset: [0, -46],
      })
    );
    expect(
      screen.getByRole("button", { name: "Close details" })
    ).toBeInTheDocument();
    expect(
      mockPinProps.mock.calls.some(([pinProps]) => pinProps.scale === 1.25)
    ).toBe(true);
    expect(
      mockPinProps.mock.calls.some(
        ([pinProps]) =>
          pinProps.borderColor === "#ffffff" && pinProps.scale === 1.25
      )
    ).toBe(true);
    fireEvent.mouseLeave(startMarker);
    act(() => jest.advanceTimersByTime(450));
    expect(
      screen.queryByRole("dialog", { name: "Start details" })
    ).not.toBeInTheDocument();

    fireEvent.click(startMarker);
    expect(
      mockPinProps.mock.calls.some(([pinProps]) => pinProps.scale === 1.25)
    ).toBe(true);
    expect(
      mockPinProps.mock.calls.some(
        ([pinProps]) =>
          pinProps.borderColor === "#12664f" && pinProps.scale === 1.25
      )
    ).toBe(true);
    expect(
      screen.getByRole("dialog", { name: "Start details" })
    ).toHaveTextContent("Atlanta, GA");
    expect(mockInfoWindowProps).toHaveBeenLastCalledWith(
      expect.objectContaining({
        className: "jaunt-marker-details--selected",
      })
    );
    expect(
      screen.getByRole("button", { name: "Close details" })
    ).toBeInTheDocument();

    fireEvent.mouseEnter(destinationMarker);
    expect(
      screen.getByRole("dialog", { name: "Start details" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("dialog", { name: "Destination details" })
    ).toBeInTheDocument();
    expect(screen.getAllByRole("dialog")).toHaveLength(2);
    fireEvent.mouseLeave(destinationMarker);
    act(() => jest.advanceTimersByTime(450));
    expect(
      screen.getByRole("dialog", { name: "Start details" })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("dialog", { name: "Destination details" })
    ).not.toBeInTheDocument();

    fireEvent.click(destinationMarker);
    expect(
      screen.queryByRole("dialog", { name: "Start details" })
    ).not.toBeInTheDocument();
    expect(
      screen.getByRole("dialog", { name: "Destination details" })
    ).toHaveTextContent("Charlotte, NC");

    fireEvent.mouseEnter(destinationMarker);
    fireEvent.keyDown(document, { key: "Escape" });
    expect(
      screen.queryByRole("dialog", { name: "Destination details" })
    ).not.toBeInTheDocument();

    fireEvent.click(destinationMarker);
    act(() => mockMapProps.mock.lastCall[0].onClick());
    expect(
      screen.queryByRole("dialog", { name: "Destination details" })
    ).not.toBeInTheDocument();
    jest.useRealTimers();
  });

  test("falls back to persisted endpoints when saved routes have no legs", () => {
    render(
      <MapContainer
        {...createProps({
          showRoute: true,
          route: { overview_polyline: { complete_overview: [] } },
          origin: { lat: 33.749, lng: -84.388 },
          destination: { lat: 35.2271, lng: -80.8431 },
        })}
      />
    );

    expect(screen.getByTestId("marker-Jaunt start")).toHaveAttribute(
      "data-position",
      "33.749,-84.388"
    );
    expect(screen.getByTestId("marker-Jaunt destination")).toHaveAttribute(
      "data-position",
      "35.2271,-80.8431"
    );
  });

  test("prefers live endpoints and updates them after route recalculation", () => {
    const fallbackProps = {
      origin: { lat: 1, lng: 2 },
      destination: { lat: 3, lng: 4 },
    };
    const { rerender } = render(
      <MapContainer
        {...createProps({
          ...fallbackProps,
          showRoute: true,
          route: {
            legs: [
              {
                start_location: { lat: 10, lng: 20 },
                end_location: { lat: 30, lng: 40 },
              },
            ],
          },
        })}
      />
    );

    expect(screen.getByTestId("marker-Jaunt start")).toHaveAttribute(
      "data-position",
      "10,20"
    );

    rerender(
      <MapContainer
        {...createProps({
          ...fallbackProps,
          showRoute: true,
          route: {
            legs: [
              {
                start_location: { lat: 50, lng: 60 },
                end_location: { lat: 70, lng: 80 },
              },
            ],
          },
        })}
      />
    );

    expect(screen.getByTestId("marker-Jaunt start")).toHaveAttribute(
      "data-position",
      "50,60"
    );
    expect(screen.getByTestId("marker-Jaunt destination")).toHaveAttribute(
      "data-position",
      "70,80"
    );
  });

  test("uses a valid persisted endpoint when a route leg endpoint is invalid", () => {
    render(
      <MapContainer
        {...createProps({
          showRoute: true,
          route: {
            legs: [
              {
                start_location: { lat: null, lng: -84.388 },
                end_location: { lat: 35.2271, lng: -80.8431 },
              },
            ],
          },
          origin: { lat: 33.749, lng: -84.388 },
        })}
      />
    );

    expect(screen.getByTestId("marker-Jaunt start")).toHaveAttribute(
      "data-position",
      "33.749,-84.388"
    );
  });

  test("hides endpoints with the route and ignores unusable coordinates", () => {
    const { rerender } = render(
      <MapContainer
        {...createProps({
          showRoute: false,
          origin: { lat: 33.749, lng: -84.388 },
          destination: { lat: 35.2271, lng: -80.8431 },
        })}
      />
    );

    expect(screen.queryByTestId("marker-Jaunt start")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("marker-Jaunt destination")
    ).not.toBeInTheDocument();

    rerender(
      <MapContainer
        {...createProps({
          showRoute: true,
          origin: { lat: Number.NaN, lng: -84.388 },
          destination: { lat: 35.2271 },
        })}
      />
    );

    expect(screen.queryByTestId("marker-Jaunt start")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("marker-Jaunt destination")
    ).not.toBeInTheDocument();
  });

  test("hides endpoints whose coordinates fall outside the map bounds", () => {
    render(
      <MapContainer
        {...createProps({
          showRoute: true,
          origin: { lat: 999, lng: 181 },
          destination: { lat: -90, lng: -200 },
        })}
      />
    );

    expect(screen.queryByTestId("marker-Jaunt start")).not.toBeInTheDocument();
    expect(
      screen.queryByTestId("marker-Jaunt destination")
    ).not.toBeInTheDocument();
  });

  test("anchors added detours with category icons in stop-colored pins", () => {
    jest.useFakeTimers();
    const props = createProps({
      detourList: [
        {
          name: "Paris Mountain",
          placeId: "place-1",
          type: "Hike",
          rating: 4.7,
          addedTime: 18,
          lat: 34.9,
          lng: -82.4,
        },
      ],
    });
    const { rerender } = render(<MapContainer {...props} />);

    expect(
      screen.getByTestId("marker-Paris Mountain, added stop")
    ).toHaveAttribute("data-position", "34.9,-82.4");
    expect(mockPinProps).toHaveBeenLastCalledWith(
      expect.objectContaining({
        background: "#b84a18",
        borderColor: "#ffffff",
        glyphColor: "#ffffff",
        scale: 1.1,
      })
    );

    const detourMarker = screen.getByRole("button", {
      name: "Paris Mountain, added stop",
    });
    fireEvent.mouseEnter(detourMarker);
    expect(
      screen.getByRole("dialog", { name: "Paris Mountain details" })
    ).toHaveAttribute("data-should-focus", "false");
    expect(mockInfoWindowProps).toHaveBeenLastCalledWith(
      expect.objectContaining({
        className: "jaunt-marker-details--hovered",
        pixelOffset: [0, -46],
      })
    );
    fireEvent.mouseLeave(detourMarker);
    act(() => jest.advanceTimersByTime(450));
    expect(
      screen.queryByRole("dialog", { name: "Paris Mountain details" })
    ).not.toBeInTheDocument();

    fireEvent.click(detourMarker);
    const details = screen.getByRole("dialog", {
      name: "Paris Mountain details",
    });
    expect(screen.getByText("Paris Mountain")).toBeInTheDocument();
    expect(details).toHaveTextContent("Hike");
    expect(within(details).getByText("Rating")).toBeVisible();
    expect(within(details).getByText("4.7")).toBeVisible();
    expect(details).toHaveTextContent("+ 18 min");
    fireEvent.click(
      screen.getByRole("button", { name: "Actions for Paris Mountain" })
    );
    fireEvent.click(screen.getByRole("menuitem", { name: "Remove detour" }));
    expect(props.onRemoveDetour).toHaveBeenCalledWith(0);
    fireEvent.click(screen.getByRole("button", { name: "Close details" }));
    expect(details).not.toBeInTheDocument();

    fireEvent.click(detourMarker);
    rerender(<MapContainer {...props} detourList={[]} />);
    expect(
      screen.queryByRole("dialog", { name: "Paris Mountain details" })
    ).not.toBeInTheDocument();
    jest.useRealTimers();
  });

  test("keeps detour actions and one photo request when a hover becomes selected", () => {
    const props = createProps({
      detourList: [
        {
          name: "Paris Mountain",
          placeId: "place-1",
          type: "Hike",
          lat: 34.9,
          lng: -82.4,
        },
      ],
    });
    render(<MapContainer {...props} />);
    const marker = screen.getByRole("button", {
      name: "Paris Mountain, added stop",
    });

    fireEvent.mouseEnter(marker);
    expect(
      screen.getByRole("button", { name: "Actions for Paris Mountain" })
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Loading place photo")).toBeInTheDocument();
    expect(getPlacePhoto).toHaveBeenCalledTimes(1);

    fireEvent.mouseLeave(marker);
    fireEvent.click(marker);
    expect(getPlacePhoto).toHaveBeenCalledTimes(1);
    expect(
      screen.getByRole("button", { name: "Actions for Paris Mountain" })
    ).toBeInTheDocument();
  });

  describe("added-stop photos", () => {
    const stop = {
      name: "Paris Mountain",
      placeId: "one",
      type: "Hike",
      rating: 4.7,
      addedTime: 18,
      lat: 34.9,
      lng: -82.4,
    };
    const photo = {
      imageUrl: "https://example.org/photo",
      googleMapsUri: "https://maps.google.com/photo",
      authorAttributions: [
        { displayName: "Maya", uri: "https://maps.google.com/maya" },
        { displayName: "Avery" },
      ],
    };
    const marker = (name = stop.name) =>
      screen.getByRole("button", { name: `${name}, added stop` });

    test("loads only for visible eligible stops and discards a late result", async () => {
      let resolveFirst;
      getPlacePhoto.mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          })
      );
      const { rerender } = render(
        <MapContainer
          {...createProps({
            detourList: [
              stop,
              { ...stop, name: "Falls", placeId: "two" },
              { ...stop, name: "Legacy", placeId: null, id: "local" },
            ],
          })}
        />
      );
      expect(getPlacePhoto).not.toHaveBeenCalled();
      fireEvent.mouseEnter(marker("Legacy"));
      expect(screen.getByText("No photo available")).toBeVisible();
      expect(getPlacePhoto).not.toHaveBeenCalled();
      fireEvent.click(marker());
      const signal = getPlacePhoto.mock.calls[0][1];
      fireEvent.mouseEnter(marker("Falls"));
      expect(screen.getAllByLabelText("Loading place photo")).toHaveLength(2);
      expect(getPlacePhoto.mock.calls.map(([id]) => id)).toEqual([
        "one",
        "two",
      ]);
      rerender(
        <MapContainer
          {...createProps({
            detourList: [{ ...stop, name: "Falls", placeId: "two" }],
          })}
        />
      );
      expect(signal.aborted).toBe(true);
      await act(async () => resolveFirst({ photo, total: 1 }));
      expect(screen.queryByAltText(stop.name)).not.toBeInTheDocument();
      expect(
        screen.getByRole("dialog", { name: "Falls details" })
      ).toBeVisible();
    });

    test("reveals the image and all credits together, without reloading on selection", async () => {
      getPlacePhoto.mockResolvedValue({ photo, total: 1 });
      render(<MapContainer {...createProps({ detourList: [stop] })} />);
      fireEvent.mouseEnter(marker());
      const image = await screen.findByAltText(stop.name);
      expect(image).not.toBeVisible();
      expect(screen.queryByText("Maya")).not.toBeInTheDocument();
      fireEvent.load(image);
      expect(image).toBeVisible();
      expect(screen.queryByRole("button", { name: "Next photo" })).toBeNull();
      expect(screen.queryByText("Maya")).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("button", { name: /enlarge photo/i }));
      expect(screen.getByRole("link", { name: "Maya" })).toHaveAttribute(
        "href",
        photo.authorAttributions[0].uri
      );
      expect(screen.getByText("Avery")).toBeVisible();
      expect(screen.getByRole("link", { name: /view photo/i })).toHaveAttribute(
        "href",
        photo.googleMapsUri
      );
      fireEvent.click(screen.getByRole("button", { name: "Close photo" }));
      fireEvent.click(marker());
      expect(screen.getByAltText(stop.name)).toBe(image);
      expect(getPlacePhoto).toHaveBeenCalledTimes(1);
      fireEvent.click(screen.getByRole("button", { name: "Close details" }));
      fireEvent.click(marker());
      expect(await screen.findByAltText(stop.name)).not.toBe(image);
      expect(getPlacePhoto).toHaveBeenCalledTimes(2);
    });

    test("wraps the gallery and replaces credits only when the new image loads", async () => {
      getPlacePhoto.mockImplementation(async (id, signal, index) => ({
        total: 5,
        photo: {
          ...photo,
          imageUrl: `https://example.org/${index}`,
          authorAttributions: [{ displayName: `Author ${index + 1}` }],
        },
      }));
      render(<MapContainer {...createProps({ detourList: [stop] })} />);
      fireEvent.click(marker());
      fireEvent.load(await screen.findByAltText(stop.name));
      const previous = screen.getByRole("button", { name: "Previous photo" });
      fireEvent.click(previous);
      expect(screen.queryByText("Author 1")).toBeNull();
      fireEvent.load(await screen.findByAltText(stop.name));
      fireEvent.click(screen.getByRole("button", { name: /enlarge photo/i }));
      expect(screen.getByText("Author 5")).toBeVisible();
      fireEvent.click(screen.getByRole("button", { name: "Close photo" }));
      fireEvent.keyDown(previous, { key: "ArrowRight" });
      fireEvent.load(await screen.findByAltText(stop.name));
      fireEvent.click(screen.getByRole("button", { name: /enlarge photo/i }));
      expect(screen.getByText("Author 1")).toBeVisible();
      expect(getPlacePhoto.mock.calls.map((call) => call[2])).toEqual([
        0, 4, 0,
      ]);
    });

    test("a horizontal swipe can leave a failed slide without treating vertical scrolling as navigation", async () => {
      getPlacePhoto.mockImplementation(async (id, signal, index) => {
        if (index === 1) throw new Error("Unavailable");
        return { total: 3, photo };
      });
      render(<MapContainer {...createProps({ detourList: [stop] })} />);
      fireEvent.click(marker());
      fireEvent.load(await screen.findByAltText(stop.name));
      const gallery = screen.getByRole("figure", {
        name: `${stop.name} photos`,
      });
      const swipe = (clientX, clientY) => {
        fireEvent.touchStart(gallery, {
          touches: [{ clientX: 120, clientY: 60 }],
        });
        fireEvent.touchEnd(gallery, { changedTouches: [{ clientX, clientY }] });
      };
      swipe(117, 5);
      expect(getPlacePhoto).toHaveBeenCalledTimes(1);
      swipe(30, 60);
      expect(await screen.findByText("No photo available")).toBeVisible();
      expect(screen.queryByText("Maya")).not.toBeInTheDocument();
      swipe(32, 63);
      fireEvent.load(await screen.findByAltText(stop.name));
      expect(screen.getByText("3 / 3")).toBeVisible();
      expect(
        screen.getByRole("button", { name: /enlarge photo/i })
      ).toBeVisible();
      expect(getPlacePhoto.mock.calls.map((call) => call[2])).toEqual([
        0, 1, 2,
      ]);
    });

    test.each(["no photo", "quota", "broken image"])(
      "keeps stop details after %s",
      async (failure) => {
        if (failure === "quota")
          getPlacePhoto.mockRejectedValue(new Error("429"));
        else
          getPlacePhoto.mockResolvedValue({
            photo: failure === "no photo" ? null : photo,
            total: failure === "no photo" ? 0 : 1,
          });
        render(<MapContainer {...createProps({ detourList: [stop] })} />);
        fireEvent.click(marker());
        if (failure === "broken image")
          fireEvent.error(await screen.findByAltText(stop.name));
        const card = within(
          screen.getByRole("dialog", { name: `${stop.name} details` })
        );
        expect(await card.findByText("No photo available")).toBeVisible();
        expect(card.queryByRole("img")).not.toBeInTheDocument();
        expect(card.queryByRole("link")).not.toBeInTheDocument();
        for (const text of [
          "Detour type",
          "Hike",
          "Rating",
          "4.7",
          "Added time",
          "+ 18 min",
        ])
          expect(card.getByText(text)).toBeVisible();
      }
    );
  });

  test("keeps a hover preview open while moving from marker to card", () => {
    jest.useFakeTimers();
    const props = createProps({
      detourList: [
        {
          name: "Paris Mountain",
          placeId: "place-1",
          type: "Hike",
          lat: 34.9,
          lng: -82.4,
        },
      ],
    });
    render(<MapContainer {...props} />);
    const marker = screen.getByRole("button", {
      name: "Paris Mountain, added stop",
    });

    fireEvent.mouseEnter(marker);
    fireEvent.mouseLeave(marker);
    act(() => jest.advanceTimersByTime(100));
    fireEvent.mouseEnter(
      screen.getByTestId("marker-details-header-detour-place-1")
    );
    act(() => jest.advanceTimersByTime(450));

    expect(
      screen.getByRole("dialog", { name: "Paris Mountain details" })
    ).toBeInTheDocument();

    fireEvent.mouseLeave(
      screen.getByTestId("marker-details-header-detour-place-1")
    );
    act(() => jest.advanceTimersByTime(450));

    expect(
      screen.queryByRole("dialog", { name: "Paris Mountain details" })
    ).not.toBeInTheDocument();
    jest.useRealTimers();
  });

  test("promotes a hover preview when its actions menu opens", () => {
    const props = createProps({
      detourList: [
        {
          name: "Paris Mountain",
          placeId: "place-1",
          type: "Hike",
          lat: 34.9,
          lng: -82.4,
        },
      ],
    });
    render(<MapContainer {...props} />);

    fireEvent.mouseEnter(
      screen.getByRole("button", { name: "Paris Mountain, added stop" })
    );
    fireEvent.click(
      screen.getByRole("button", { name: "Actions for Paris Mountain" })
    );

    expect(
      screen.getByRole("dialog", { name: "Paris Mountain details" })
    ).toBeInTheDocument();
    expect(
      screen.getByRole("menuitem", { name: "Remove detour" })
    ).toBeVisible();
    expect(mockInfoWindowProps).toHaveBeenLastCalledWith(
      expect.objectContaining({
        className: "jaunt-marker-details--selected",
      })
    );
  });

  test("closing a selected stop clears its hover until the marker is entered again", () => {
    const props = createProps({
      detourList: [
        {
          name: "Paris Mountain",
          placeId: "place-1",
          type: "Hike",
          lat: 34.9,
          lng: -82.4,
        },
      ],
    });
    render(<MapContainer {...props} />);
    const marker = screen.getByRole("button", {
      name: "Paris Mountain, added stop",
    });

    fireEvent.mouseEnter(marker);
    fireEvent.click(marker);
    fireEvent.click(screen.getByRole("button", { name: "Close details" }));
    expect(
      screen.queryByRole("dialog", { name: "Paris Mountain details" })
    ).not.toBeInTheDocument();

    fireEvent.mouseEnter(marker);
    expect(
      screen.getByRole("dialog", { name: "Paris Mountain details" })
    ).toBeInTheDocument();
  });

  test("disables detour actions while a route mutation is pending", () => {
    const props = createProps({
      detourList: [
        {
          name: "Paris Mountain",
          placeId: "place-1",
          type: "Hike",
          lat: 34.9,
          lng: -82.4,
        },
      ],
      detourMutationPending: { kind: "remove", index: 0 },
    });
    render(<MapContainer {...props} />);

    fireEvent.click(
      screen.getByRole("button", { name: "Paris Mountain, added stop" })
    );

    expect(
      screen.getByRole("button", { name: "Actions for Paris Mountain" })
    ).toBeDisabled();
  });

  test("previews a detour marker on hover without selecting it", () => {
    jest.useFakeTimers();
    const detour = {
      name: "Paris Mountain",
      place_id: "place-1",
      geometry: { location: { lat: 34.9, lng: -82.4 } },
    };
    const props = createProps({
      detourOptions: [detour],
      hoveredDetourId: "place-1",
    });
    render(<MapContainer {...props} />);

    expect(
      screen.getByRole("dialog", { name: "Paris Mountain details" })
    ).toBeInTheDocument();

    expect(mockPinProps).toHaveBeenLastCalledWith(
      expect.objectContaining({
        background: "#e36a2e",
        glyphColor: "#14282f",
        scale: 0.85,
      })
    );

    const marker = screen.getByTestId("marker-1. Paris Mountain");
    fireEvent.mouseEnter(marker);
    expect(props.onDetourHover).toHaveBeenLastCalledWith("place-1");
    expect(props.setDetourHighlight).not.toHaveBeenCalled();

    fireEvent.mouseLeave(marker);
    act(() => jest.advanceTimersByTime(450));
    expect(props.onDetourHover).toHaveBeenLastCalledWith(null);
    jest.useRealTimers();
  });

  test("keeps the newest candidate preview open when an older timer fires", () => {
    jest.useFakeTimers();
    const detourOptions = [
      {
        name: "Paris Mountain",
        place_id: "place-1",
        geometry: { location: { lat: 34.9, lng: -82.4 } },
      },
      {
        name: "Falls Park",
        place_id: "place-2",
        geometry: { location: { lat: 34.84, lng: -82.4 } },
      },
    ];
    render(<MapContainer {...createProps({ detourOptions })} />);

    const firstMarker = screen.getByRole("button", {
      name: "1. Paris Mountain",
    });
    const secondMarker = screen.getByRole("button", { name: "2. Falls Park" });
    fireEvent.mouseEnter(firstMarker);
    fireEvent.mouseLeave(firstMarker);
    fireEvent.mouseEnter(secondMarker);
    act(() => jest.advanceTimersByTime(450));

    expect(
      screen.getByRole("dialog", { name: "Falls Park details" })
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("dialog", { name: "Paris Mountain details" })
    ).not.toBeInTheDocument();
    jest.useRealTimers();
  });

  test("keeps click selection visually distinct from hover preview", () => {
    const detour = {
      name: "Paris Mountain",
      place_id: "place-1",
      geometry: { location: { lat: 34.9, lng: -82.4 } },
    };
    const props = createProps({
      detourOptions: [detour],
      detourHighlight: [{ id: "place-1", highlight: true }],
      hoveredDetourId: "place-1",
    });
    render(<MapContainer {...props} />);

    expect(mockPinProps).toHaveBeenLastCalledWith(
      expect.objectContaining({
        background: "#b84a18",
        glyphColor: "#ffffff",
        scale: 1,
      })
    );

    fireEvent.click(screen.getByTestId("marker-1. Paris Mountain"));
    expect(props.setDetourHighlight).toHaveBeenCalledWith([
      { id: "place-1", highlight: true },
    ]);
  });

  test("opens a persistent candidate card from Discover list selection", () => {
    const detour = {
      name: "Paris Mountain",
      place_id: "place-1",
      type: "Hike",
      geometry: { location: { lat: 34.9, lng: -82.4 } },
    };
    render(
      <MapContainer
        {...createProps({
          detourHighlight: [{ id: "place-1", highlight: true }],
          detourOptions: [detour],
        })}
      />
    );

    expect(
      screen.getByRole("dialog", { name: "Paris Mountain details" })
    ).toBeInTheDocument();
  });

  test("clears candidate selection when the map background is clicked", () => {
    const detour = {
      name: "Paris Mountain",
      place_id: "place-1",
      type: "Hike",
      geometry: { location: { lat: 34.9, lng: -82.4 } },
    };
    const props = createProps({
      detourHighlight: [{ id: "place-1", highlight: true }],
      detourOptions: [detour],
    });
    render(<MapContainer {...props} />);

    act(() => mockMapProps.mock.lastCall[0].onClick());

    expect(props.setDetourHighlight).toHaveBeenLastCalledWith([
      { id: "place-1", highlight: false },
    ]);
    expect(props.onDetourHover).toHaveBeenLastCalledWith(null);
  });

  test("clears candidate selection when the search radius circle is clicked", () => {
    const setMap = jest.fn();
    const setOptions = jest.fn();
    const Circle = jest.fn(function Circle() {
      return { setMap, setOptions };
    });
    window.google = {
      maps: {
        Circle,
      },
    };
    mockUseMap.mockReturnValue({
      getDiv: () => document.createElement("div"),
    });
    const detour = {
      name: "Paris Mountain",
      place_id: "place-1",
      type: "Hike",
      geometry: { location: { lat: 34.9, lng: -82.4 } },
    };
    const props = createProps({
      detourHighlight: [{ id: "place-1", highlight: true }],
      detourOptions: [detour],
      detourSearchRadius: 20000,
      route: {
        overview_polyline: {
          decodedPoints: [
            [33.749, -84.388],
            [35.2271, -80.8431],
          ],
        },
      },
      showDetourSearchPoint: true,
      showRoute: true,
    });

    const { rerender, unmount } = render(<MapContainer {...props} />);
    expect(Circle).toHaveBeenCalledWith(
      expect.objectContaining({ clickable: false })
    );
    expect(setOptions).toHaveBeenCalledWith(
      expect.objectContaining({ radius: 20000 })
    );
    act(() => mockMapProps.mock.lastCall[0].onClick());

    expect(props.setDetourHighlight).toHaveBeenLastCalledWith([
      { id: "place-1", highlight: false },
    ]);
    expect(props.onDetourHover).toHaveBeenLastCalledWith(null);

    rerender(<MapContainer {...props} hoveredDetourId="place-1" />);
    expect(Circle).toHaveBeenCalledTimes(1);

    rerender(<MapContainer {...props} detourSearchLocation={0} />);
    expect(Circle).toHaveBeenCalledTimes(1);
    expect(setOptions).toHaveBeenLastCalledWith({
      center: { lat: 33.749, lng: -84.388 },
      radius: 20000,
    });

    unmount();
    delete window.google;
  });

  test("a warm candidate card immediately renders its estimate on every open", () => {
    const previewDetour = Object.assign(jest.fn(), { getAddedTime: () => 0 });
    const detour = {
      place_id: "one",
      name: "Park",
      geometry: { location: { lat: 34.9, lng: -82.4 } },
    };
    render(
      <MapContainer
        {...createProps({
          detourOptions: [detour],
          detourAddController: { addResult: jest.fn(), previewDetour },
        })}
      />
    );
    const marker = screen.getByRole("button", { name: "1. Park" });
    for (let visit = 0; visit < 2; visit++) {
      fireEvent.click(marker);
      expect(screen.queryByText("Calculating...")).not.toBeInTheDocument();
      expect(screen.getByText("+ 0 min")).toBeVisible();
      fireEvent.keyDown(document, { key: "Escape" });
    }
    expect(previewDetour).not.toHaveBeenCalled();
  });

  test("shows candidate travel time on hover and adds from persistent selection", async () => {
    jest.useFakeTimers();
    const addResult = jest.fn();
    const previewDetour = jest.fn().mockResolvedValue({ addedTime: 18 });
    const detour = {
      name: "Paris Mountain",
      place_id: "place-1",
      type: "Hike",
      rating: 4.7,
      vicinity: "Greenville County",
      geometry: { location: { lat: 34.9, lng: -82.4 } },
    };
    render(
      <MapContainer
        {...createProps({
          detourAddController: {
            addErrorId: null,
            addResult,
            previewDetour,
            addingId: null,
          },
          detourOptions: [detour],
        })}
      />
    );

    const marker = screen.getByRole("button", { name: "1. Paris Mountain" });
    fireEvent.mouseEnter(marker);
    expect(
      screen.getByRole("dialog", { name: "Paris Mountain details" })
    ).not.toHaveTextContent("Greenville County");
    expect(screen.getByText("4.7")).toBeVisible();
    expect(screen.getByText("Potential added time")).toBeVisible();
    expect(screen.getByText("Calculating...")).toBeVisible();
    expect(await screen.findByText("+ 18 min")).toBeVisible();
    expect(previewDetour).toHaveBeenCalledWith("place-1");
    expect(screen.getByLabelText("Loading place photo")).toBeVisible();
    expect(getPlacePhoto).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole("button", { name: "Add to Jaunt" })
    ).not.toBeInTheDocument();

    fireEvent.click(marker);
    fireEvent.mouseLeave(marker);
    act(() => jest.advanceTimersByTime(450));
    expect(
      screen.getByRole("dialog", { name: "Paris Mountain details" })
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Add to Jaunt" }));
    expect(addResult).toHaveBeenCalledWith(detour);
    expect(previewDetour).toHaveBeenCalledTimes(1);
    jest.useRealTimers();
  });
});
