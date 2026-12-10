import type { Request, Response } from "express";
import mongoose from "mongoose";
import { Notification, NOTIFICATION_RETENTION_DAYS } from "../models/notificationModel.js";
import { User } from "../models/authModel.js";

// Only surface notifications from the retention window. The TTL monitor can lag
// up to ~60s behind, so we also filter here to guarantee stale ones never show.
const recentCutoff = () =>
  new Date(Date.now() - NOTIFICATION_RETENTION_DAYS * 24 * 60 * 60 * 1000);

const listNotifications = async (req: Request, res: Response) => {
  try {
    const userId = req.user?._id;
    if (!userId) {
      return res.status(401).json({ success: false, message: "Unauthorized" });
    }

    const page = parseInt((req.query.page as string) || "1");
    const limit = Math.min(parseInt((req.query.limit as string) || "20"), 100);
    const unreadOnly = req.query.unread === "true";

    const cutoff = recentCutoff();
    const query: any = { user_id: userId, createdAt: { $gte: cutoff } };
    if (unreadOnly) query.read = false;

    const [items, total, unreadCount] = await Promise.all([
      Notification.find(query)
        .sort({ createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit)
        .lean(),
      Notification.countDocuments(query),
      Notification.countDocuments({
        user_id: userId,
        read: false,
        createdAt: { $gte: cutoff },
      }),
    ]);

    return res.status(200).json({
      success: true,
      data: items,
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
      unread_count: unreadCount,
    });
  } catch (error: any) {
    console.error("Error listing notifications:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

const markAsRead = async (req: Request, res: Response) => {
  try {
    const userId = req.user?._id;
    const { id } = req.params;

    if (!userId) return res.status(401).json({ success: false, message: "Unauthorized" });
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: "Invalid notification id" });
    }

    const updated = await Notification.findOneAndUpdate(
      { _id: id, user_id: userId },
      { $set: { read: true, read_at: new Date() } },
      { new: true }
    ).lean();

    if (!updated) {
      return res.status(404).json({ success: false, message: "Notification not found" });
    }

    return res.status(200).json({ success: true, data: updated });
  } catch (error: any) {
    console.error("Error marking notification read:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

const markAllAsRead = async (req: Request, res: Response) => {
  try {
    const userId = req.user?._id;
    if (!userId) return res.status(401).json({ success: false, message: "Unauthorized" });

    const result = await Notification.updateMany(
      { user_id: userId, read: false },
      { $set: { read: true, read_at: new Date() } }
    );

    return res.status(200).json({
      success: true,
      data: { modified: result.modifiedCount },
    });
  } catch (error: any) {
    console.error("Error marking all read:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

const deleteNotification = async (req: Request, res: Response) => {
  try {
    const userId = req.user?._id;
    const { id } = req.params;

    if (!userId) return res.status(401).json({ success: false, message: "Unauthorized" });
    if (!id || !mongoose.Types.ObjectId.isValid(id)) {
      return res.status(400).json({ success: false, message: "Invalid notification id" });
    }

    const deleted = await Notification.findOneAndDelete({ _id: id, user_id: userId }).lean();
    if (!deleted) {
      return res.status(404).json({ success: false, message: "Notification not found" });
    }

    return res.status(200).json({ success: true, data: { id } });
  } catch (error: any) {
    console.error("Error deleting notification:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

const deleteAllNotifications = async (req: Request, res: Response) => {
  try {
    const userId = req.user?._id;
    if (!userId) return res.status(401).json({ success: false, message: "Unauthorized" });

    const result = await Notification.deleteMany({ user_id: userId });

    return res.status(200).json({
      success: true,
      data: { deleted: result.deletedCount },
    });
  } catch (error: any) {
    console.error("Error clearing notifications:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

const getPreferences = async (req: Request, res: Response) => {
  try {
    const userId = req.user?._id;
    if (!userId) return res.status(401).json({ success: false, message: "Unauthorized" });

    const user = await User.findById(userId).select("notification_preferences").lean();
    return res.status(200).json({
      success: true,
      data: (user as any)?.notification_preferences || {},
    });
  } catch (error: any) {
    console.error("Error fetching preferences:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

const updatePreferences = async (req: Request, res: Response) => {
  try {
    const userId = req.user?._id;
    if (!userId) return res.status(401).json({ success: false, message: "Unauthorized" });

    const { preferences } = req.body;
    if (!preferences || typeof preferences !== "object") {
      return res.status(400).json({ success: false, message: "preferences object required" });
    }

    // Whitelist + shape so callers can't write arbitrary fields onto the user doc.
    const allowedTypes = ["case_assigned", "report_submitted", "report_signed_off"] as const;
    const $set: Record<string, any> = {};
    for (const type of allowedTypes) {
      const incoming = preferences[type];
      if (incoming && typeof incoming === "object" && typeof incoming.enabled === "boolean") {
        $set[`notification_preferences.${type}.enabled`] = incoming.enabled;
      }
    }

    if (Object.keys($set).length === 0) {
      return res.status(400).json({ success: false, message: "No valid preferences provided" });
    }

    const updated = await User.findByIdAndUpdate(
      userId,
      { $set },
      { new: true }
    ).select("notification_preferences").lean();

    return res.status(200).json({
      success: true,
      data: (updated as any)?.notification_preferences || {},
    });
  } catch (error: any) {
    console.error("Error updating preferences:", error);
    return res.status(500).json({ success: false, message: "Internal server error" });
  }
};

export {
  listNotifications,
  markAsRead,
  markAllAsRead,
  deleteNotification,
  deleteAllNotifications,
  getPreferences,
  updatePreferences,
};
