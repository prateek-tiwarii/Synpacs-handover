import { Queue } from "bullmq";
import { Redis as IORedis } from "ioredis";
import type { NotificationJobData } from "./types.js";

export const NOTIFICATION_QUEUE_NAME = "notifications";

let redis: IORedis | null = null;
let queue: Queue<NotificationJobData> | null = null;

const buildRedis = (): IORedis => {
  const url = process.env.REDIS_URL;
  // BullMQ requires maxRetriesPerRequest=null on the connection it uses.
  const opts = { maxRetriesPerRequest: null as null, enableReadyCheck: false };
  return url ? new IORedis(url, opts) : new IORedis(opts);
};

export const getRedis = (): IORedis => {
  if (!redis) redis = buildRedis();
  return redis;
};

export const getNotificationQueue = (): Queue<NotificationJobData> => {
  if (!queue) {
    queue = new Queue<NotificationJobData>(NOTIFICATION_QUEUE_NAME, {
      connection: getRedis(),
      defaultJobOptions: {
        attempts: 5,
        backoff: { type: "exponential", delay: 2000 },
        removeOnComplete: { age: 60 * 60 * 24, count: 1000 },
        removeOnFail: { age: 60 * 60 * 24 * 7 },
      },
    });
  }
  return queue;
};
