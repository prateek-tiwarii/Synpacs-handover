import { Router } from "express";
import { authenticateUser } from "../middleware/auth.js";
import {
  exportData,
  exportSearch,
  exportBookmarks,
  exportAudit,
} from "../controllers/exportController.js";

const router = Router();

// Option A: Single unified endpoint
router.post("/", authenticateUser, exportData);

// Option B: Separate endpoints
router.post("/search", authenticateUser, exportSearch);
router.post("/bookmarks", authenticateUser, exportBookmarks);
router.post("/audit", authenticateUser, exportAudit);

export default router;
