import mongoose, { Schema, Document } from "mongoose";

export interface ICaseShareLink extends Document {
    _id: mongoose.Types.ObjectId;
    token: string;
    case_id: mongoose.Types.ObjectId;
    hospital_id: mongoose.Types.ObjectId;
    created_by: mongoose.Types.ObjectId;
    revoked: boolean;
    createdAt: Date;
    updatedAt: Date;
}

const caseShareLinkSchema = new Schema<ICaseShareLink>(
    {
        token: {
            type: String,
            required: true,
            unique: true,
            index: true,
        },
        case_id: {
            type: Schema.Types.ObjectId,
            ref: 'Case',
            required: true,
            index: true,
        },
        hospital_id: {
            type: Schema.Types.ObjectId,
            ref: 'Hospital',
            required: true,
        },
        created_by: {
            type: Schema.Types.ObjectId,
            ref: 'User',
            required: true,
        },
        revoked: {
            type: Boolean,
            default: false,
        },
    },
    {
        timestamps: true,
        collection: 'case_share_links',
    }
);

export const CaseShareLink = mongoose.model<ICaseShareLink>('CaseShareLink', caseShareLinkSchema);

export default CaseShareLink;
