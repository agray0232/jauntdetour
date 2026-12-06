import axios from "axios";
import config from "../config/config";

export async function getPlacePhoto(placeId, signal, index = 0) {
  const { data } = await axios.get(
    `${config.BACKEND_URL}/api/places/${encodeURIComponent(placeId)}/photo`,
    { signal, params: index ? { index } : undefined }
  );
  return data;
}
