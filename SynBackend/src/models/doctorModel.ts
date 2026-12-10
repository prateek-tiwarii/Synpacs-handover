import { Schema, model } from "mongoose";

const doctorAvailabilitySchema = new Schema({
    available_days: {
        type: [String],
        enum: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'],
        required: true
    },
    available_times: {
        type: [String],
        required: true
    },
    on_call: {
        type: Boolean,
        default: false
    }
}, { timestamps: true });

const assignedPatientSchema = new Schema({
    patient_id: {
        type: Schema.Types.ObjectId,
        ref: 'Patient',
        required: true
    },
    assigned_on: {
        type: Date,
        default: Date.now,
        required: true
    },
    assigned_by: {
        type: Schema.Types.ObjectId,
        ref: 'User',
        required: true
    }
}, { _id: false });

const doctorSchema = new Schema({
    doctor_id: {
        type: Schema.Types.ObjectId,
        ref: 'User',
        required: true
    },
    availability: [doctorAvailabilitySchema],
    bookmarked_cases: [Schema.Types.ObjectId],
    speciality: {
        type: String,
        required: true
    },
    qualification: {
        type: String,
        required: true
    },
    medical_registration_number: {
        type: String,
        required: true
    },
    scope: {
        type: String,
        required: true
    },
    signature_url: {
        type: String,
        default: null
    },
    note: {
        type: String,
        trim: true,
        default: null
    },
    assignedPatients: [assignedPatientSchema]
}, { timestamps: true });

const Doctor = model('Doctor', doctorSchema);

export default Doctor;
