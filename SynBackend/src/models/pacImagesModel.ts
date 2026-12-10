import mongoose from "mongoose";

const pacImagesSchema = new mongoose.Schema({
    s3_url: {
        type: String,
        required: true
    },
    timestamp: {
        type: String,
    },
    patient: {
        id: { type: String, required: true },
        name: { type: String, required: true },
        sex: { type: String },
        date_of_birth: { type: String },
        age: { type: String }
    },
    case: {
        case_uid: { type: String, required: true },
        accession_number: { type: String },
        date: { type: String },
        time: { type: String },
        description: { type: String },
        modality: { type: String },
        body_part: { type: String },
        treatment_type: { type: String },
        referring_physician: { type: String }
    },
    series: {
        series_uid: { type: String, required: true },
        series_number: { type: Number },
        description: { type: String },
        instance_count: { type: Number }
    },
    hospital: {
        name: { type: String, required: true },
        department: { type: String },
        timezone: { type: String }
    },
    scanner: {
        manufacturer: { type: String },
        model: { type: String },
        software_version: { type: String }
    }
}, {
    timestamps: true
})

const PacImages = mongoose.model("pac_images", pacImagesSchema)

export default PacImages
