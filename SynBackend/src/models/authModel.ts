import mongoose, { Document, Schema } from "mongoose";

// TypeScript interface for type safety
export interface IUser extends Document {
  _id: mongoose.Types.ObjectId;
  email: string;
  password_hash: string;
  full_name: string;
  phone?: string;
  role: 'super_coordinator' | 'coordinator' | 'doctor' | 'frontdesk' | 'billing' | 'accounts';
  is_active: boolean;
  hospital_id: mongoose.Types.ObjectId[];
  created_by?: mongoose.Types.ObjectId;
  last_login?: Date;
  createdAt: Date;
  updatedAt: Date;
  
  // Profile fields
  avatar_url?: string;
  designation?: string;
  specialty?: string;
  license_number?: string;
  timezone?: string;
  hospital_affiliations?: string[];
  
  // Report identification fields
  display_name?: string;
  signature_placement?: 'bottom_right' | 'bottom_left';
  signature_url?: string;
  degree_images?: string[];

  // Presence tracking
  presence_status?: 'online' | 'away' | 'offline';
  last_seen_at?: Date | null;
  current_session_id?: mongoose.Types.ObjectId | null;
  last_presence_source?: 'heartbeat' | 'logout' | 'reaper' | null;

  // Notification preferences — per-type opt-in (in-app delivery only).
  notification_preferences?: {
    case_assigned?: { enabled: boolean };
    report_submitted?: { enabled: boolean };
    report_signed_off?: { enabled: boolean };
  };
}

const userSchema = new Schema<IUser>(
  {
    email: {
      type: String,
      required: [true, 'Email is required'],
      unique: true,
      lowercase: true,
      trim: true,
      match: [/\S+@\S+\.\S+/, 'Please provide a valid email'],
    },
    password_hash: {
      type: String,
      required: [true, 'Password is required'],
      select: false, // Don't return password by default in queries
    },
    full_name: {
      type: String,
      required: [true, 'Full name is required'],
      trim: true,
    },
    phone: {
      type: String,
      trim: true,
    },
    role: {
      type: String,
      required: [true, 'Role is required'],
      enum: {
        values: ['super_coordinator', 'coordinator', 'doctor', 'frontdesk', 'billing', 'accounts'],
        message: '{VALUE} is not a valid role',
      },
    },
    is_active: {
      type: Boolean,
      default: true,
    },
    hospital_id: {
      type: [{
        type: Schema.Types.ObjectId,
        ref: 'Hospital',
      }],
      required: [true, 'Hospital ID is required'],
      index: true,
    },
    created_by: {
      type: Schema.Types.ObjectId,
      ref: 'User',
      default: null,
    },
    last_login: {
      type: Date,
      default: null,
    },
    
    // Profile fields
    avatar_url: {
      type: String,
      trim: true,
      default: null,
    },
    designation: {
      type: String,
      trim: true,
      default: null,
    },
    specialty: {
      type: String,
      trim: true,
      default: null,
    },
    license_number: {
      type: String,
      trim: true,
      default: null,
    },
    timezone: {
      type: String,
      trim: true,
      default: 'Asia/Kolkata',
    },
    hospital_affiliations: {
      type: [String],
      default: [],
    },
    
    // Report identification fields
    display_name: {
      type: String,
      trim: true,
      default: null,
    },
    signature_placement: {
      type: String,
      enum: ['bottom_right', 'bottom_left'],
      default: 'bottom_right',
    },
    signature_url: {
      type: String,
      trim: true,
      default: null,
    },
    degree_images: {
      type: [String],
      default: [],
    },

    // Presence tracking (primarily used by doctors, harmless on other roles)
    presence_status: {
      type: String,
      enum: ['online', 'away', 'offline'],
      default: 'offline',
    },
    last_seen_at: {
      type: Date,
      default: null,
    },
    current_session_id: {
      type: Schema.Types.ObjectId,
      ref: 'PresenceSession',
      default: null,
    },
    last_presence_source: {
      type: String,
      enum: ['heartbeat', 'logout', 'reaper'],
      default: null,
    },
    notification_preferences: {
      case_assigned: {
        enabled: { type: Boolean, default: true },
      },
      report_submitted: {
        enabled: { type: Boolean, default: true },
      },
      report_signed_off: {
        enabled: { type: Boolean, default: true },
      },
    },
  },
  {
    timestamps: true,
  }
);

// Compound index for hospital + email uniqueness within hospital
userSchema.index({ hospital_id: 1, email: 1 });

// Index for queries filtering by hospital and role
userSchema.index({ hospital_id: 1, role: 1 });

// Index for finding users created by specific user
userSchema.index({ created_by: 1 });

// Index supporting the coordinator "who is online" query (role + hospital + presence)
userSchema.index({ role: 1, hospital_id: 1, presence_status: 1 });

// Pre-save middleware to ensure email uniqueness
userSchema.pre('save', async function (next) {
  if (this.isNew || this.isModified('email')) {
    const existingUser = await mongoose.model('User').findOne({
      email: this.email,
      _id: { $ne: this._id } // Exclude current document if updating
    });

    if (existingUser) {
      throw new Error('Email already exists');
    }
  }
  next();
});

// Instance method to check if user has specific role
userSchema.methods.hasRole = function (role: string): boolean {
  return this.role === role;
};

// Static method to find users by hospital
userSchema.statics.findByHospital = function (hospitalId: string) {
  return this.find({ hospital_id: hospitalId, is_active: true });
};

// Static method to find users created by a specific user
userSchema.statics.findCreatedBy = function (creatorId: string) {
  return this.find({ created_by: creatorId, is_active: true });
};

export const User = mongoose.model<IUser>('User', userSchema);
