import mongoose, { Document, Schema } from "mongoose";

export interface IPresenceSession extends Document {
  _id: mongoose.Types.ObjectId;
  user_id: mongoose.Types.ObjectId;
  hospital_id: mongoose.Types.ObjectId | null;
  role: string;
  started_at: Date;
  last_heartbeat_at: Date;
  ended_at: Date | null;
  ended_by: 'logout' | 'reaper' | 'manual' | null;
  duration_ms: number | null;
  createdAt: Date;
  updatedAt: Date;
}

const presenceSessionSchema = new Schema<IPresenceSession>(
  {
    user_id: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    hospital_id: {
      type: Schema.Types.ObjectId,
      ref: 'Hospital',
      default: null,
    },
    role: {
      type: String,
      required: true,
    },
    started_at: {
      type: Date,
      required: true,
      default: Date.now,
    },
    last_heartbeat_at: {
      type: Date,
      required: true,
      default: Date.now,
    },
    ended_at: {
      type: Date,
      default: null,
    },
    ended_by: {
      type: String,
      enum: ['logout', 'reaper', 'manual'],
      default: null,
    },
    duration_ms: {
      type: Number,
      default: null,
    },
  },
  { timestamps: true }
);

presenceSessionSchema.index({ user_id: 1, started_at: -1 });
presenceSessionSchema.index({ hospital_id: 1, started_at: -1 });
presenceSessionSchema.index({ ended_at: 1, last_heartbeat_at: 1 });

export const PresenceSession = mongoose.model<IPresenceSession>(
  'PresenceSession',
  presenceSessionSchema
);

export default PresenceSession;
