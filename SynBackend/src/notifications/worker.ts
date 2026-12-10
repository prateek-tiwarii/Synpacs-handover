import { Worker } from "bullmq";
import { NOTIFICATION_QUEUE_NAME, getRedis } from "./queue.js";
import { Notification } from "../models/notificationModel.js";
import { emitToUser } from "./socket.js";
import type { NotificationJobData } from "./types.js";

let worker: Worker<NotificationJobData> | null = null;

// Push a persisted notification to the user's connected socket(s).
// If they're offline the doc is still in Mongo and will appear in their inbox on next load.
const deliver = async (notificationId: string): Promise<void> => {
  const doc = await Notification.findById(notificationId).lean();
  if (!doc) return;

  emitToUser(doc.user_id.toString(), "notification:new", {
    _id: doc._id,
    type: doc.type,
    title: doc.title,
    body: doc.body,
    data: doc.data,
    read: doc.read,
    createdAt: doc.createdAt,
  });
};

export const startNotificationWorker = (): Worker<NotificationJobData> => {
  if (worker) return worker;

  worker = new Worker<NotificationJobData>(
    NOTIFICATION_QUEUE_NAME,
    async (job) => {
      await deliver(job.data.notificationId);
    },
    { connection: getRedis(), concurrency: 10 }
  );

  worker.on("failed", (job, err) => {
    console.error(
      `[notifications/worker] job ${job?.id} failed (attempt ${job?.attemptsMade}):`,
      err.message
    );
  });

  console.log("[notifications/worker] started");
  return worker;
};

export const stopNotificationWorker = async (): Promise<void> => {
  if (worker) {
    await worker.close();
    worker = null;
  }
};
