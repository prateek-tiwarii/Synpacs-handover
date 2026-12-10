import mongoose, { Document, Schema } from "mongoose";

export type NotificationType =
  | "case_assigned"
  | "report_submitted"
  | "report_signed_off";

export interface INotification extends Document {
  _id: mongoose.Types.ObjectId;
  user_id: mongoose.Types.ObjectId;
  hospital_id?: mongoose.Types.ObjectId;
  type: NotificationType;
  title: string;
  body: string;
  data: Record<string, any>;
  read: boolean;
  read_at?: Date | null;
  createdAt: Date;
  updatedAt: Date;
}

const notificationSchema = new Schema<INotification>(
  {
    user_id: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    hospital_id: {
      type: Schema.Types.ObjectId,
      ref: "Hospital",
      default: null,
    },
    type: {
      type: String,
      required: true,
      enum: ["case_assigned", "report_submitted", "report_signed_off"],
    },
    title: { type: String, required: true },
    body: { type: String, required: true, default: "" },
    data: { type: Schema.Types.Mixed, default: {} },
    read: { type: Boolean, default: false, index: true },
    read_at: { type: Date, default: null },
  },
  { timestamps: true }
);

// Inbox query: list a user's notifications, unread first, newest first.
notificationSchema.index({ user_id: 1, read: 1, createdAt: -1 });

// Retention: MongoDB's TTL monitor auto-deletes any notification older than
// 7 days. Keeps the collection small and enforces "only recent ones" without
// any application-side cleanup job.
export const NOTIFICATION_RETENTION_DAYS = 7;
notificationSchema.index(
  { createdAt: 1 },
  { expireAfterSeconds: NOTIFICATION_RETENTION_DAYS * 24 * 60 * 60 }
);

export const Notification = mongoose.model<INotification>(
  "Notification",
  notificationSchema
);
