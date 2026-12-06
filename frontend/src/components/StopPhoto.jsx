import React, { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import {
  Button,
  Dialog,
  DialogBody,
  DialogContent,
  DialogSurface,
  DialogTitle,
  DialogTrigger,
  Link,
  Spinner,
  Text,
} from "@fluentui/react-components";
import {
  ChevronLeftFilled,
  ChevronRightFilled,
  DismissRegular,
} from "@fluentui/react-icons";
import { getPlacePhoto } from "../scripts/PlacePhotoRequester";

export default function StopPhoto({ placeId, name, onExpand }) {
  const [expanded, setExpanded] = useState(false);
  const [index, setIndex] = useState(0);
  const [total, setTotal] = useState(0);
  const [photo, setPhoto] = useState(null);
  const [state, setState] = useState(placeId ? "loading" : "empty");
  const touchStart = useRef(null);
  const swiped = useRef(false);

  useEffect(() => {
    if (!placeId) return undefined;
    const controller = new AbortController();
    getPlacePhoto(placeId, controller.signal, index).then(
      ({ photo: slide, total: count }) => {
        if (controller.signal.aborted) return;
        setTotal(count);
        if (count > 0 && index >= count) {
          setIndex(count - 1);
        } else if (slide?.imageUrl) {
          setPhoto(slide);
        } else {
          setState("empty");
        }
      },
      () => {
        if (!controller.signal.aborted) setState("empty");
      }
    );
    return () => controller.abort();
  }, [placeId, index]);

  const move = (step) => {
    if (total < 2) return;
    setPhoto(null);
    setState("loading");
    setIndex((current) => (current + step + total) % total);
  };

  const ready = state === "ready";
  const image = photo && (
    <img
      alt={name}
      className="jaunt-stop-photo-image"
      style={{ visibility: ready ? "visible" : "hidden" }}
      src={photo.imageUrl}
      onLoad={() => setState("ready")}
      onError={() => {
        setPhoto(null);
        setState("empty");
      }}
    />
  );

  return (
    <>
      <figure
        className="jaunt-stop-photo"
        aria-label={`${name} photos`}
        aria-roledescription={total > 1 ? "carousel" : undefined}
        onKeyDown={(event) => {
          if (total < 2 || !["ArrowLeft", "ArrowRight"].includes(event.key))
            return;
          event.preventDefault();
          event.stopPropagation();
          move(event.key === "ArrowLeft" ? -1 : 1);
        }}
        onTouchStart={(event) => {
          swiped.current = false;
          touchStart.current =
            event.touches.length === 1 ? event.touches[0] : null;
        }}
        onTouchCancel={() => {
          touchStart.current = null;
        }}
        onTouchEnd={(event) => {
          const start = touchStart.current;
          touchStart.current = null;
          if (!start || total < 2) return;
          const end = event.changedTouches[0];
          const distance = end.clientX - start.clientX;
          if (
            Math.abs(distance) < 40 ||
            Math.abs(distance) < 1.5 * Math.abs(end.clientY - start.clientY)
          )
            return;
          swiped.current = true;
          move(distance < 0 ? 1 : -1);
        }}
        onClickCapture={(event) => {
          if (swiped.current && event.detail) {
            event.preventDefault();
            event.stopPropagation();
          }
          swiped.current = false;
        }}
      >
        {state === "loading" && (
          <Spinner size="tiny" aria-label="Loading place photo" />
        )}
        {state === "empty" && <Text size={200}>No photo available</Text>}
        {photo && (
          <button
            type="button"
            className="jaunt-stop-photo-source"
            aria-haspopup="dialog"
            onClick={() => {
              onExpand();
              setExpanded(true);
            }}
            aria-label={`Enlarge photo of ${name}`}
            title="Enlarge photo"
            style={{ visibility: ready ? "visible" : "hidden" }}
          >
            {image}
          </button>
        )}
        {total > 1 && (
          <>
            <span
              className="jaunt-stop-photo-count"
              aria-live="polite"
              aria-atomic="true"
            >
              {index + 1} / {total}
            </span>
            <Button
              appearance="transparent"
              className="jaunt-stop-photo-prev"
              icon={<ChevronLeftFilled />}
              aria-label="Previous photo"
              title="Previous photo"
              onClick={() => move(-1)}
            />
            <Button
              appearance="transparent"
              className="jaunt-stop-photo-next"
              icon={<ChevronRightFilled />}
              aria-label="Next photo"
              title="Next photo"
              onClick={() => move(1)}
            />
          </>
        )}
      </figure>
      <Dialog
        open={expanded}
        onOpenChange={(_, data) => setExpanded(data.open)}
      >
        {expanded && photo && (
          <DialogSurface className="jaunt-photo-viewer">
            <DialogBody>
              <DialogTitle
                action={
                  <DialogTrigger action="close" disableButtonEnhancement>
                    <Button
                      appearance="subtle"
                      aria-label="Close photo"
                      icon={<DismissRegular />}
                    />
                  </DialogTrigger>
                }
              >
                {name}
              </DialogTitle>
              <DialogContent>
                <figure className="jaunt-photo-viewer-figure">
                  <img
                    className="jaunt-photo-viewer-image"
                    src={photo.imageUrl}
                    alt={name}
                  />
                  <figcaption className="jaunt-photo-viewer-credits">
                    {photo.authorAttributions.map((author, authorIndex) => (
                      <span key={authorIndex}>
                        {author.photoUri && (
                          <img
                            alt=""
                            width="16"
                            height="16"
                            src={author.photoUri}
                            onError={(event) => {
                              event.currentTarget.hidden = true;
                            }}
                          />
                        )}
                        {author.uri ? (
                          <Link
                            inline
                            href={author.uri}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {author.displayName}
                          </Link>
                        ) : (
                          author.displayName
                        )}
                      </span>
                    ))}
                    {photo.googleMapsUri && (
                      <Link
                        href={photo.googleMapsUri}
                        target="_blank"
                        rel="noreferrer"
                      >
                        View photo on Google Maps
                      </Link>
                    )}
                  </figcaption>
                </figure>
              </DialogContent>
            </DialogBody>
          </DialogSurface>
        )}
      </Dialog>
    </>
  );
}

StopPhoto.propTypes = {
  placeId: PropTypes.string,
  name: PropTypes.string.isRequired,
  onExpand: PropTypes.func.isRequired,
};
