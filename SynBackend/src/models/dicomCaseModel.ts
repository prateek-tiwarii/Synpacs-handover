import mongoose, { Schema, Document } from "mongoose";

export interface IDicomCase extends Document {
    _id: mongoose.Types.ObjectId;
    case_uid: string;              // Case Instance UID (unique identifier)
    patient_id: mongoose.Types.ObjectId; // Reference to DICOM_PATIENTS
    accession_number?: string;      // Accession Number
    case_date?: string;            // Date of Case (YYYYMMDD)
    case_time?: string;            // Time of Case (HHMMSS)
    modality?: string;              // Modality (CT, MR, XR, etc.)
    description?: string;           // Case Description
    body_part?: string;             // Body Part Examined
    hospital_id: mongoose.Types.ObjectId; // Reference to HOSPITALS
    status: string;                 // Status: Assigned, Unassigned
    case_type?: string;          // Case Type: Routine, Critical
    assigned_to?: mongoose.Types.ObjectId; // Reference to User
    isBookmarked?: boolean;         // Whether the case is bookmarked
    notes?: mongoose.Types.ObjectId[];  // References to Note collection
    attached_report?: mongoose.Types.ObjectId;
    flag_type?: string;   // Reference to Report collection
    reporting_status?: 'unreported' | 'drafted' | 'signed_off';  // Reporting Status
    patient_history?: string[];  // Array of S3 URLs for patient history documents
}

const dicomCaseSchema = new Schema<IDicomCase>(
    {
        case_uid: {
            type: String,
            required: [true, 'Case Instance UID is required'],
            unique: true,
            trim: true,
            index: true,
        },
        patient_id: {
            type: Schema.Types.ObjectId,
            ref: 'DicomPatient',
            required: [true, 'Patient ID is required'],
            index: true,
        },
        accession_number: {
            type: String,
            trim: true,
            index: true,
        },
        case_date: {
            type: String,
            trim: true,
        },
        case_time: {
            type: String,
            trim: true,
        },
        modality: {
            type: String,
            trim: true,
            uppercase: true,
        },
        description: {
            type: String,
            trim: true,
        },
        body_part: {
            type: String,
            trim: true,
        },
        hospital_id: {
            type: Schema.Types.ObjectId,
            ref: 'Hospital',
            required: [true, 'Hospital ID is required'],
            index: true,
        },
        status: {
            type: String,
            enum: ['Assigned', 'Unassigned'],
            default: 'Unassigned',
        },
        case_type: {
            type: String,
            enum: ['Routine', 'Critical'],
            default: 'Routine',
        },

        assigned_to: {
            type: Schema.Types.ObjectId,
            ref: 'User',
            default: null,
        },
        isBookmarked: {
            type: Boolean,
            default: false,
        },
        notes: [{
            type: Schema.Types.ObjectId,
            ref: 'Note',
        }],
        attached_report: {
            type: Schema.Types.ObjectId,
            ref: 'Report',
            default: null,
        },
        reporting_status: {
            type: String,
            enum: ['unreported', 'drafted', 'signed_off'],
            default: 'unreported',
            index: true,
        },
        patient_history: {
            type: [String],
            default: [],
        },
    },
    {
        timestamps: true,
        collection: 'dicom_cases',
    }
);

// Compound indexes for efficient queries
dicomCaseSchema.index({ patient_id: 1, case_date: -1 });
dicomCaseSchema.index({ hospital_id: 1, case_date: -1 });
dicomCaseSchema.index({ accession_number: 1, hospital_id: 1 });

export const DicomCase = mongoose.model<IDicomCase>('Case', dicomCaseSchema);
