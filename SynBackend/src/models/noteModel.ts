import mongoose, { Schema, Document } from "mongoose";

/**
 * NOTES Collection
 * Stores notes associated with DICOM cases
 */

export interface INote extends Document {
    _id: mongoose.Types.ObjectId;
    case_id: mongoose.Types.ObjectId;  // Reference to DicomCase
    note: string;
    flag_type: string;
    user_id: mongoose.Types.ObjectId;   // Reference to User who created the note
    created_at: Date;
    updated_at: Date;
}

const noteSchema = new Schema<INote>(
    {
        case_id: {
            type: Schema.Types.ObjectId,
            ref: 'DicomCase',
            required: [true, 'Case ID is required'],
            index: true,
        },
        note: {
            type: String,
            required: [true, 'Note content is required'],
            trim: true,
        },
        flag_type: {
            type: String,
            enum: ['urgent', 'routine', 'info', 'warning', 'error', 'bookmark_note'],
            default: 'routine',
        },
        user_id: {
            type: Schema.Types.ObjectId,
            ref: 'User',
            required: [true, 'User ID is required'],
            index: true,
        },
    },
    {
        timestamps: { createdAt: 'created_at', updatedAt: 'updated_at' },
        collection: 'notes',
    }
);

// Index for efficient queries
noteSchema.index({ case_id: 1, created_at: -1 });

export const Note = mongoose.model<INote>('Note', noteSchema);
