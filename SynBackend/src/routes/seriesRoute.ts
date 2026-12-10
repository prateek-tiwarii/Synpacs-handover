import express from "express";
import {
  fetchSeries,
  getSeriesInstances,
  getInstanceDicomUrl,
  getSeriesMiddleInstance,
} from "../controllers/seriesControllers.js";

const router = express.Router();

// Get all series
router.get("/", fetchSeries);

// Get DICOM file URL for a specific instance (more specific route first)
router.get("/:seriesId/instances/:instanceId/dicom", getInstanceDicomUrl);

// Get all instance image URLs for a specific series (optimized for large datasets)
router.get("/:seriesId/instances", getSeriesInstances);

// Get middle renderable instance for series thumbnail preview
router.get("/:seriesId/middle-instance", getSeriesMiddleInstance);

export default router;
