const express = require("express");
const { rateLimit } = require("express-rate-limit");
const logger = require("../utils/logger");
const { MAX_PHOTOS } = require("../modules/placePhotoAPI");

function createPlacePhotoRouter({ placePhotoAPI, limit = 60 }) {
  const router = express.Router();
  const limitPhotos = rateLimit({
    windowMs: 60000,
    limit,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many photo requests" },
  });
  router.get(
    "/:placeId/photo",
    (req, res, next) => {
      res.set("Cache-Control", "no-store");
      next();
    },
    limitPhotos,
    async (req, res) => {
      const { placeId } = req.params;
      const index = req.query.index ?? "0";
      if (
        typeof index !== "string" ||
        !/^\d$/.test(index) ||
        Number(index) >= MAX_PHOTOS
      ) {
        return res.status(400).json({ error: "Invalid photo index" });
      }
      if (!/^[\w-]{1,255}$/.test(placeId)) {
        return res.status(400).json({ error: "Invalid place ID" });
      }
      try {
        return res.json(await placePhotoAPI.getPhoto(placeId, Number(index)));
      } catch (error) {
        const { status, data } = error.response || {};
        if (status === 404) return res.json({ photo: null, total: 0 });
        const quota =
          status === 429 || data?.error?.status === "RESOURCE_EXHAUSTED";
        logger.warn("Place photo lookup failed", { status });
        return res
          .status(quota ? 429 : 502)
          .json({ error: "Photo unavailable" });
      }
    }
  );
  return router;
}

module.exports = createPlacePhotoRouter;
