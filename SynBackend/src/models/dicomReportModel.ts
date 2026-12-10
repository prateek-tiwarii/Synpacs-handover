import mongoose, { Schema, Document } from 'mongoose';

export interface IReportVersion {
    version_number: number;
    content: Record<string, any>;
    content_html: string;
    content_plain_text: string;
    title: string;
    impression?: string;
    modified_by: mongoose.Types.ObjectId;
    modified_at: Date;
    change_description?: string;
}

export interface IReportAddendum {
    text: string;
    added_by: mongoose.Types.ObjectId;
    added_at: Date;
}

export interface IReportSignatureBlock {
    doctor_name: string;
    degree?: string;
    registration_number?: string;
    signature_url?: string;
    signed_at: Date;
}

export interface IReport extends Document {
    case_id: mongoose.Types.ObjectId;
    hospital_id: mongoose.Types.ObjectId;

    // Content
    content: Record<string, any>; // Lexical JSON
    content_html: string;
    content_plain_text: string;

    // Metadata
    title: string;
    template_id?: mongoose.Types.ObjectId;

    // Versioning
    version: number;
    version_history: IReportVersion[];

    reporting_status: string;
    addendums: IReportAddendum[];
    signature_block?: IReportSignatureBlock;

    // Audit
    created_by: mongoose.Types.ObjectId;
    reviewed_by?: mongoose.Types.ObjectId;
    signed_off_by?: mongoose.Types.ObjectId;
    reviewed_at?: Date;
    signed_off_at?: Date;

    created_at: Date;
    updated_at: Date;
}

const ReportSchema = new Schema<IReport>(
    {
        case_id: {
            type: Schema.Types.ObjectId,
            ref: 'Case',
            required: true,
        },
        hospital_id: {
            type: Schema.Types.ObjectId,
            ref: 'Hospital',
            required: true,
        },

        // Content
        content: {
            type: Schema.Types.Mixed,
            required: true,
        },
        content_html: {
            type: String,
            default: '',
        },
        content_plain_text: {
            type: String,
            default: '',
        },

        // Metadata
        title: {
            type: String,
            required: true,
            trim: true,
        },
        template_id: {
            type: Schema.Types.ObjectId,
            ref: 'ReportTemplate',
        },

        // Versioning
        version: {
            type: Number,
            default: 1,
        },
        version_history: {
            type: [
                {
                    version_number: { type: Number, required: true },
                    content: { type: Schema.Types.Mixed, required: true },
                    content_html: { type: String, default: '' },
                    content_plain_text: { type: String, default: '' },
                    title: { type: String, required: true },
                    impression: String,
                    modified_by: { type: Schema.Types.ObjectId, ref: 'User', required: true },
                    modified_at: { type: Date, default: Date.now },
                    change_description: String,
                },
            ],
            default: [],
        },
        reporting_status: {
            type: String,
            enum: ['drafted', 'unreported', 'reviewed', 'signed_off'],
            default: 'unreported',
        },
        addendums: {
            type: [
                {
                    text: { type: String, required: true, trim: true },
                    added_by: { type: Schema.Types.ObjectId, ref: 'User', required: true },
                    added_at: { type: Date, default: Date.now, required: true },
                },
            ],
            default: [],
        },
        signature_block: {
            doctor_name: { type: String },
            degree: { type: String },
            registration_number: { type: String },
            signature_url: { type: String },
            signed_at: { type: Date },
        },
        // Audit
        created_by: {
            type: Schema.Types.ObjectId,
            ref: 'User',
            required: true,
        },
        reviewed_by: {
            type: Schema.Types.ObjectId,
            ref: 'User',
        },
        signed_off_by: {
            type: Schema.Types.ObjectId,
            ref: 'User',
        },
        reviewed_at: Date,
        signed_off_at: Date,
    },
    {
        timestamps: {
            createdAt: 'created_at',
            updatedAt: 'updated_at',
        },
        collection: 'reports',
    }
);

ReportSchema.index({ case_id: 1 });
ReportSchema.index({ hospital_id: 1, is_draft: 1 });
ReportSchema.index({ hospital_id: 1, created_at: -1 });

export const Report = mongoose.model<IReport>('Report', ReportSchema);
