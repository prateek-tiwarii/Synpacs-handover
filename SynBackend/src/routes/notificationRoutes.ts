import express from "express";
import {
  listNotifications,
  markAsRead,
  markAllAsRead,
  deleteNotification,
  deleteAllNotifications,
  getPreferences,
  updatePreferences,
} from "../controllers/notificationController.js";
import { authenticateUser } from "../middleware/auth.js";

const router = express.Router();

router.get("/", authenticateUser, listNotifications);
router.post("/read-all", authenticateUser, markAllAsRead);
router.get("/preferences", authenticateUser, getPreferences);
router.put("/preferences", authenticateUser, updatePreferences);
router.delete("/", authenticateUser, deleteAllNotifications);
router.post("/:id/read", authenticateUser, markAsRead);
router.delete("/:id", authenticateUser, deleteNotification);

export default router;
