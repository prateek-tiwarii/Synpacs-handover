import type { Request, Response } from "express";
import mongoose from "mongoose";
import { AutomationRule } from "../models/automationRuleModel.js";
import { User } from "../models/authModel.js";
import { Hospital } from "../models/hospitalModel.js";

const getUserHospitalIds = (req: Request): string[] => {
    const raw = req.user?.hospital_id;
    const arr = Array.isArray(raw) ? raw : raw ? [raw] : [];
    return arr.map((id: any) => id.toString());
};

const VALID_MODALITIES = ['ALL', 'CT', 'MRI', 'CR', 'USG', 'DX', 'NM', 'ECHO'];
const VALID_PRIORITIES = ['Routine', 'Critical'];
const VALID_CASE_MODES = ['count', 'any', 'all'];

const sanitizeStringArray = (raw: any, allow?: string[]): string[] => {
    if (!Array.isArray(raw)) return [];
    const cleaned = raw
        .map((v) => (typeof v === 'string' ? v.trim() : ''))
        .filter((v) => v.length > 0);
    if (!allow) return Array.from(new Set(cleaned));
    return Array.from(new Set(cleaned.filter((v) => allow.includes(v))));
};

const toObjectIdArray = (raw: any): mongoose.Types.ObjectId[] => {
    if (!Array.isArray(raw)) return [];
    const ids: mongoose.Types.ObjectId[] = [];
    for (const v of raw) {
        if (typeof v === 'string' && mongoose.Types.ObjectId.isValid(v)) {
            ids.push(new mongoose.Types.ObjectId(v));
        }
    }
    return ids;
};

const buildRulePayload = async (req: Request): Promise<
    | { ok: true; payload: any }
    | { ok: false; status: number; message: string }
> => {
    const {
        rule_name,
        is_active,
        center_ids,
        modalities,
        priorities,
        case_types,
        case_descriptions,
        schedule,
        assignment,
    } = req.body || {};

    if (typeof rule_name !== 'string' || !rule_name.trim()) {
        return { ok: false, status: 400, message: 'rule_name is required' };
    }

    const centers = toObjectIdArray(center_ids);
    if (centers.length === 0) {
        return { ok: false, status: 400, message: 'At least one valid center is required' };
    }

    const userHospitalIds = new Set(getUserHospitalIds(req));
    const allAllowed = centers.every((c) => userHospitalIds.has(c.toString()));
    if (req.user?.role !== 'super_coordinator' && !allAllowed) {
        return {
            ok: false,
            status: 403,
            message: 'You can only create rules for centers assigned to you',
        };
    }

    if (!assignment || typeof assignment !== 'object') {
        return { ok: false, status: 400, message: 'assignment is required' };
    }
    const { doctor_id, case_mode, case_count } = assignment;
    if (!doctor_id || !mongoose.Types.ObjectId.isValid(doctor_id)) {
        return { ok: false, status: 400, message: 'assignment.doctor_id is required' };
    }
    if (!VALID_CASE_MODES.includes(case_mode)) {
        return {
            ok: false,
            status: 400,
            message: `assignment.case_mode must be one of ${VALID_CASE_MODES.join(', ')}`,
        };
    }
    let parsedCount: number | null = null;
    if (case_mode === 'count') {
        const n = Number(case_count);
        if (!Number.isFinite(n) || n <= 0) {
            return {
                ok: false,
                status: 400,
                message: 'assignment.case_count must be a positive number when case_mode is count',
            };
        }
        parsedCount = Math.floor(n);
    }

    const doctor = await User.findOne({ _id: doctor_id, role: 'doctor' });
    if (!doctor) {
        return { ok: false, status: 400, message: 'Doctor not found' };
    }
    const doctorHospitalIds = (Array.isArray(doctor.hospital_id) ? doctor.hospital_id : [doctor.hospital_id])
        .filter(Boolean)
        .map((id: any) => id.toString());
    const doctorBelongsToCenter = centers.some((c) => doctorHospitalIds.includes(c.toString()));
    if (!doctorBelongsToCenter) {
        return {
            ok: false,
            status: 400,
            message: 'Selected doctor does not belong to any of the selected centers',
        };
    }

    const sched = schedule && typeof schedule === 'object' ? schedule : {};
    const parsedSchedule = {
        start_date: sched.start_date ? new Date(sched.start_date) : null,
        end_date: sched.end_date ? new Date(sched.end_date) : null,
        start_time: typeof sched.start_time === 'string' && sched.start_time ? sched.start_time : null,
        end_time: typeof sched.end_time === 'string' && sched.end_time ? sched.end_time : null,
        all_time: !!sched.all_time,
    };

    const payload = {
        rule_name: rule_name.trim(),
        is_active: is_active === undefined ? true : !!is_active,
        center_ids: centers,
        modalities: sanitizeStringArray(modalities, VALID_MODALITIES),
        priorities: sanitizeStringArray(priorities, VALID_PRIORITIES),
        case_types: sanitizeStringArray(case_types),
        case_descriptions: sanitizeStringArray(case_descriptions),
        schedule: parsedSchedule,
        assignment: {
            doctor_id: new mongoose.Types.ObjectId(doctor_id),
            case_mode,
            case_count: parsedCount,
        },
    };

    return { ok: true, payload };
};

const createAutomationRule = async (req: Request, res: Response) => {
    try {
        const built = await buildRulePayload(req);
        if (!built.ok) {
            return res.status(built.status).json({ success: false, message: built.message });
        }

        const rule = await AutomationRule.create({
            ...built.payload,
            created_by: req.user?._id,
        });

        res.status(201).json({
            success: true,
            message: 'Automation rule created',
            data: rule,
        });
    } catch (error) {
        console.error('Error creating automation rule:', error);
        res.status(500).json({
            success: false,
            message: 'Internal server error',
            error: error instanceof Error ? error.message : 'Unknown error',
        });
    }
};

const updateAutomationRule = async (req: Request, res: Response) => {
    try {
        const id = req.params.id;
        if (!id || !mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ success: false, message: 'Invalid rule id' });
        }

        const existing = await AutomationRule.findById(id);
        if (!existing) {
            return res.status(404).json({ success: false, message: 'Rule not found' });
        }

        const userHospitalIds = new Set(getUserHospitalIds(req));
        const existingInUserScope = existing.center_ids.some((c) =>
            userHospitalIds.has(c.toString())
        );
        if (req.user?.role !== 'super_coordinator' && !existingInUserScope) {
            return res.status(403).json({ success: false, message: 'Not allowed to edit this rule' });
        }

        const built = await buildRulePayload(req);
        if (!built.ok) {
            return res.status(built.status).json({ success: false, message: built.message });
        }

        existing.set({
            ...built.payload,
            updated_by: req.user?._id,
        });
        await existing.save();

        res.status(200).json({
            success: true,
            message: 'Automation rule updated',
            data: existing,
        });
    } catch (error) {
        console.error('Error updating automation rule:', error);
        res.status(500).json({
            success: false,
            message: 'Internal server error',
            error: error instanceof Error ? error.message : 'Unknown error',
        });
    }
};

const toggleAutomationRule = async (req: Request, res: Response) => {
    try {
        const id = req.params.id;
        if (!id || !mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ success: false, message: 'Invalid rule id' });
        }

        const existing = await AutomationRule.findById(id);
        if (!existing) {
            return res.status(404).json({ success: false, message: 'Rule not found' });
        }

        const userHospitalIds = new Set(getUserHospitalIds(req));
        const inScope = existing.center_ids.some((c) => userHospitalIds.has(c.toString()));
        if (req.user?.role !== 'super_coordinator' && !inScope) {
            return res.status(403).json({ success: false, message: 'Not allowed to toggle this rule' });
        }

        const next = typeof req.body?.is_active === 'boolean'
            ? req.body.is_active
            : !existing.is_active;

        existing.is_active = next;
        existing.updated_by = req.user?._id;
        await existing.save();

        res.status(200).json({
            success: true,
            message: `Rule ${next ? 'activated' : 'deactivated'}`,
            data: existing,
        });
    } catch (error) {
        console.error('Error toggling automation rule:', error);
        res.status(500).json({
            success: false,
            message: 'Internal server error',
            error: error instanceof Error ? error.message : 'Unknown error',
        });
    }
};

const deleteAutomationRule = async (req: Request, res: Response) => {
    try {
        const id = req.params.id;
        if (!id || !mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({ success: false, message: 'Invalid rule id' });
        }

        const existing = await AutomationRule.findById(id);
        if (!existing) {
            return res.status(404).json({ success: false, message: 'Rule not found' });
        }

        const userHospitalIds = new Set(getUserHospitalIds(req));
        const inScope = existing.center_ids.some((c) => userHospitalIds.has(c.toString()));
        if (req.user?.role !== 'super_coordinator' && !inScope) {
            return res.status(403).json({ success: false, message: 'Not allowed to delete this rule' });
        }

        await existing.deleteOne();

        res.status(200).json({ success: true, message: 'Automation rule deleted' });
    } catch (error) {
        console.error('Error deleting automation rule:', error);
        res.status(500).json({
            success: false,
            message: 'Internal server error',
            error: error instanceof Error ? error.message : 'Unknown error',
        });
    }
};

const listAutomationRules = async (req: Request, res: Response) => {
    try {
        const { hospital_id } = req.query;
        const userHospitalIds = getUserHospitalIds(req);

        const filter: any = {};
        if (typeof hospital_id === 'string' && hospital_id) {
            if (!mongoose.Types.ObjectId.isValid(hospital_id)) {
                return res.status(400).json({ success: false, message: 'Invalid hospital_id' });
            }
            if (req.user?.role !== 'super_coordinator' && !userHospitalIds.includes(hospital_id)) {
                return res.status(403).json({ success: false, message: 'Not allowed for this hospital' });
            }
            filter.center_ids = new mongoose.Types.ObjectId(hospital_id);
        } else if (req.user?.role !== 'super_coordinator') {
            filter.center_ids = { $in: userHospitalIds.map((id) => new mongoose.Types.ObjectId(id)) };
        }

        const rules = await AutomationRule.find(filter)
            .populate('center_ids', 'name')
            .populate('assignment.doctor_id', 'full_name email')
            .sort({ updatedAt: -1 });

        res.status(200).json({
            success: true,
            message: 'Automation rules fetched',
            count: rules.length,
            data: rules,
        });
    } catch (error) {
        console.error('Error listing automation rules:', error);
        res.status(500).json({
            success: false,
            message: 'Internal server error',
            error: error instanceof Error ? error.message : 'Unknown error',
        });
    }
};

/**
 * Used by the pusher (and any downstream image-ingestion service) to fetch
 * the set of active automation rules for a given hospital. Returns raw IDs so
 * the caller can route cases to the correct doctor without extra lookups.
 */
const getAutomationRulesByHospital = async (req: Request, res: Response) => {
    try {
        const hospital_id = req.params.hospital_id;
        if (!hospital_id || !mongoose.Types.ObjectId.isValid(hospital_id)) {
            return res.status(400).json({ success: false, message: 'Invalid hospital_id' });
        }

        const hospitalExists = await Hospital.exists({ _id: hospital_id });
        if (!hospitalExists) {
            return res.status(404).json({ success: false, message: 'Hospital not found' });
        }

        const rules = await AutomationRule.find({
            center_ids: new mongoose.Types.ObjectId(hospital_id),
            is_active: true,
        })
            .populate('assignment.doctor_id', 'full_name email')
            .sort({ updatedAt: -1 })
            .lean();

        res.status(200).json({
            success: true,
            message: 'Automation rules for hospital fetched',
            count: rules.length,
            data: rules,
        });
    } catch (error) {
        console.error('Error fetching rules by hospital:', error);
        res.status(500).json({
            success: false,
            message: 'Internal server error',
            error: error instanceof Error ? error.message : 'Unknown error',
        });
    }
};

export {
    createAutomationRule,
    updateAutomationRule,
    toggleAutomationRule,
    deleteAutomationRule,
    listAutomationRules,
    getAutomationRulesByHospital,
};
