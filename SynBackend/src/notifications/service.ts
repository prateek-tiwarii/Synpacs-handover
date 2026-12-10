import mongoose from "mongoose";
import { Notification } from "../models/notificationModel.js";
import { User } from "../models/authModel.js";
import { getNotificationQueue } from "./queue.js";
import type { SendNotificationInput } from "./types.js";

export const NotificationService = {
  /**
   * Persist an in-app notification, then enqueue a job to push it over Socket.io.
   * If the user has opted out of this notification type, returns null and skips both.
   */
  send: async (input: SendNotificationInput): Promise<string | null> => {
    if (!mongoose.Types.ObjectId.isValid(input.userId)) {
      console.warn("[notifications] invalid userId, skipping:", input.userId);
      return null;
    }

    const user = await User.findById(input.userId).select("notification_preferences").lean();
    const prefs = (user as any)?.notification_preferences?.[input.type];
    // Default-on: only skip if the user explicitly disabled this type.
    if (prefs?.enabled === false) return null;

    const doc = await Notification.create({
      user_id: input.userId,
      hospital_id: input.hospitalId || null,
      type: input.type,
      title: input.title,
      body: input.body,
      data: input.data || {},
      read: false,
    });

    await getNotificationQueue().add(
      input.type,
      { notificationId: doc._id.toString() },
      // De-dupe: same notification can't be enqueued twice.
      { jobId: doc._id.toString() }
    );

    return doc._id.toString();
  },

  sendMany: async (
    userIds: string[],
    payload: Omit<SendNotificationInput, "userId">
  ): Promise<void> => {
    await Promise.all(
      userIds.map((userId) =>
        NotificationService.send({ ...payload, userId }).catch((err) => {
          console.error("[notifications] send failed for user", userId, err);
        })
      )
    );
  },
};
