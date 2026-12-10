import mongoose, { Schema, Document } from "mongoose";

/**
 * DICOM_SERIES Collection
 * Represents a series within a DICOM case
 * A case can have multiple series (e.g., different sequences or acquisitions)
 */

export interface IDicomSeries extends Document {
    _id: mongoose.Types.ObjectId;
    series_uid: string;              // Series Instance UID (unique identifier)
    case_id: mongoose.Types.ObjectId; // Reference to DICOM_CASES
    series_number?: number;          // Series Number
    description?: string;            // Series Description
    modality?: string;               // Modality (CT, MR, XR, etc.)
}

const dicomSeriesSchema = new Schema<IDicomSeries>(
    {
        series_uid: {
            type: String,
            required: [true, 'Series Instance UID is required'],
            unique: true,
            trim: true,
            index: true,
        },
        case_id: {
            type: Schema.Types.ObjectId,
            ref: 'DicomCase',
            required: [true, 'Case ID is required'],
            index: true,
        },
        series_number: {
            type: Number,
            min: 0,
        },
        description: {
            type: String,
            trim: true,
        },
        modality: {
            type: String,
            trim: true,
            uppercase: true,
        },
    },
    {
        timestamps: true,
        collection: 'dicom_series',
    }
);

// Compound index for efficient case-based queries
dicomSeriesSchema.index({ case_id: 1, series_number: 1 });

export const DicomSeries = mongoose.model<IDicomSeries>('DicomSeries', dicomSeriesSchema);
