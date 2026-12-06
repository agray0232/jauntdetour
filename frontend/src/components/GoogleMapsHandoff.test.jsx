import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { FluentProvider } from "@fluentui/react-components";
import { axe } from "jest-axe";
import GoogleMapsHandoff from "./GoogleMapsHandoff";
import { jauntDetourTheme } from "../design-system/jauntDetourTheme";
import { generateGoogleMapsURL } from "../utils/googleMapsExport";
import useCompactLayout from "../hooks/useCompactLayout";

jest.mock("../hooks/useCompactLayout", () => jest.fn());

const defaultProps = {
  origin: "Atlanta, GA",
  destination: "Charlotte, NC",
  detourList: [{ lat: 34.9, lng: -82.4, name: "Paris Mountain" }],
};

function renderHandoff(props = {}) {
  return render(
    <FluentProvider theme={jauntDetourTheme}>
      <GoogleMapsHandoff {...defaultProps} {...props} />
    </FluentProvider>
  );
}

describe("GoogleMapsHandoff", () => {
  beforeEach(() => {
    useCompactLayout.mockReturnValue(false);
  });

  it("opens a QR dialog without exporting and provides the same URL as the direct action", () => {
    const onOpen = jest.fn();
    const open = jest.spyOn(window, "open").mockImplementation(() => null);
    try {
      renderHandoff({ onOpen });
      expect(
        screen.queryByRole("img", { name: "Google Maps route QR code" })
      ).not.toBeInTheDocument();
      fireEvent.click(
        screen.getByRole("button", { name: "Open in Google Maps" })
      );
      const expectedURL = generateGoogleMapsURL(
        defaultProps.origin,
        defaultProps.destination,
        defaultProps.detourList
      );
      expect(open).toHaveBeenCalledWith(
        expectedURL,
        "_blank",
        "noopener,noreferrer"
      );
      expect(onOpen).toHaveBeenCalledTimes(1);

      fireEvent.click(
        screen.getByRole("button", { name: "Take your Jaunt with you" })
      );
      const dialog = screen.getByRole("dialog", {
        name: "Take your Jaunt with you",
      });
      expect(
        within(dialog).queryByText(/Anyone with this/)
      ).not.toBeInTheDocument();
      expect(
        within(dialog).getByRole("img", { name: "Google Maps route QR code" })
      ).toBeVisible();
      expect(
        within(dialog).getByRole("link", { name: "Open in Google Maps" })
      ).toHaveAttribute("href", expectedURL);
      expect(open).toHaveBeenCalledTimes(1);
      expect(onOpen).toHaveBeenCalledTimes(1);
      fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    } finally {
      open.mockRestore();
    }
  });

  it.each([0, 3, 4, 9])(
    "supports %i detours with a browser warning only above three",
    (count) => {
      renderHandoff({
        detourList: Array.from({ length: count }, (_, index) => ({
          name: `Stop ${index}`,
        })),
      });
      expect(
        screen.queryAllByRole("button", { name: "Google Maps stop limits" })
      ).toHaveLength(count > 3 ? 1 : 0);
      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
      expect(
        screen.getByRole("button", { name: "Open in Google Maps" })
      ).toBeEnabled();
      fireEvent.click(
        screen.getByRole("button", { name: "Take your Jaunt with you" })
      );
      expect(
        screen.getByRole("img", { name: "Google Maps route QR code" })
      ).toBeVisible();
      expect(
        within(screen.getByRole("dialog")).queryByRole("button", {
          name: "Google Maps stop limits",
        })
      ).not.toBeInTheDocument();
      expect(
        within(screen.getByRole("dialog")).queryByText(
          /only 3 in mobile browsers/
        )
      ).not.toBeInTheDocument();
      expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
    }
  );

  it.each([4, 9])("opens and dismisses the warning for %i detours", (count) => {
    renderHandoff({
      detourList: Array.from({ length: count }, (_, index) => ({
        name: `Stop ${index}`,
      })),
    });
    const warning = screen.getByRole("button", {
      name: "Google Maps stop limits",
    });
    expect(warning).toBeVisible();
    fireEvent.click(warning);
    expect(screen.getByRole("tooltip")).toHaveTextContent(
      "only 3 in mobile browsers"
    );
    fireEvent.keyDown(warning, { key: "Escape" });
    expect(screen.queryByRole("tooltip")).not.toBeInTheDocument();
  });

  it.each([
    [
      { detourList: Array.from({ length: 10 }, () => ({ name: "Stop" })) },
      /up to 9 detours/,
    ],
    [{ origin: "A".repeat(2050) }, /link length limit/],
    [{ origin: "" }, /start and destination/],
    [{ detourList: [{}] }, /missing its location/],
  ])("disables both handoffs for unsupported routes: %p", (props, message) => {
    renderHandoff(props);
    expect(screen.getByText(message)).toBeVisible();
    expect(
      screen.getByRole("button", { name: "Open in Google Maps" })
    ).toBeDisabled();
    expect(
      screen.getByRole("button", { name: "Take your Jaunt with you" })
    ).toBeDisabled();
    expect(
      screen.queryByRole("img", { name: "Google Maps route QR code" })
    ).not.toBeInTheDocument();
  });

  it("updates the code when the itinerary changes and removes it if the route becomes invalid", () => {
    const view = renderHandoff();
    fireEvent.click(
      screen.getByRole("button", { name: "Take your Jaunt with you" })
    );
    const initialPath = screen.getByRole("img").innerHTML;
    const detourList = [{ name: "Falls Park" }, ...defaultProps.detourList];
    view.rerender(
      <FluentProvider theme={jauntDetourTheme}>
        <GoogleMapsHandoff {...defaultProps} detourList={detourList} />
      </FluentProvider>
    );
    expect(screen.getByRole("img").innerHTML).not.toBe(initialPath);
    expect(
      screen.getByRole("link", { name: "Open in Google Maps" })
    ).toHaveAttribute(
      "href",
      generateGoogleMapsURL(
        defaultProps.origin,
        defaultProps.destination,
        detourList
      )
    );
    view.rerender(
      <FluentProvider theme={jauntDetourTheme}>
        <GoogleMapsHandoff {...defaultProps} origin="" />
      </FluentProvider>
    );
    expect(screen.queryByRole("img")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "Open in Google Maps" })
    ).not.toBeInTheDocument();
  });

  it("only offers direct Maps opening in compact layouts", () => {
    useCompactLayout.mockReturnValue(true);
    renderHandoff();
    expect(
      screen.getByRole("button", { name: "Open in Google Maps" })
    ).toBeEnabled();
    expect(
      screen.queryByRole("button", { name: "Take your Jaunt with you" })
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("closes the QR dialog when the viewport becomes compact", () => {
    const view = renderHandoff();
    fireEvent.click(
      screen.getByRole("button", { name: "Take your Jaunt with you" })
    );
    useCompactLayout.mockReturnValue(true);
    view.rerender(
      <FluentProvider theme={jauntDetourTheme}>
        <GoogleMapsHandoff {...defaultProps} />
      </FluentProvider>
    );
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Take your Jaunt with you" })
    ).not.toBeInTheDocument();
    useCompactLayout.mockReturnValue(false);
    view.rerender(
      <FluentProvider theme={jauntDetourTheme}>
        <GoogleMapsHandoff {...defaultProps} />
      </FluentProvider>
    );
    expect(
      screen.getByRole("button", { name: "Take your Jaunt with you" })
    ).toBeVisible();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("has no automated accessibility violations with the dialog open", async () => {
    renderHandoff();
    fireEvent.click(
      screen.getByRole("button", { name: "Take your Jaunt with you" })
    );
    expect(await axe(screen.getByRole("dialog"))).toHaveNoViolations();
  });
});
