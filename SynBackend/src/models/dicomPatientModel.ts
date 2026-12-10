import mongoose, { Schema, Document } from "mongoose";

/**
 * DICOM_PATIENTS Collection
 * Represents patient information from DICOM metadata
 * Separate from workflow CASES (Patient model)
 */

export interface IDicomPatient extends Document {
    _id: mongoose.Types.ObjectId;
    patient_id: string;  // DICOM Patient ID
    name: string;        // Patient Name from DICOM
    sex?: string;        // Patient Sex (M/F/O)
    date_of_birth?: string; // Date of Birth
}

const dicomPatientSchema = new Schema<IDicomPatient>(
    {
        patient_id: {
            type: String,
            required: [true, 'DICOM Patient ID is required'],
            trim: true,
        },
        name: {
            type: String,
            required: [true, 'Patient name is required'],
            trim: true,
        },
        sex: {
            type: String,
            enum: ['M', 'F', 'O', 'Unknown'],
            trim: true,
        },
        date_of_birth: {
            type: String,
            trim: true,
        },
    },
    {
        timestamps: true,
        collection: 'dicom_patients',
    }
);

// Indexes for efficient queries
dicomPatientSchema.index({ patient_id: 1 }, { unique: true });
dicomPatientSchema.index({ name: 1 });

export const DicomPatient = mongoose.model<IDicomPatient>('DicomPatient', dicomPatientSchema);
