import type { NotificationType } from "../models/notificationModel.js";

export type { NotificationType };

export interface SendNotificationInput {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  data?: Record<string, any>;
  hospitalId?: string;
}

export interface NotificationJobData {
  notificationId: string;
}
