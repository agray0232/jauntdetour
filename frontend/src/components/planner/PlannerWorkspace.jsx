import React, { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import {
  Badge,
  Button,
  Field,
  Input,
  Toast,
  Toaster,
  ToastFooter,
  ToastTitle,
  ToastTrigger,
  Tab,
  TabList,
  Text,
  makeStyles,
  shorthands,
  tokens,
  useId,
  useToastController,
} from "@fluentui/react-components";
import {
  DismissRegular,
  OpenRegular,
  SparkleRegular,
  TextBulletListTreeRegular,
} from "@fluentui/react-icons";
import RouteForm from "./build-workflow/RouteForm";
import BuildRouteDetails from "./build-workflow/BuildRouteDetails";
import DiscoverWorkspace from "./discover-workflow/DiscoverWorkspace";
import ExportWorkspace from "./export-workflow/ExportWorkspace";
import useDetourMutations from "./build-workflow/useDetourMutations";
import MapContainer from "../MapContainer";
import {
  createPlannerFingerprint,
  getPlannerSaveState,
  saveStatus,
} from "./build-workflow/plannerFingerprint";
import {
  jauntColors,
  jauntSize,
  jauntSpacing,
  jauntTypography,
} from "../../design-system/tokens";
import useCompactLayout from "../../hooks/useCompactLayout";
import MobilePlannerSheet from "./MobilePlannerSheet";

const useStyles = makeStyles({
  root: {
    position: "relative",
    display: "grid",
    width: "100%",
    height: "100%",
    minWidth: 0,
    minHeight: 0,
    gridTemplateAreas: '"tools map"',
    gridTemplateColumns: `${jauntSize.plannerPanel} minmax(0, 1fr)`,
    overflow: "hidden",
    backgroundColor: tokens.colorNeutralBackground2,
    "@media (min-width: 48.751rem) and (max-width: 65.625rem)": {
      gridTemplateColumns: "23.75rem minmax(0, 1fr)",
    },
    "@media (max-width: 48.75rem) and (orientation: portrait)": {
      gridTemplateAreas: '"map"',
      gridTemplateColumns: "minmax(0, 1fr)",
      gridTemplateRows: "minmax(0, 1fr)",
    },
    "@media (max-width: 48.75rem) and (orientation: landscape), (max-height: 31.25rem) and (orientation: landscape)":
      {
        gridTemplateAreas: '"map"',
        gridTemplateColumns: "minmax(0, 1fr)",
        gridTemplateRows: "minmax(0, 1fr)",
      },
  },
  tools: {
    gridArea: "tools",
    display: "flex",
    minWidth: 0,
    minHeight: 0,
    flexDirection: "column",
    overflow: "hidden",
    backgroundColor: tokens.colorNeutralBackground1,
    ...shorthands.borderRight("1px", "solid", tokens.colorNeutralStroke1),
    "@media (max-width: 48.75rem) and (min-height: 31.251rem), (max-height: 31.25rem) and (orientation: landscape)":
      {
        ...shorthands.borderRight("0", "solid", "transparent"),
        ...shorthands.borderTop("1px", "solid", tokens.colorNeutralStroke1),
      },
  },
  panelHeader: {
    display: "grid",
    minHeight: "4.75rem",
    gridTemplateColumns: "minmax(0, 1fr) auto",
    alignItems: "center",
    padding: `${jauntSpacing[3]} ${jauntSpacing[4]}`,
    columnGap: jauntSpacing[3],
    backgroundColor: jauntColors.neutral.background,
    ...shorthands.borderBottom("1px", "solid", tokens.colorNeutralStroke1),
  },
  panelIdentity: {
    display: "grid",
    minWidth: 0,
    flexGrow: 1,
    rowGap: jauntSpacing[1],
  },
  panelActions: {
    display: "flex",
    alignItems: "center",
    gap: jauntSpacing[2],
  },
  panelActionsReady: {
    minHeight: "2rem",
    alignSelf: "center",
    transform: "translateY(0.75rem)",
  },
  eyebrow: {
    color: jauntColors.brand.accentStrong,
    fontSize: jauntTypography.size.caption,
    fontWeight: jauntTypography.weight.bold,
    letterSpacing: "0.08em",
    textTransform: "uppercase",
  },
  panelTitle: {
    margin: 0,
    fontFamily: jauntTypography.family.editorial,
    fontSize: jauntTypography.size.titleSmall,
    lineHeight: jauntTypography.lineHeight.tight,
  },
  panelNameField: {
    width: "100%",
    minWidth: 0,
    maxWidth: "15rem",
    "& label": {
      color: jauntColors.brand.accentStrong,
      fontSize: jauntTypography.size.caption,
      fontWeight: jauntTypography.weight.bold,
      letterSpacing: "0.08em",
      textTransform: "uppercase",
    },
  },
  panelNameInput: {
    width: "100%",
    minWidth: 0,
    "& input": {
      fontFamily: jauntTypography.family.editorial,
      fontSize: jauntTypography.size.bodyLarge,
    },
  },
  tabsRow: {
    display: "flex",
    minHeight: "3rem",
    alignItems: "center",
    justifyContent: "space-between",
    paddingRight: jauntSpacing[2],
    paddingLeft: jauntSpacing[2],
    ...shorthands.borderBottom("1px", "solid", tokens.colorNeutralStroke1),
  },
  tabs: {
    flexGrow: 1,
  },
  panelScroll: {
    minWidth: 0,
    minHeight: 0,
    flexGrow: 1,
    overflowX: "hidden",
    overflowY: "auto",
    overscrollBehavior: "contain",
    "& .container": {
      width: "100%",
      maxWidth: "none",
    },
  },
  tabPanel: {
    minWidth: 0,
    paddingBottom: jauntSpacing[5],
    "& .fui-MessageBar": {
      width: "100%",
      minWidth: 0,
      maxWidth: "100%",
      boxSizing: "border-box",
      overflow: "hidden",
    },
    "& .fui-MessageBarBody": {
      minWidth: 0,
      overflowWrap: "anywhere",
      whiteSpace: "normal",
    },
    "& .fui-MessageBarActions": {
      minWidth: 0,
      flexShrink: 0,
    },
  },
  discoverEmpty: {
    display: "grid",
    padding: jauntSpacing[5],
    rowGap: jauntSpacing[3],
    color: tokens.colorNeutralForeground2,
  },
  discoverTitle: {
    margin: 0,
    color: tokens.colorNeutralForeground1,
    fontFamily: jauntTypography.family.editorial,
    fontSize: jauntTypography.size.bodyLarge,
  },
  map: {
    position: "relative",
    gridArea: "map",
    minWidth: 0,
    minHeight: 0,
    overflow: "hidden",
    backgroundColor: jauntColors.neutral.backgroundTinted,
  },
});

const PLANNER_TOAST_TIMEOUT = 5000;

export default function PlannerWorkspace(props) {
  const styles = useStyles();
  const compactLayout = useCompactLayout();
  const [selectedTask, setSelectedTask] = useState("build");
  const [editingRoute, setEditingRoute] = useState(!props.showDetourButton);
  const [saveOperation, setSaveOperation] = useState("idle");
  const [hoveredDetourId, setHoveredDetourId] = useState(null);
  const [discoverAdding, setDiscoverAdding] = useState(false);
  const [detourAddController, setDetourAddController] = useState(null);
  const [mapSelectedDetourId, setMapSelectedDetourId] = useState(null);
  const previousSuggestedNameRef = useRef("");
  const previousTripNameRef = useRef(props.tripName);
  const tripNameRef = useRef(props.tripName);
  const addedToastTimeoutRef = useRef(null);
  const discoverAddingRef = useRef(false);
  const mutationBusyRef = useRef(false);
  const toasterId = useId("detour-mutation-toaster");
  const mutationErrorToastId = useId("detour-mutation-error-toast");
  const addedDetourToastId = useId("detour-added-toast");
  const removalToastId = useId("detour-removal-toast");
  const { dismissToast, dispatchToast } = useToastController(toasterId);
  const detourMutations = useDetourMutations({
    destination: props.destination,
    detourList: props.detourList,
    origin: props.origin,
    setDetourList: props.setDetourList,
    setRoute: props.setRoute,
    setTripSummary: props.setTripSummary,
  });

  const mutationInFlight = detourMutations.pending != null;
  const anyMutationBusy = mutationInFlight || discoverAdding;

  const beginMutation = () => {
    if (mutationBusyRef.current) return false;
    mutationBusyRef.current = true;
    return true;
  };

  const finishMutation = () => {
    mutationBusyRef.current = discoverAddingRef.current;
  };

  const handleAddingChange = (adding) => {
    discoverAddingRef.current = adding;
    mutationBusyRef.current = adding || detourMutations.pending != null;
    setDiscoverAdding(adding);
  };

  const dismissRemovalToast = () => {
    detourMutations.clearUndoRemoval();
    dismissToast(removalToastId);
  };

  const dismissAddedDetourToast = () => {
    window.clearTimeout(addedToastTimeoutRef.current);
    addedToastTimeoutRef.current = null;
    dismissToast(addedDetourToastId);
  };

  const undoRemoval = async () => {
    if (!beginMutation()) return { status: "busy" };
    try {
      const undoPromise = detourMutations.undoLastRemoval();
      dismissToast(removalToastId);
      const result = await undoPromise;
      if (result.status === "failed") {
        showMutationFailureToast(result.mutation);
      }
      return result;
    } finally {
      finishMutation();
    }
  };

  const showMutationFailureToast = (mutation) => {
    dispatchToast(
      <Toast>
        <ToastTitle>
          {mutation?.kind === "restore"
            ? "Could not restore the detour."
            : "Could not remove the detour."}
        </ToastTitle>
        <ToastFooter>
          <Button
            appearance="transparent"
            disabled={anyMutationBusy}
            onClick={() => retryPlannerMutation(mutation)}
            style={{ minWidth: "auto", paddingLeft: 0, paddingRight: 0 }}
          >
            Retry
          </Button>
        </ToastFooter>
      </Toast>,
      {
        intent: "error",
        toastId: mutationErrorToastId,
      }
    );
  };

  const showRemovalToast = (detourName) => {
    dispatchToast(
      <Toast>
        <ToastTitle
          action={
            <ToastTrigger>
              <Button
                appearance="transparent"
                aria-label="Dismiss removal notification"
                icon={<DismissRegular />}
                onClick={dismissRemovalToast}
                size="small"
              />
            </ToastTrigger>
          }
        >
          {detourName} removed from this Jaunt
        </ToastTitle>
        <ToastFooter>
          <Button
            appearance="transparent"
            disabled={anyMutationBusy}
            onClick={undoRemoval}
            style={{ minWidth: "auto", paddingLeft: 0, paddingRight: 0 }}
          >
            Undo
          </Button>
        </ToastFooter>
      </Toast>,
      {
        intent: "success",
        onStatusChange: (event, data) => {
          if (data.status === "unmounted") {
            detourMutations.clearUndoRemoval();
          }
        },
        pauseOnHover: true,
        pauseOnWindowBlur: false,
        timeout: PLANNER_TOAST_TIMEOUT,
        toastId: removalToastId,
      }
    );
  };

  const showAddedDetourToast = (name, addedTime) => {
    window.clearTimeout(addedToastTimeoutRef.current);
    dispatchToast(
      <Toast>
        <ToastTitle
          action={
            <ToastTrigger>
              <Button
                appearance="transparent"
                aria-label="Dismiss added detour notification"
                icon={<DismissRegular />}
                onClick={dismissAddedDetourToast}
                size="small"
              />
            </ToastTrigger>
          }
        >
          {name} added. The route is {addedTime} minutes longer.
        </ToastTitle>
      </Toast>,
      {
        intent: "success",
        pauseOnHover: true,
        pauseOnWindowBlur: false,
        timeout: PLANNER_TOAST_TIMEOUT,
        toastId: addedDetourToastId,
      }
    );
    addedToastTimeoutRef.current = window.setTimeout(
      dismissAddedDetourToast,
      PLANNER_TOAST_TIMEOUT
    );
  };

  useEffect(() => () => window.clearTimeout(addedToastTimeoutRef.current), []);

  const runPlannerMutation = async (mutation) => {
    if (!beginMutation()) return { status: "busy" };
    const detourName =
      mutation.kind === "remove"
        ? props.detourList[mutation.index]?.name
        : null;
    try {
      const result = await detourMutations.runMutation(mutation);
      if (result.status === "success" && detourName) {
        showRemovalToast(detourName);
      } else if (result.status === "failed" && mutation.source === "map") {
        showMutationFailureToast(result.mutation);
      }
      return result;
    } finally {
      finishMutation();
    }
  };

  const retryPlannerMutation = async (mutation) => {
    if (!beginMutation()) return { status: "busy" };
    const failedMutation = mutation || detourMutations.failedMutation;
    const failedDetour = failedMutation?.detourIdentity
      ? props.detourList.find(
          (detour) =>
            (detour.placeId || detour.id) === failedMutation.detourIdentity
        )
      : props.detourList[failedMutation?.index];
    const detourName =
      failedMutation?.kind === "remove" ? failedDetour?.name : null;
    try {
      const result = await detourMutations.retryMutation(failedMutation);
      if (result.status === "success" && detourName) {
        showRemovalToast(detourName);
      } else if (
        result.status === "failed" &&
        (failedMutation?.source === "map" || failedMutation?.kind === "restore")
      ) {
        showMutationFailureToast(result.mutation);
      }
      return result;
    } finally {
      finishMutation();
    }
  };

  useEffect(() => {
    if (props.showDetourForm) {
      setSelectedTask("discover");
    }
  }, [props.showDetourForm]);

  useEffect(() => {
    if (!props.showDetourButton) {
      setSelectedTask("build");
      setEditingRoute(true);
    }
  }, [props.showDetourButton]);

  useEffect(() => {
    setHoveredDetourId(null);
  }, [props.detourOptions]);

  const openDiscover = () => {
    if (!props.showDetourForm) {
      props.getDetourForm();
    }
    setSelectedTask("discover");
  };

  const handleTabSelect = (event, data) => {
    if (data.value === "discover") {
      openDiscover();
      return;
    }
    setSelectedTask(data.value);
  };

  const fingerprint = createPlannerFingerprint({
    origin: props.origin,
    originPlaceId: props.originPlaceId,
    destination: props.destination,
    destinationPlaceId: props.destinationPlaceId,
    route: props.route,
    detourList: props.detourList,
    tripName: props.tripName,
  });
  const currentSaveState = getPlannerSaveState({
    currentTrip: props.currentTrip,
    fingerprint,
    operation: saveOperation,
  });
  const currentStatus = saveStatus[currentSaveState];
  const routeTitle = [props.origin, props.destination]
    .map((endpoint) =>
      typeof endpoint === "string" ? endpoint : endpoint?.address
    )
    .filter(Boolean)
    .join(" to ");

  useEffect(() => {
    tripNameRef.current = props.tripName;
  }, [props.tripName]);

  useEffect(() => {
    const previousSuggestion = previousSuggestedNameRef.current;
    const previousTripName = previousTripNameRef.current;
    previousSuggestedNameRef.current = routeTitle;
    previousTripNameRef.current = props.tripName;

    if (!props.showDetourButton || !routeTitle || props.currentTrip) {
      return;
    }

    const currentName = tripNameRef.current?.trim() || "";
    const clearedExistingName =
      Boolean(previousTripName?.trim()) &&
      !currentName &&
      previousSuggestion === routeTitle;
    if (clearedExistingName) {
      return;
    }
    const usesGeneratedName =
      !currentName ||
      (previousSuggestion && currentName === previousSuggestion);

    if (usesGeneratedName && tripNameRef.current !== routeTitle) {
      props.setTripName(routeTitle);
    }
  }, [
    props,
    props.currentTrip,
    props.showDetourButton,
    props.setTripName,
    routeTitle,
  ]);

  return (
    <div
      className={styles.root}
      data-layout={compactLayout ? "compact" : "desktop"}
    >
      <MobilePlannerSheet active={compactLayout}>
        <aside className={styles.tools} aria-label="Jaunt planning tools">
          {props.showDetourButton || !compactLayout ? (
            <div className={styles.panelHeader}>
              <div className={styles.panelIdentity}>
                {props.showDetourButton ? (
                  <Field className={styles.panelNameField} label="Jaunt name">
                    <Input
                      className={styles.panelNameInput}
                      aria-label="Jaunt name"
                      value={props.tripName || ""}
                      placeholder={routeTitle || "Name this Jaunt"}
                      onChange={(event) =>
                        props.setTripName(event.target.value)
                      }
                    />
                  </Field>
                ) : (
                  <>
                    <Text className={styles.eyebrow}>New Jaunt</Text>
                    <h2 className={styles.panelTitle}>Build your Jaunt</h2>
                  </>
                )}
              </div>
              {props.showDetourButton ? (
                <div
                  className={`${styles.panelActions} ${styles.panelActionsReady}`}
                >
                  <Badge appearance="tint" color={currentStatus.color}>
                    {currentStatus.label}
                  </Badge>
                </div>
              ) : null}
            </div>
          ) : null}

          {props.showDetourButton || !compactLayout ? (
            <div className={styles.tabsRow}>
              <TabList
                className={styles.tabs}
                selectedValue={selectedTask}
                onTabSelect={handleTabSelect}
                aria-label="Planning tools"
              >
                <Tab
                  value="build"
                  icon={
                    <TextBulletListTreeRegular data-testid="build-tab-icon" />
                  }
                >
                  Build
                </Tab>
                <Tab
                  value="discover"
                  icon={<SparkleRegular data-testid="discover-tab-icon" />}
                  disabled={!props.showDetourButton}
                  style={
                    !props.showDetourButton ? { cursor: "default" } : undefined
                  }
                >
                  Discover
                </Tab>
                <Tab
                  value="export"
                  icon={<OpenRegular data-testid="export-tab-icon" />}
                  disabled={!props.showDetourButton}
                  style={
                    !props.showDetourButton ? { cursor: "default" } : undefined
                  }
                >
                  Export
                </Tab>
              </TabList>
            </div>
          ) : null}

          <div className={styles.panelScroll} data-planner-scroll="true">
            <section
              className={styles.tabPanel}
              role="tabpanel"
              aria-label="Build"
              hidden={selectedTask !== "build"}
            >
              {editingRoute ? (
                <RouteForm
                  origin={props.origin}
                  originPlaceId={props.originPlaceId}
                  destination={props.destination}
                  destinationPlaceId={props.destinationPlaceId}
                  detourList={props.detourList}
                  setOrigin={props.setOrigin}
                  setDestination={props.setDestination}
                  setDetourList={props.setDetourList}
                  setRoute={props.setRoute}
                  setTripSummary={props.setTripSummary}
                  clearAll={props.clearAll}
                  onCancel={
                    props.showDetourButton ? () => setEditingRoute(false) : null
                  }
                  onRouteReady={() => setEditingRoute(false)}
                />
              ) : (
                <BuildRouteDetails
                  origin={props.origin}
                  destination={props.destination}
                  tripSummary={props.tripSummary}
                  detourList={props.detourList}
                  failedMutation={detourMutations.failedMutation}
                  pending={detourMutations.pending}
                  actionsBusy={anyMutationBusy}
                  retryMutation={retryPlannerMutation}
                  runMutation={runPlannerMutation}
                  onClear={props.clearAll}
                  onDiscover={openDiscover}
                  onEditRoute={() => setEditingRoute(true)}
                  onSaveStateChange={setSaveOperation}
                />
              )}
            </section>

            <section
              className={styles.tabPanel}
              role="tabpanel"
              aria-label="Discover"
              hidden={selectedTask !== "discover"}
            >
              {props.showDetourForm ? (
                <DiscoverWorkspace
                  origin={props.origin}
                  destination={props.destination}
                  tripSummary={props.tripSummary}
                  detourOptions={props.detourOptions}
                  detourList={props.detourList}
                  detourHighlight={props.detourHighlight}
                  hoveredDetourId={hoveredDetourId}
                  onDetourHover={setHoveredDetourId}
                  mapSelectedDetourId={mapSelectedDetourId}
                  addDetour={props.addDetour}
                  mutationPending={mutationInFlight}
                  onAddControllerChange={setDetourAddController}
                  onAddingChange={handleAddingChange}
                  setRoute={props.setRoute}
                  setTripSummary={props.setTripSummary}
                  setDetourSearchLocation={props.setDetourSearchLocation}
                  setDetourSearchRadius={props.setDetourSearchRadius}
                  setDetourType={props.setDetourType}
                  setDetourOptions={props.setDetourOptions}
                  setDetourHighlight={props.setDetourHighlight}
                  detourType={props.detourType}
                  detourSearchLocation={props.detourSearchLocation}
                  detourSearchRadius={props.detourSearchRadius}
                  route={props.route}
                  onAdded={showAddedDetourToast}
                />
              ) : (
                <div className={styles.discoverEmpty}>
                  <h3 className={styles.discoverTitle}>Create a route first</h3>
                  <Text>
                    Discover becomes available when your origin and destination
                    are connected.
                  </Text>
                </div>
              )}
            </section>

            <section
              className={styles.tabPanel}
              role="tabpanel"
              aria-label="Export"
              hidden={selectedTask !== "export"}
            >
              {props.showDetourButton ? (
                <ExportWorkspace
                  origin={{
                    address: props.origin,
                    placeId: props.originPlaceId,
                  }}
                  destination={{
                    address: props.destination,
                    placeId: props.destinationPlaceId,
                  }}
                  detourList={props.detourList}
                />
              ) : null}
            </section>
          </div>
        </aside>
      </MobilePlannerSheet>

      <section className={styles.map} aria-label="Jaunt route map">
        <MapContainer
          cameraControl={!compactLayout}
          mapGestureHandling={compactLayout ? "greedy" : undefined}
          mapTypeControl={!compactLayout}
          origin={props.currentTrip?.origin}
          destination={props.currentTrip?.destination}
          zoomControl={!compactLayout}
          showRoute={props.showRoute}
          showDetourSearchPoint={
            selectedTask === "discover" && props.showDetourSearchPoint
          }
          detourSearchLocation={props.detourSearchLocation}
          detourSearchRadius={props.detourSearchRadius}
          detourOptions={props.detourOptions}
          detourHighlight={props.detourHighlight}
          hoveredDetourId={hoveredDetourId}
          onDetourHover={setHoveredDetourId}
          onDetourSelect={setMapSelectedDetourId}
          detourList={props.detourList}
          detourMutationPending={detourMutations.pending}
          detourActionsBusy={anyMutationBusy}
          detourAddController={detourAddController}
          onRemoveDetour={(index) =>
            runPlannerMutation({ kind: "remove", index, source: "map" })
          }
          setDetourHighlight={props.setDetourHighlight}
          route={props.route}
        />
      </section>
      <Toaster toasterId={toasterId} />
    </div>
  );
}

PlannerWorkspace.propTypes = {
  origin: PropTypes.oneOfType([PropTypes.object, PropTypes.string]),
  originPlaceId: PropTypes.string,
  destination: PropTypes.oneOfType([PropTypes.object, PropTypes.string]),
  destinationPlaceId: PropTypes.string,
  currentTrip: PropTypes.object,
  tripSummary: PropTypes.object,
  tripName: PropTypes.string,
  route: PropTypes.oneOfType([PropTypes.object, PropTypes.array]),
  detourList: PropTypes.array,
  detourOptions: PropTypes.array,
  detourHighlight: PropTypes.array,
  detourType: PropTypes.string,
  detourSearchLocation: PropTypes.number,
  detourSearchRadius: PropTypes.number,
  showRoute: PropTypes.bool,
  showDetourButton: PropTypes.bool,
  showDetourForm: PropTypes.bool,
  showDetourOptions: PropTypes.bool,
  showDetourSearchPoint: PropTypes.bool,
  setOrigin: PropTypes.func,
  setDestination: PropTypes.func,
  setRoute: PropTypes.func,
  setTripSummary: PropTypes.func,
  setTripName: PropTypes.func,
  setDetourType: PropTypes.func,
  setDetourSearchLocation: PropTypes.func,
  setDetourSearchRadius: PropTypes.func,
  setDetourOptions: PropTypes.func,
  setDetourHighlight: PropTypes.func,
  setDetourList: PropTypes.func,
  addDetour: PropTypes.func,
  getDetourForm: PropTypes.func,
  clearAll: PropTypes.func,
  clearDetourOptions: PropTypes.func,
};
