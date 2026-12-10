import mongoose, { Document, Schema } from "mongoose";

export interface IAutomationRule extends Document {
    _id: mongoose.Types.ObjectId;
    rule_name: string;
    is_active: boolean;
    center_ids: mongoose.Types.ObjectId[];
    modalities: string[];
    priorities: string[];
    case_types: string[];
    case_descriptions: string[];
    schedule: {
        start_date?: Date | null;
        end_date?: Date | null;
        start_time?: string | null;
        end_time?: string | null;
        all_time: boolean;
    };
    assignment: {
        doctor_id: mongoose.Types.ObjectId;
        case_mode: 'count' | 'any' | 'all';
        case_count?: number | null;
    };
    created_by: mongoose.Types.ObjectId;
    updated_by?: mongoose.Types.ObjectId;
    createdAt: Date;
    updatedAt: Date;
}

const scheduleSchema = new Schema(
    {
        start_date: { type: Date, default: null },
        end_date: { type: Date, default: null },
        start_time: { type: String, default: null },
        end_time: { type: String, default: null },
        all_time: { type: Boolean, default: false },
    },
    { _id: false }
);

const assignmentSchema = new Schema(
    {
        doctor_id: {
            type: Schema.Types.ObjectId,
            ref: 'User',
            required: [true, 'Doctor is required'],
        },
        case_mode: {
            type: String,
            enum: ['count', 'any', 'all'],
            required: true,
            default: 'count',
        },
        case_count: { type: Number, default: null, min: 1 },
    },
    { _id: false }
);

const automationRuleSchema = new Schema<IAutomationRule>(
    {
        rule_name: {
            type: String,
            required: [true, 'Rule name is required'],
            trim: true,
            minlength: [1, 'Rule name cannot be empty'],
            maxlength: [120, 'Rule name cannot exceed 120 characters'],
        },
        is_active: { type: Boolean, default: true },
        center_ids: {
            type: [{ type: Schema.Types.ObjectId, ref: 'Hospital' }],
            validate: {
                validator: (arr: any[]) => Array.isArray(arr) && arr.length > 0,
                message: 'At least one center must be selected',
            },
        },
        modalities: { type: [String], default: [] },
        priorities: { type: [String], default: [] },
        case_types: { type: [String], default: [] },
        case_descriptions: { type: [String], default: [] },
        schedule: { type: scheduleSchema, default: () => ({ all_time: false }) },
        assignment: { type: assignmentSchema, required: true },
        created_by: {
            type: Schema.Types.ObjectId,
            ref: 'User',
            required: true,
        },
        updated_by: {
            type: Schema.Types.ObjectId,
            ref: 'User',
            default: null,
        },
    },
    { timestamps: true, collection: 'automation_rules' }
);

automationRuleSchema.index({ center_ids: 1, is_active: 1 });
automationRuleSchema.index({ 'assignment.doctor_id': 1 });
automationRuleSchema.index({ created_by: 1 });

export const AutomationRule = mongoose.model<IAutomationRule>(
    'AutomationRule',
    automationRuleSchema
);
