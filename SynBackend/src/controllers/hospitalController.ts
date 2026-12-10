import type { Request, Response } from 'express';
import { Hospital } from '../models/hospitalModel.js';
import type { IHospitalRequest } from '../types/types.js';


const addNewHospital = async (req: Request, res: Response) => {
    try {
        const { name, pac_name, address, phone, email, subscription } = req.body as any;

        if (!name || !address || !phone) {
            return res.status(400).json({
                success: false,
                message: 'Missing required fields: name, address, phone'
            });
        }

        const normalizedName = String(name).trim();
        const normalizedPacName = String(pac_name || name).trim();

        // Avoid duplicate hospital rows that differ only by casing/spaces.
        const existingHospital = await Hospital.findOne({
            $or: [
                { name: { $regex: `^${normalizedName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: 'i' } },
                { pac_name: { $regex: `^${normalizedPacName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`, $options: 'i' } },
            ]
        }).lean();

        if (existingHospital) {
            return res.status(409).json({
                success: false,
                message: 'Hospital with same name/PACS name already exists',
                data: {
                    existing_hospital_id: existingHospital._id,
                    existing_name: (existingHospital as any).name,
                    existing_pac_name: (existingHospital as any).pac_name,
                },
            });
        }

        const hospitalData: any = {
            name: normalizedName,
            pac_name: normalizedPacName,
            address,
            phone,
            email,
            subscription: subscription || 'basic',
        };


        const hospital = await Hospital.create(hospitalData);

        return res.status(201).json({
            success: true,
            message: 'Hospital created successfully',
            data: hospital,
        });
    } catch (error) {
        console.error('Error creating hospital:', error);
        return res.status(500).json({
            success: false,
            message: 'Internal server error',
            error: error instanceof Error ? error.message : 'Unknown error'
        });
    }
};

const getHospitalStats = async (req: Request, res: Response) => {
    try {
        const { active_hospital, active_hospitals, start_date, end_date } = req.body;

        const userHospitalIds = Array.isArray(req.user?.hospital_id)
            ? req.user.hospital_id
            : req.user?.hospital_id
                ? [req.user.hospital_id]
                : [];
        const managedHospitals = userHospitalIds.map((id: any) => id.toString());

        if (managedHospitals.length === 0) {
            return res.status(403).json({
                success: false,
                message: 'No hospitals are available for this user'
            });
        }

        // Support multi-hospital: active_hospitals (array) takes priority over active_hospital (string)
        let hospitalFilter: any;
        if (Array.isArray(active_hospitals) && active_hospitals.length > 0) {
            // Filter to only allowed hospitals
            const valid = active_hospitals.filter((id: string) => managedHospitals.includes(id.toString()));
            hospitalFilter = valid.length === 1 ? valid[0] : { $in: valid.length > 0 ? valid : managedHospitals };
        } else if (active_hospital && managedHospitals.includes(active_hospital.toString())) {
            hospitalFilter = active_hospital;
        } else {
            // "All" — use all managed hospitals
            hospitalFilter = managedHospitals.length === 1 ? managedHospitals[0] : { $in: managedHospitals };
        }

        // Import DicomCase model
        const { DicomCase } = await import('../models/dicomCaseModel.js');

        // Build base filter with optional date range (case_date is YYYYMMDD string)
        const baseFilter: any = { hospital_id: hospitalFilter };
        if (start_date || end_date) {
            baseFilter.case_date = {};
            if (start_date) baseFilter.case_date.$gte = start_date.replace(/-/g, '');
            if (end_date) baseFilter.case_date.$lte = end_date.replace(/-/g, '');
        }

        // Fetch all stats in parallel for better performance
        const [
            assignedCases,
            unassignedCases,
            criticalCases,
            reportedCases,
            unreportedCases,
            draftedCases
        ] = await Promise.all([
            DicomCase.countDocuments({
                ...baseFilter,
                assigned_to: { $ne: null }
            }),

            DicomCase.countDocuments({
                ...baseFilter,
                assigned_to: null
            }),

            DicomCase.countDocuments({
                ...baseFilter,
                case_type: 'Critical'
            }),

            DicomCase.countDocuments({
                ...baseFilter,
                attached_report: { $ne: null }
            }),

            DicomCase.countDocuments({
                ...baseFilter,
                $or: [
                    { attached_report: null },
                    { attached_report: { $exists: false } }
                ]
            }),

            DicomCase.countDocuments({
                ...baseFilter,
                reporting_status: 'drafted'
            })
        ]);

        const stats = {
            total_assigned_cases: assignedCases,
            total_unassigned_cases: unassignedCases,
            total_critical_cases: criticalCases,
            total_reported_cases: reportedCases,
            total_unreported_cases: unreportedCases,
            total_drafted_cases: draftedCases,
        };

        return res.status(200).json({
            success: true,
            message: 'Hospital stats fetched successfully',
            data: {
                ...stats,
            }
        });
    } catch (error) {
        console.error('Error fetching hospital stats:', error);
        return res.status(500).json({
            success: false,
            message: 'Internal server error',
            error: error instanceof Error ? error.message : 'Unknown error'
        });
    }
};

export { addNewHospital, getHospitalStats };