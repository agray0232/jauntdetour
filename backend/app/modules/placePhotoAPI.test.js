jest.mock("axios");
jest.mock("../../config/config", () => ({ GOOGLE_API_KEY: "test-server-key" }));

const axios = require("axios");
const { getPhoto } = require("./placePhotoAPI");

const photo = {
  name: "places/one/photos/first",
  googleMapsUri: "https://maps.google.com/photo",
  authorAttributions: [
    { displayName: "Maya", uri: "//maps.google.com/author" },
  ],
};
const details = (photos) => ({ data: { photos } });

beforeEach(() => axios.get.mockReset());

test("requests the first fresh photo and returns only its safe URL and credits", async () => {
  for (const resource of ["first", "fresh"]) {
    axios.get
      .mockResolvedValueOnce(
        details([
          { ...photo, name: `places/one/photos/${resource}` },
          { name: "places/one/photos/second" },
        ])
      )
      .mockResolvedValueOnce({
        data: {
          photoUri: "https://lh3.googleusercontent.com/image",
          name: photo.name,
        },
      });
    await expect(getPhoto("one")).resolves.toEqual({
      total: 2,
      photo: {
        imageUrl: "https://lh3.googleusercontent.com/image",
        googleMapsUri: photo.googleMapsUri,
        authorAttributions: [
          {
            displayName: "Maya",
            uri: "https://maps.google.com/author",
            photoUri: null,
          },
        ],
      },
    });
    expect(axios.get).toHaveBeenLastCalledWith(
      `https://places.googleapis.com/v1/places/one/photos/${resource}/media`,
      expect.objectContaining({
        headers: { "X-Goog-Api-Key": "test-server-key" },
        params: { skipHttpRedirect: true, maxWidthPx: 480 },
        maxRedirects: 0,
      })
    );
  }
  expect(axios.get).toHaveBeenCalledTimes(4);
  expect(axios.get).toHaveBeenNthCalledWith(
    1,
    "https://places.googleapis.com/v1/places/one",
    expect.objectContaining({
      headers: {
        "X-Goog-Api-Key": "test-server-key",
        "X-Goog-FieldMask": "photos",
      },
    })
  );
});

test.each([[], [{ name: "places/other/photos/first" }]])(
  "skips media for unavailable resources",
  async (...photos) => {
    axios.get.mockResolvedValueOnce(details(photos));
    await expect(getPhoto("one")).resolves.toMatchObject({ photo: null });
    expect(axios.get).toHaveBeenCalledTimes(1);
  }
);

test.each([
  "http://example.org/image",
  "https://example.org/image?key=test-server-key",
])("rejects unsafe media URL %s", async (photoUri) => {
  axios.get
    .mockResolvedValueOnce(details([photo]))
    .mockResolvedValueOnce({ data: { photoUri } });
  await expect(getPhoto("one")).resolves.toEqual({ photo: null, total: 1 });
});

test.each([400, 404])(
  "an expired resource (%i) does not trigger a retry",
  async (status) => {
    axios.get
      .mockResolvedValueOnce(details([photo]))
      .mockRejectedValueOnce({ response: { status } });
    await expect(getPhoto("one")).resolves.toEqual({ photo: null, total: 1 });
    expect(axios.get).toHaveBeenCalledTimes(2);
  }
);

test("resolves only the selected Google photo and its credits, capped at five", async () => {
  const photos = Array.from({ length: 7 }, (_, index) => ({
    ...photo,
    name: `places/one/photos/p${index}`,
    authorAttributions: [{ displayName: `Author ${index}` }],
  }));
  axios.get
    .mockResolvedValueOnce(details(photos))
    .mockResolvedValueOnce({ data: { photoUri: "https://example.com/fifth" } });
  await expect(getPhoto("one", 4)).resolves.toMatchObject({
    total: 5,
    photo: {
      imageUrl: "https://example.com/fifth",
      authorAttributions: [{ displayName: "Author 4" }],
    },
  });
  expect(axios.get).toHaveBeenLastCalledWith(
    "https://places.googleapis.com/v1/places/one/photos/p4/media",
    expect.any(Object)
  );
  expect(axios.get).toHaveBeenCalledTimes(2);
});
