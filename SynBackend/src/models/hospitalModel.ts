import mongoose, { Document, Schema } from "mongoose";

// TypeScript interface for type safety
export interface IHospital extends Document {
    _id: mongoose.Types.ObjectId;
    name: string;
    pac_name: string;
    address: string;
    phone: string;
    email?: string;
    subscription: {
        plan: 'basic' | 'premium' | 'enterprise';
    };
}

const hospitalSchema = new Schema<IHospital>(
    {
        name: {
            type: String,
            required: [true, 'Hospital name is required'],
            trim: true,
            minlength: [3, 'Hospital name must be at least 3 characters'],
            maxlength: [100, 'Hospital name cannot exceed 100 characters'],
        },
        pac_name: {
            type: String,
            required: [true, 'PACS name is required'],
            trim: true,
            minlength: [3, 'PACS name must be at least 3 characters'],
            maxlength: [100, 'PACS name cannot exceed 100 characters'],
        },
        address: {
            type: String,
            required: [true, 'Address is required'],
            trim: true,
        },
        phone: {
            type: String,
            required: [true, 'Phone number is required'],
            trim: true,
            match: [/^[0-9]{10,15}$/, 'Please provide a valid phone number'],
        },
        email: {
            type: String,
            trim: true,
            lowercase: true,
            match: [/^\S+@\S+\.\S+$/, 'Please provide a valid email'],
        },
        subscription: {
            type: String,
            enum: {
                values: ['basic', 'premium', 'enterprise'],
                message: '{VALUE} is not a valid subscription plan',
                default: 'basic',
            }
        },
    },
    {
        timestamps: true
    }

);

// Indexes for better query performance
hospitalSchema.index({ name: 1 });
hospitalSchema.index({ pac_name: 1 }); // For DICOM hospital matching
hospitalSchema.index({ 'subscription.status': 1 });
hospitalSchema.index({ is_active: 1 });


export const Hospital = mongoose.model<IHospital>('Hospital', hospitalSchema);