import express from "express";
import { getPresignedImageUrl, getDicomImage } from "../controllers/imagesController.js";

const router = express.Router();

// Generate presigned URL for an S3 image
router.post("/presigned-url", getPresignedImageUrl);

// Get DICOM image as binary data (POST with s3_key in body)
router.post("/binary", getDicomImage);

export default router;
