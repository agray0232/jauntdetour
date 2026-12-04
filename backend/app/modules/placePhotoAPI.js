const axios = require("axios");
const config = require("../../config/config");

const PLACES_URL = "https://places.googleapis.com/v1/places";
const MAX_PHOTOS = 5;

function publicUrl(value) {
  if (typeof value !== "string" || !value) return null;
  try {
    const url = new URL(value.startsWith("//") ? `https:${value}` : value);
    if (
      url.protocol !== "https:" ||
      url.username ||
      url.password ||
      [...url.searchParams.keys()].some((key) =>
        /^(key|x-goog-api-key)$/i.test(key)
      ) ||
      (config.GOOGLE_API_KEY && url.href.includes(config.GOOGLE_API_KEY))
    )
      return null;
    return url.href;
  } catch {
    return null;
  }
}

async function getPhoto(placeId, index = 0) {
  const placePath = `places/${encodeURIComponent(placeId)}`;
  const headers = { "X-Goog-Api-Key": config.GOOGLE_API_KEY };
  const options = { timeout: 5000, maxRedirects: 0 };
  const { data } = await axios.get(
    `${PLACES_URL}/${encodeURIComponent(placeId)}`,
    {
      ...options,
      headers: { ...headers, "X-Goog-FieldMask": "photos" },
    }
  );
  const photos = (data.photos || []).slice(0, MAX_PHOTOS);
  const photo = photos[index];
  const result = { total: photos.length, photo: null };
  const prefix = `${placePath}/photos/`;
  if (!photo?.name?.startsWith(prefix)) return result;
  const resource = photo.name.slice(prefix.length);
  if (!/^[\w-]+$/.test(resource)) return result;

  let media;
  try {
    media = await axios.get(
      `${PLACES_URL}/${encodeURIComponent(placeId)}/photos/${resource}/media`,
      {
        ...options,
        headers,
        params: { maxWidthPx: 480, skipHttpRedirect: true },
      }
    );
  } catch (error) {
    if ([400, 404].includes(error.response?.status)) return result;
    throw error;
  }
  const imageUrl = publicUrl(media.data.photoUri);
  if (!imageUrl) return result;
  result.photo = {
    imageUrl,
    googleMapsUri: publicUrl(photo.googleMapsUri),
    authorAttributions: (photo.authorAttributions || []).map((author) => ({
      displayName: author.displayName,
      uri: publicUrl(author.uri),
      photoUri: publicUrl(author.photoUri),
    })),
  };
  return result;
}

module.exports = { getPhoto, MAX_PHOTOS };
