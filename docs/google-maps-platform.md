---
title: Google Maps Platform caching and attribution
description: What JauntDetour retains from Places and Directions, how detour photo attribution works, and what to review before changing storage or reuse.
ms.date: 2026-12-04
ms.topic: reference
---

## Scope

This guidance assumes JauntDetour's US billing account and Google's standard
terms. Reviewed December 4, 2026. Before changing how the app stores or reuses
Google Maps content, check the project's agreement, the [Maps Platform terms](https://cloud.google.com/maps-platform/terms)
(section 3.2.3), and the [service-specific terms](https://cloud.google.com/maps-platform/terms/maps-service-terms).
An exception for one field or API does not extend to the rest of its response.

## Place IDs and photos

* Keep the Google Place ID on a saved detour. The [Places storage policy](https://developers.google.com/maps/documentation/places/web-service/policies#policies)
  permits storing place IDs indefinitely. A photo resource name is **not** a place ID.
* Request fresh photo metadata when a photo is needed. Google's [Place Photos documentation](https://developers.google.com/maps/documentation/places/web-service/place-photos#get-photo-ref)
  explicitly says photo resource names can expire and must not be cached.
* Keep the image and its credits together while displaying it. The published
  Places exceptions do not grant an application cache for image bytes or the
  returned `photoUri`. Do not retain either for a later hover or repeat search,
  whether in memory, `sessionStorage`, a service worker, or the database.

In JauntDetour, pinning an open preview or enlarging its current photo does not
make another Places media request. Closing the card and reopening it starts a
fresh lookup, even for the same place in the same tab. The [backend photo route](../backend/app/routes/placePhoto.js)
returns `Cache-Control: no-store`; the app does not preload the gallery.

## Attribution and billing

The [photo attribution policy](https://developers.google.com/maps/documentation/places/web-service/policies#photos_and_reviews)
allows a compact thumbnail to omit the photographer's name when the user can
open a larger version with full attribution. The [photo viewer](../frontend/src/components/StopPhoto.jsx)
shows the supplied names, profile links, and avatars with the enlarged image,
and links to the individual source photo on Google Maps when Google supplies that URL.

Search results and photo metadata are not the image itself. With the `photos`-only
field mask, the backend's Place Details request falls under the no-charge IDs Only
tier. Each successful Place Photos media request counts separately, including a
repeat request for an image already viewed. Monitor **Places API Place Details Photos**
in Cloud Billing and consult the [current price list](https://developers.google.com/maps/billing-and-pricing/pricing#places-pricing)
for the monthly free allowance and rates. A billing allowance is not permission to cache.

## Directions estimates: open review

The [route preview helper](../frontend/src/components/planner/build-workflow/routeMutations.js)
preloads candidate routes and retains their responses and added-time estimates
in memory for the active itinerary. Hovering again or adding the stop can reuse
that result. This describes current behavior, not an approved retention policy.

Section 4.3 of the [service-specific terms](https://cloud.google.com/maps-platform/terms/maps-service-terms)
permits temporary caching of **latitude and longitude** from the Directions API
for up to 30 consecutive days. It does not list full routes, durations, or
added-time estimates. Do not treat 30 days as a general route-data allowance,
or assume that keeping data in one browser tab makes reuse exempt. Review the
existing preload and cache against the applicable agreement before relying on
it or extending it across searches, sessions, or users.