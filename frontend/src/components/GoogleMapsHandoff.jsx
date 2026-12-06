import React, { useEffect, useState } from "react";
import PropTypes from "prop-types";
import {
  Button,
  Dialog,
  DialogActions,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  DialogTrigger,
  Link,
  MessageBar,
  MessageBarBody,
  Tooltip,
  makeStyles,
  mergeClasses,
  useId,
} from "@fluentui/react-components";
import {
  OpenRegular,
  QrCodeRegular,
  WarningRegular,
} from "@fluentui/react-icons";
import { QRCodeSVG } from "qrcode.react";
import useCompactLayout from "../hooks/useCompactLayout";
import {
  jauntColors,
  jauntRadius,
  jauntSpacing,
} from "../design-system/tokens";
import {
  exportToGoogleMaps,
  generateGoogleMapsURL,
  getGoogleMapsExportError,
} from "../utils/googleMapsExport";

const useStyles = makeStyles({
  root: { display: "grid", minWidth: 0, gap: jauntSpacing[3] },
  header: {
    display: "grid",
    gridTemplateColumns: "2.75rem minmax(0, 1fr)",
    gap: jauntSpacing[3],
    alignItems: "center",
  },
  headerWithWarning: {
    gridTemplateColumns: "2.75rem minmax(0, 1fr) auto",
  },
  button: { minHeight: "2.75rem", whiteSpace: "normal" },
  warningAction: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr) auto",
    gap: jauntSpacing[2],
    alignItems: "center",
  },
  warning: {
    width: "2.75rem",
    height: "2.75rem",
    color: jauntColors.semantic.warning,
  },
  title: { textAlign: "center" },
  surface: {
    width: "26rem",
    maxWidth: "calc(100vw - 2rem)",
    maxHeight: "calc(100dvh - 2rem)",
    padding: jauntSpacing[5],
    borderRadius: jauntRadius.surface,
    overflowY: "auto",
  },
  content: {
    display: "grid",
    gridTemplateColumns: "minmax(0, 1fr)",
    gridAutoRows: "max-content",
    minWidth: 0,
    gap: jauntSpacing[3],
    "& .fui-MessageBar": {
      minWidth: 0,
      whiteSpace: "normal",
    },
    "& .fui-MessageBarBody": {
      minWidth: 0,
      overflowWrap: "anywhere",
    },
  },
  qr: {
    display: "block",
    width: "100%",
    maxWidth: "20rem",
    height: "auto",
    aspectRatio: "1",
    justifySelf: "center",
  },
  link: { justifySelf: "center" },
});

const browserWarning =
  "Google Maps supports up to 9 detours in the app, but only 3 in mobile browsers. Extra stops may be omitted in a browser.";

export default function GoogleMapsHandoff({
  origin,
  destination,
  detourList,
  onOpen,
  appearance = "primary",
  className,
  header,
}) {
  const styles = useStyles();
  const compact = useCompactLayout();
  const [open, setOpen] = useState(false);
  const [warningVisible, setWarningVisible] = useState(false);
  const messageId = useId("maps-handoff-message");
  const error = getGoogleMapsExportError(origin, destination, detourList);
  const warning = !error && detourList.length > 3;
  const url = error
    ? null
    : generateGoogleMapsURL(origin, destination, detourList);

  useEffect(() => {
    if (compact) setOpen(false);
  }, [compact]);

  const handleOpen = () => {
    exportToGoogleMaps(origin, destination, detourList);
    onOpen?.();
  };

  const warningIcon = warning && (
    <Tooltip
      content={browserWarning}
      relationship="description"
      visible={warningVisible && !open}
      onVisibleChange={(event, data) => setWarningVisible(data.visible)}
      positioning="below"
      withArrow
    >
      <Button
        className={styles.warning}
        appearance="subtle"
        icon={<WarningRegular />}
        aria-label="Google Maps stop limits"
        onClick={() => setWarningVisible(true)}
        onKeyDown={(event) => {
          if (event.key === "Escape" && warningVisible) {
            event.stopPropagation();
            setWarningVisible(false);
          }
        }}
      />
    </Tooltip>
  );

  return (
    <div className={mergeClasses(styles.root, className)}>
      {header && (
        <div
          className={mergeClasses(
            styles.header,
            warning && styles.headerWithWarning
          )}
        >
          {header}
          {warningIcon}
        </div>
      )}
      {error && (
        <MessageBar id={messageId} intent="error" layout="multiline">
          <MessageBarBody>{error}</MessageBarBody>
        </MessageBar>
      )}
      <div className={warning && !header ? styles.warningAction : styles.root}>
        <Button
          className={styles.button}
          appearance={appearance}
          icon={<OpenRegular />}
          disabled={Boolean(error)}
          aria-describedby={error ? messageId : undefined}
          onClick={handleOpen}
        >
          Open in Google Maps
        </Button>
        {!header && warningIcon}
      </div>
      {!compact && (
        <Dialog open={open} onOpenChange={(event, data) => setOpen(data.open)}>
          <DialogTrigger disableButtonEnhancement>
            <Button
              className={styles.button}
              appearance="secondary"
              icon={<QrCodeRegular />}
              disabled={Boolean(error)}
              aria-describedby={error ? messageId : undefined}
            >
              Take your Jaunt with you
            </Button>
          </DialogTrigger>
          <DialogSurface className={styles.surface}>
            <DialogBody>
              <DialogTitle className={styles.title}>
                Take your Jaunt with you
              </DialogTitle>
              <DialogContent className={styles.content}>
                {error && (
                  <MessageBar intent="error" layout="multiline">
                    <MessageBarBody>{error}</MessageBarBody>
                  </MessageBar>
                )}
                {open && url && (
                  <>
                    <QRCodeSVG
                      className={styles.qr}
                      value={url}
                      size={320}
                      level="M"
                      marginSize={4}
                      bgColor={jauntColors.neutral.background}
                      fgColor={jauntColors.neutral.foreground}
                      role="img"
                      aria-label="Google Maps route QR code"
                    />
                    <Link
                      className={styles.link}
                      href={url}
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => onOpen?.()}
                    >
                      Open in Google Maps
                    </Link>
                  </>
                )}
              </DialogContent>
              <DialogActions>
                <DialogTrigger disableButtonEnhancement>
                  <Button className={styles.button}>Close</Button>
                </DialogTrigger>
              </DialogActions>
            </DialogBody>
          </DialogSurface>
        </Dialog>
      )}
    </div>
  );
}

GoogleMapsHandoff.propTypes = {
  origin: PropTypes.oneOfType([PropTypes.object, PropTypes.string]),
  destination: PropTypes.oneOfType([PropTypes.object, PropTypes.string]),
  detourList: PropTypes.array.isRequired,
  onOpen: PropTypes.func,
  appearance: PropTypes.oneOf(["primary", "secondary"]),
  className: PropTypes.string,
  header: PropTypes.node,
};
