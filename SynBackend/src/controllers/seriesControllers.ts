import type { Request, Response } from "express";
import { DicomSeries } from "../models/dicomSeriesModel.js";
import { DicomInstance } from "../models/dicomInstanceModel.js";
import { getPresignedUrlByKey } from "../config/s3.js";
import mongoose from "mongoose";

const fetchSeries = async (req: Request, res: Response) => {
  try {
    const series = await DicomSeries.find();
    res.json(series);
  } catch (error) {
    console.error(error);
    res.status(500).json({ error: 'Failed to fetch series' });
  }
};

const toViewerInstance = (instance: any) => ({
  instance_uid: instance.instance_uid,
  imageId: `pacs://${instance.instance_uid}`,

  sort_key: instance.sort_key ?? instance.instance_number ?? 0,

  rows: instance.rows,
  columns: instance.columns,

  pixel_spacing: instance.pixel_spacing,
  slice_thickness: instance.slice_thickness,

  image_position_patient: instance.image_position_patient,
  image_orientation_patient: instance.image_orientation_patient,

  window_center: instance.window_center,
  window_width: instance.window_width,

  rescale_slope: instance.rescale_slope,
  rescale_intercept: instance.rescale_intercept,

  photometric_interpretation: instance.photometric_interpretation,
  samples_per_pixel: instance.samples_per_pixel,

  modality: instance.modality,
});



const getSeriesInstances = async (req: Request, res: Response) => {
  try {
    const { seriesId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(seriesId || '')) {
      return res.status(400).json({ error: "Invalid series ID" });
    }

    const parsePositiveInt = (v: unknown): number | undefined => {
      if (v === undefined || v === null || v === "") return undefined;
      const n = parseInt(String(v), 10);
      return Number.isFinite(n) && n >= 0 ? n : undefined;
    };
    const limit = parsePositiveInt(req.query.limit);
    const skip = parsePositiveInt(req.query.skip) ?? 0;

    const series = await DicomSeries.findById(seriesId).lean();

    if (series?.modality === 'SR') {
      // SR always returns all instances (reports are small, no pagination).
      const srInstances = await DicomInstance.find(
        { series_id: new mongoose.Types.ObjectId(seriesId) },
        {
          _id: 1,
          instance_uid: 1,
          instance_number: 1,
          modality: 1,
          sop_class_uid: 1,
          storage: 1,
        }
      ).lean();

      const srInstancesWithUrls = await Promise.all(
        srInstances.map(async (instance) => {
          let url = null;
          if (instance.storage?.key) {
            url = await getPresignedUrlByKey(instance.storage.key);
          }
          return {
            instance_uid: instance.instance_uid,
            instance_number: instance.instance_number,
            modality: instance.modality,
            sop_class_uid: instance.sop_class_uid,
            dicom_url: url,
          };
        })
      );

      return res.json({
        seriesId,
        modality: 'SR',
        total: srInstancesWithUrls.length,
        count: srInstancesWithUrls.length,
        instances: srInstancesWithUrls,
      });
    }

    // For regular image modalities, prefer instances flagged is_renderable.
    // Fall back to any instance when none are flagged (e.g. older US ingests
    // that predate the renderable SOP-class whitelist).
    const seriesObjectId = new mongoose.Types.ObjectId(seriesId);
    const projection = {
      _id: 0,
      instance_uid: 1,
      instance_number: 1,
      sort_key: 1,

      rows: 1,
      columns: 1,
      pixel_spacing: 1,
      slice_thickness: 1,

      image_position_patient: 1,
      image_orientation_patient: 1,

      window_center: 1,
      window_width: 1,

      rescale_slope: 1,
      rescale_intercept: 1,

      photometric_interpretation: 1,
      samples_per_pixel: 1,
      modality: 1,
    };

    const renderableCount = await DicomInstance.countDocuments({
      series_id: seriesObjectId,
      is_renderable: true,
    });
    const useRenderableFilter = renderableCount > 0;
    const filter = useRenderableFilter
      ? { series_id: seriesObjectId, is_renderable: true }
      : { series_id: seriesObjectId };
    const total = useRenderableFilter
      ? renderableCount
      : await DicomInstance.countDocuments({ series_id: seriesObjectId });

    let query = DicomInstance.find(filter, projection).sort({
      sort_key: 1,
      instance_number: 1,
    });
    if (skip > 0) query = query.skip(skip);
    if (limit !== undefined && limit > 0) query = query.limit(limit);

    const instances = await query.lean();

    res.json({
      seriesId,
      total,
      count: instances.length,
      instances: instances.map(toViewerInstance),
    });
  } catch (err) {
    console.error("Failed to load series instances", err);
    res.status(500).json({ error: "Internal server error" });
  }
};

const getInstanceDicomUrl = async (req: Request, res: Response) => {
  try {
    const { seriesId, instanceId } = req.params;

    if (!seriesId) {
      return res.status(400).json({
        success: false,
        error: "Series ID is required"
      });
    }

    if (!mongoose.Types.ObjectId.isValid(seriesId)) {
      return res.status(400).json({
        success: false,
        error: "Invalid series ID"
      });
    }

    if (!instanceId) {
      return res.status(400).json({
        success: false,
        error: "Instance ID is required"
      });
    }

    // Decode the instanceId in case it's URL encoded
    const decodedInstanceId = decodeURIComponent(instanceId);

    const instance = await DicomInstance.findOne({
      series_id: new mongoose.Types.ObjectId(seriesId),
      instance_uid: decodedInstanceId,
    }).lean();

    if (!instance) {
      return res.status(404).json({
        success: false,
        error: "Instance not found"
      });
    }

    if (!instance.storage?.key) {
      return res.status(404).json({
        success: false,
        error: "DICOM file not found in storage"
      });
    }

    const url = await getPresignedUrlByKey(instance.storage.key);

    res.json({
      success: true,
      data: {
        url
      }
    });
  } catch (err: any) {
    console.error("Failed to get DICOM instance URL", err);
    res.status(500).json({
      success: false,
      error: err?.message || "Internal server error"
    });
  }
};

const getInstanceDicomUrlByUid = async (req: Request, res: Response) => {
  try {
    const { instanceId } = req.params;

    if (!instanceId) {
      return res.status(400).json({
        success: false,
        error: "Instance ID is required"
      });
    }

    // Decode the instanceId in case it's URL encoded
    const decodedInstanceId = decodeURIComponent(instanceId);

    const instance = await DicomInstance.findOne({
      instance_uid: decodedInstanceId,
    }).lean();

    if (!instance) {
      return res.status(404).json({
        success: false,
        error: "Instance not found"
      });
    }

    if (!instance.storage?.key) {
      return res.status(404).json({
        success: false,
        error: "DICOM file not found in storage"
      });
    }

    const url = await getPresignedUrlByKey(instance.storage.key);

    res.json({
      success: true,
      data: {
        url
      }
    });
  } catch (err: any) {
    console.error("Failed to get DICOM instance URL", err);
    res.status(500).json({
      success: false,
      error: err?.message || "Internal server error"
    });
  }
};

const getSeriesMiddleInstance = async (req: Request, res: Response) => {
  try {
    const { seriesId } = req.params;

    if (!mongoose.Types.ObjectId.isValid(seriesId || "")) {
      return res.status(400).json({
        success: false,
        error: "Invalid series ID",
      });
    }

    const seriesObjectId = new mongoose.Types.ObjectId(seriesId);
    const renderableFilter = {
      series_id: seriesObjectId,
      is_renderable: true,
    };

    let totalInstances = await DicomInstance.countDocuments(renderableFilter);
    let filter = renderableFilter;

    // Fall back to any instance when no renderable ones exist (e.g. CT raw data
    // that wasn't tagged during ingest).
    if (totalInstances === 0) {
      const anyFilter = { series_id: seriesObjectId };
      totalInstances = await DicomInstance.countDocuments(anyFilter);
      if (totalInstances === 0) {
        return res.status(404).json({
          success: false,
          error: "No instances found for this series",
        });
      }
      filter = anyFilter as typeof renderableFilter;
    }

    // For even counts, this picks the upper-middle image (e.g. 500 -> 251st).
    const middleIndex = Math.floor(totalInstances / 2);

    const middleInstance = await DicomInstance.findOne(filter, {
      _id: 0,
      instance_uid: 1,
      instance_number: 1,
      sort_key: 1,
    })
      .sort({ sort_key: 1, instance_number: 1, _id: 1 })
      .skip(middleIndex)
      .lean();

    if (!middleInstance) {
      return res.status(404).json({
        success: false,
        error: "Middle instance not found",
      });
    }

    return res.json({
      success: true,
      data: {
        seriesId,
        totalInstances,
        middleIndex,
        instance_uid: middleInstance.instance_uid,
        instance_number: middleInstance.instance_number ?? null,
      },
    });
  } catch (err: any) {
    console.error("Failed to get middle instance", err);
    return res.status(500).json({
      success: false,
      error: err?.message || "Internal server error",
    });
  }
};

export {
  fetchSeries,
  getSeriesInstances,
  getInstanceDicomUrl,
  getInstanceDicomUrlByUid,
  getSeriesMiddleInstance,
};
