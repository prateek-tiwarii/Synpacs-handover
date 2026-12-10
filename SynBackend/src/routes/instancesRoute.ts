import express from "express";
import { getInstanceDicomUrlByUid } from "../controllers/instanceController.js";

const router = express.Router();

router.get("/:instance_uid/dicom", getInstanceDicomUrlByUid);

export default router;

