import express from "express";
import { getPublicCaseByToken } from "../controllers/publicViewerController.js";

const router = express.Router();

// Unauthenticated: anyone with a valid share token can fetch the case payload.
router.get("/viewer/:token", getPublicCaseByToken);

export default router;
