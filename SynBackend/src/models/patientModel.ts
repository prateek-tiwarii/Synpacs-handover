import mongoose, { Schema } from "mongoose";


const patientNoteSchema = new Schema({
    note: {
        type: String,
        required: true
    },
    flag_type: {
        type: String,
        enum: ['warning', 'error', 'info'],
        required: true
    },
    created_by: {
        type: Schema.Types.ObjectId,
        ref: 'User',
    }
}, { timestamps: true });

const patientDocsSchema = new Schema({
    title: {
        type: String,
        required: true
    },
    description: {
        type: String,
    },
    file_url: {
        type: String,
    },
    patient_id: {
        type: Schema.Types.ObjectId,
        ref: 'Patient',
        required: true
    },
    uploaded_by: {
        type: Schema.Types.ObjectId,
        ref: 'User',
    }
}, { timestamps: true });

const patientSchema = new Schema({
    pac_patinet_id: {
        type: String,
        required: true
    },
    name: {
        type: String,
    },
    dob: {
        type: String,
    },
    hospital_id: {
        type: Schema.Types.ObjectId,
        ref: 'Hospital',
    },
    patient_type: {
        type: String,
        default: 'General'
    },
    priority: {
        type: String,
        enum: ['Critical', 'High', 'Medium', 'Low'],
        default: 'Medium'
    },
    time: {
        type: Date,
    },
    sex: {
        type: String,
        enum: ['M', 'F', 'O', 'Other'],
    },
    age: {
        type: String,
    },
    center: {
        type: String,
    },
    case: {
        case_uid: { type: String },
        body_part: { type: String },
    },
    treatment_type: {
        type: String,
    },
    date_of_capture: {
        type: Date,
    },
    referring_doctor: {
        type: String,
    },
    accession_number: {
        type: String,
    },
    // Reference to DICOM Cases (CASES can have multiple cases)
    dicom_cases: [{
        type: Schema.Types.ObjectId,
        ref: 'Case'
    }],
    status: {
        type: String,
        enum: ['Unreported', 'In Progress', 'Reported', 'Verified'],
        default: 'Unreported'
    },
    assigned_to: {
        type: Schema.Types.ObjectId,
        ref: 'User',
        default: null
    },
    notes: [patientNoteSchema],
    docs: [patientDocsSchema],
}, { timestamps: true });

const Patient = mongoose.model('Patient', patientSchema);

export default Patient;