const express = require("express");
const request = require("supertest");
const createPlacePhotoRouter = require("./placePhoto");

jest.mock("../utils/logger", () => ({ warn: jest.fn() }));

function setup(limit) {
  const getPhoto = jest.fn();
  const app = express();
  app.use(
    "/api/places",
    createPlacePhotoRouter({ placePhotoAPI: { getPhoto }, limit })
  );
  return {
    getPhoto,
    get: (id = "one") =>
      request(app)
        .get(`/api/places/${id}/photo`)
        .expect("Cache-Control", "no-store"),
  };
}

test.each([
  null,
  { imageUrl: "https://example.com/image", authorAttributions: [] },
])("returns a photo result without login", async (photo) => {
  const { getPhoto, get } = setup();
  const result = { photo, total: photo ? 1 : 0 };
  getPhoto.mockResolvedValue(result);
  await get().expect(200, result);
  expect(getPhoto).toHaveBeenCalledWith("one", 0);
});

test("accepts the fifth slide", async () => {
  const { getPhoto, get } = setup();
  getPhoto.mockResolvedValue({ photo: null, total: 5 });
  await get().query({ index: 4 }).expect(200);
  expect(getPhoto).toHaveBeenCalledWith("one", 4);
});

test.each(["5", "-1", "1.5", "abc"])(
  "rejects invalid photo index %s before lookup",
  async (index) => {
    const { getPhoto, get } = setup();
    await get().query({ index }).expect(400);
    expect(getPhoto).not.toHaveBeenCalled();
  }
);

test("rejects path separators without contacting Google", async () => {
  const { getPhoto, get } = setup();
  await get("places%2Fone").expect(400);
  expect(getPhoto).not.toHaveBeenCalled();
});

test.each([
  [404, "NOT_FOUND", 200],
  [403, "RESOURCE_EXHAUSTED", 429],
  [429, null, 429],
  [403, "PERMISSION_DENIED", 502],
  [undefined, null, 502],
])(
  "handles upstream %s/%s without leaking provider details",
  async (status, code, expected) => {
    const { getPhoto, get } = setup();
    getPhoto.mockRejectedValue({
      message: "secret",
      response: { status, data: { error: { status: code } } },
    });
    await get().expect(
      expected,
      expected === 200
        ? { photo: null, total: 0 }
        : { error: "Photo unavailable" }
    );
  }
);

test("limits repeated anonymous requests before contacting Google", async () => {
  const { getPhoto, get } = setup(1);
  getPhoto.mockResolvedValue(null);
  await get().expect(200);
  await get().expect(429);
  expect(getPhoto).toHaveBeenCalledTimes(1);
});
