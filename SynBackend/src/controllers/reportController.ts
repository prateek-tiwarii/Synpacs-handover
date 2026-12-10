import type { Request, Response } from 'express';
import { Report } from '../models/dicomReportModel.js';
import { DicomCase } from '../models/dicomCaseModel.js';
import { DicomPatient } from '../models/dicomPatientModel.js';
import Doctor from '../models/doctorModel.js';
import { User } from '../models/authModel.js';
import { NotificationService } from '../notifications/service.js';
import mongoose from 'mongoose';

const normalizeText = (value: unknown): string | undefined => {
    if (typeof value !== 'string') return undefined;
    const trimmed = value.trim();
    return trimmed.length > 0 ? trimmed : undefined;
};

const formatUtcTimestamp = (date: Date): string => {
    return date.toISOString().replace('T', ' ').slice(0, 19) + ' UTC';
};

const escapeHtml = (value: string): string => {
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
};

const appendSignatureToHtml = (
    html: string,
    signature: {
        doctor_name: string;
        degree?: string;
        registration_number?: string;
        signature_url?: string;
        signed_at: Date;
    }
): string => {
    const degreeLine = signature.degree ? `<div>${escapeHtml(signature.degree)}</div>` : '';
    const registrationLine = signature.registration_number
        ? `<div>Reg No: ${escapeHtml(signature.registration_number)}</div>`
        : '';
    const signatureImage = signature.signature_url
        ? `<img src="${escapeHtml(signature.signature_url)}" alt="Digital Signature" style="max-height:64px;max-width:220px;" />`
        : '';

    const signatureBlock = `
<div style="margin-top:16px;border-top:1px solid #ccc;padding-top:10px;">
  <div><strong>Signed Off:</strong> ${escapeHtml(formatUtcTimestamp(signature.signed_at))}</div>
  ${signatureImage}
  <div><strong>${escapeHtml(signature.doctor_name)}</strong></div>
  ${degreeLine}
  ${registrationLine}
</div>`;

    return `${html || ''}${signatureBlock}`;
};

const appendSignatureToPlainText = (
    text: string,
    signature: {
        doctor_name: string;
        degree?: string;
        registration_number?: string;
        signed_at: Date;
    }
): string => {
    const degreeLine = signature.degree ? `\n${signature.degree}` : '';
    const registrationLine = signature.registration_number ? `\nReg No: ${signature.registration_number}` : '';
    return `${text || ''}\n\n--- Signed Off (${formatUtcTimestamp(signature.signed_at)}) ---\n${signature.doctor_name}${degreeLine}${registrationLine}`;
};

const appendAddendumToHtml = (html: string, addendumText: string, addedAt: Date): string => {
    const escaped = escapeHtml(addendumText).replace(/\n/g, '<br />');
    return `${html || ''}
<div style="margin-top:16px;border-top:1px dashed #999;padding-top:10px;">
  <div><strong>Addendum:</strong> ${escapeHtml(formatUtcTimestamp(addedAt))}</div>
  <div>${escaped}</div>
</div>`;
};

const appendAddendumToPlainText = (text: string, addendumText: string, addedAt: Date): string => {
    return `${text || ''}\n\n--- Addendum (${formatUtcTimestamp(addedAt)}) ---\n${addendumText}`;
};

const buildSignatureBlock = async (userId: mongoose.Types.ObjectId | string | undefined, fallbackName?: string) => {
    const signedAt = new Date();
    const fallbackDoctorName = normalizeText(fallbackName) || 'Doctor';

    if (!userId || !mongoose.Types.ObjectId.isValid(userId)) {
        return {
            doctor_name: fallbackDoctorName,
            signed_at: signedAt,
        };
    }

    const doctor = await Doctor.findOne({ doctor_id: userId })
        .populate('doctor_id', 'full_name')
        .select('qualification medical_registration_number signature_url doctor_id')
        .lean();

    const doctorNameFromProfile = normalizeText((doctor as any)?.doctor_id?.full_name);

    const signatureBlock: {
        doctor_name: string;
        degree?: string;
        registration_number?: string;
        signature_url?: string;
        signed_at: Date;
    } = {
        doctor_name: doctorNameFromProfile || fallbackDoctorName,
        signed_at: signedAt,
    };

    const degree = normalizeText((doctor as any)?.qualification);
    const registrationNumber = normalizeText((doctor as any)?.medical_registration_number);
    const signatureUrl = normalizeText((doctor as any)?.signature_url);

    if (degree) signatureBlock.degree = degree;
    if (registrationNumber) signatureBlock.registration_number = registrationNumber;
    if (signatureUrl) signatureBlock.signature_url = signatureUrl;

    return signatureBlock;
};



const createReport = async (req: Request, res: Response) => {

    try {
        const {
            case_id,
            content,
            content_html,
            content_plain_text,
            title,
            template_id,
            impression,
            hospital_id,
        } = req.body;



        // Validate required fields
        if (!case_id || !title || !content) {

            return res.status(400).json({
                success: false,
                message: 'Missing required fields: case_id, title, and content are required',
            });
        }

        const created_by = req.user?._id;
        if (!created_by) {
            console.log('❌ User not authenticated');
            return res.status(401).json({
                success: false,
                message: 'User not authenticated',
            });
        }

        // A report belongs to the case's hospital. The authenticated user
        // can be linked to multiple hospitals (req.user.hospital_id is an
        // array), so it must NOT be used directly as a single ObjectId.
        const dicomCase = await DicomCase.findById(case_id);
        if (!dicomCase) {
            return res.status(404).json({
                success: false,
                message: 'Case not found',
            });
        }

        const pickHospitalId = (
            value: any,
        ): mongoose.Types.ObjectId | undefined => {
            if (!value) return undefined;
            return Array.isArray(value) ? value[0] : value;
        };

        // Some legacy case documents store hospital_id as an array even
        // though the schema declares a single ObjectId, so normalize it
        // here too rather than passing the raw value straight through.
        const reportHospitalId =
            pickHospitalId(dicomCase.hospital_id) ||
            pickHospitalId(hospital_id) ||
            pickHospitalId(req.user?.hospital_id);
        if (!reportHospitalId) {
            console.log('❌ Hospital ID missing');
            return res.status(400).json({
                success: false,
                message: 'Hospital ID is required',
            });
        }

        const report = new Report({
            case_id,
            content,
            content_html: content_html || '',
            content_plain_text: content_plain_text || '',
            title,
            template_id,
            created_by,
            hospital_id: reportHospitalId,
            reporting_status: 'drafted',
        });

        await report.save();
        console.log('✅ Report saved:', report._id);

        // Update the case's attached_report field
        dicomCase.attached_report = report._id as mongoose.Types.ObjectId;
        dicomCase.reporting_status = 'drafted';
        await dicomCase.save();
        console.log('✅ Case updated with attached report and reporting_status');

        return res.status(201).json({
            success: true,
            message: 'Report created successfully',
            data: {
                _id: report._id,
                case_id: report.case_id,
                title: report.title,
                reporting_status: report.reporting_status,
                created_at: report.created_at,
            },
        });
    } catch (error: any) {
        console.error('❌ Error creating report:', error);
        console.error('Stack:', error.stack);
        return res.status(500).json({
            success: false,
            message: 'Failed to create report',
            error: error.message,
        });
    }
};


const getReportById = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;

        if (!id || !mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid report ID',
            });
        }

        const report = await Report.findById(id)
            .populate('created_by', 'full_name email')
            .populate('reviewed_by', 'full_name email')
            .populate('signed_off_by', 'full_name email')
            .lean();

        if (!report) {
            return res.status(404).json({
                success: false,
                message: 'Report not found',
            });
        }

        return res.status(200).json({
            success: true,
            message: 'Report fetched successfully',
            data: report,
        });
    } catch (error: any) {
        console.error('Error fetching report:', error);
        return res.status(500).json({
            success: false,
            message: 'Failed to fetch report',
            error: error.message,
        });
    }
};

/**
 * Get report by case ID
 * GET /api/v1/reports/case/:caseId
 */
const getReportByCaseId = async (req: Request, res: Response) => {
    try {
        const { caseId } = req.params;

        if (!caseId || !mongoose.Types.ObjectId.isValid(caseId)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid case ID',
            });
        }

        const report = await Report.findOne({ case_id: caseId })
            .populate('created_by', 'full_name email')
            .populate('reviewed_by', 'full_name email')
            .populate('signed_off_by', 'full_name email')
            .sort({ created_at: -1 })
            .lean();

        if (!report) {
            return res.status(404).json({
                success: false,
                message: 'Report not found for this case',
            });
        }

        return res.status(200).json({
            success: true,
            message: 'Report fetched successfully',
            data: report,
        });
    } catch (error: any) {
        console.error('Error fetching report by case ID:', error);
        return res.status(500).json({
            success: false,
            message: 'Failed to fetch report',
            error: error.message,
        });
    }
};

/**
 * Get all reports by case ID (multi-report workflow)
 * GET /api/v1/reports/case/:caseId/all
 */
const getReportsByCaseId = async (req: Request, res: Response) => {
    try {
        const { caseId } = req.params;

        if (!caseId || !mongoose.Types.ObjectId.isValid(caseId)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid case ID',
            });
        }

        const reports = await Report.find({ case_id: caseId })
            .populate('created_by', 'full_name email')
            .populate('reviewed_by', 'full_name email')
            .populate('signed_off_by', 'full_name email')
            .sort({ created_at: 1, _id: 1 })
            .lean();

        const formattedReports = reports.map((report, index) => ({
            ...report,
            report_number: index + 1,
            is_signed_off: report.reporting_status === 'signed_off',
            is_draft: report.reporting_status === 'drafted',
        }));

        return res.status(200).json({
            success: true,
            message: 'Case reports fetched successfully',
            count: formattedReports.length,
            data: formattedReports,
        });
    } catch (error: any) {
        console.error('Error fetching reports by case ID:', error);
        return res.status(500).json({
            success: false,
            message: 'Failed to fetch case reports',
            error: error.message,
        });
    }
};

/**
 * Get all reports with filters and pagination
 * POST /api/v1/reports/list
 */
const getReports = async (req: Request, res: Response) => {
    try {
        const { hospital_id, page, limit, filters } = req.body;

        const reportHospitalId = hospital_id || req.user?.hospital_id;
        if (!reportHospitalId) {
            return res.status(400).json({
                success: false,
                message: 'Hospital ID is required',
            });
        }

        // Pagination
        const pageNumber = parseInt(page) || 1;
        const pageSize = parseInt(limit) || 20;
        const skip = (pageNumber - 1) * pageSize;

        // Build query
        const query: any = { hospital_id: reportHospitalId };

        // Apply filters
        if (filters?.is_draft !== undefined) {
            query.is_draft = filters.is_draft;
        }
        if (filters?.is_reviewed !== undefined) {
            query.is_reviewed = filters.is_reviewed;
        }
        if (filters?.is_signed_off !== undefined) {
            query.is_signed_off = filters.is_signed_off;
        }
        if (filters?.case_id) {
            query.case_id = filters.case_id;
        }
        if (filters?.created_by) {
            query.created_by = filters.created_by;
        }

        // Date range filter
        if (filters?.start_date || filters?.end_date) {
            query.created_at = {};
            if (filters.start_date) {
                query.created_at.$gte = new Date(filters.start_date);
            }
            if (filters.end_date) {
                query.created_at.$lte = new Date(filters.end_date);
            }
        }

        // Text search in title
        if (filters?.title) {
            query.title = { $regex: filters.title, $options: 'i' };
        }

        const totalReports = await Report.countDocuments(query);

        const reports = await Report.find(query)
            .populate('created_by', 'full_name email')
            .populate('case_id', 'case_uid accession_number description modality')
            .sort({ created_at: -1 })
            .skip(skip)
            .limit(pageSize)
            .lean();
        const totalPages = Math.ceil(totalReports / pageSize);

        return res.status(200).json({
            success: true,
            message: 'Reports fetched successfully',
            count: reports.length,
            pagination: {
                currentPage: pageNumber,
                pageSize,
                totalReports,
                totalPages,
                hasNextPage: pageNumber < totalPages,
                hasPrevPage: pageNumber > 1,
            },
            data: reports,
        });
    } catch (error: any) {
        console.error('Error fetching reports:', error);
        return res.status(500).json({
            success: false,
            message: 'Failed to fetch reports',
            error: error.message,
        });
    }
};

/**
 * Update report
 * PUT /api/v1/reports/:id
 */
const updateReport = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const {
            content,
            content_html,
            content_plain_text,
            title,
            change_description,
            reporting_status,
        } = req.body;

        if (!id || !mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid report ID',
            });
        }

        const report = await Report.findById(id);
        if (!report) {
            return res.status(404).json({
                success: false,
                message: 'Report not found',
            });
        }

        // Check if report is already signed off (immutable)
        if (report.reporting_status === 'signed_off') {
            return res.status(403).json({
                success: false,
                message: 'Cannot update a signed-off report',
            });
        }

        const userId = req.user?._id;
        if (!userId) {
            return res.status(401).json({
                success: false,
                message: 'User not authenticated',
            });
        }

        // Save current version to history before updating
        const versionSnapshot: any = {
            version_number: report.version,
            content: report.content,
            content_html: report.content_html,
            content_plain_text: report.content_plain_text,
            title: report.title,
            modified_by: userId,
            modified_at: new Date(),
            change_description: change_description || 'Report updated',
        };

        report.version_history.push(versionSnapshot);
        report.version += 1;

        // Update allowed fields
        if (content !== undefined) report.content = content;
        if (content_html !== undefined) report.content_html = content_html;
        if (content_plain_text !== undefined) report.content_plain_text = content_plain_text;
        if (title !== undefined) report.title = title;
        if (reporting_status !== undefined) report.reporting_status = reporting_status;

        await report.save();

        // Sync reporting_status to the associated case
        if (reporting_status !== undefined) {
            await DicomCase.findByIdAndUpdate(report.case_id, {
                reporting_status: reporting_status
            });
        }

        return res.status(200).json({
            success: true,
            message: 'Report updated successfully',
            data: {
                ...report.toObject(),
                current_version: report.version,
                total_versions: report.version_history.length + 1,
            },
        });
    } catch (error: any) {
        console.error('Error updating report:', error);
        return res.status(500).json({
            success: false,
            message: 'Failed to update report',
            error: error.message,
        });
    }
};

/**
 * Review report (mark as reviewed)
 * PUT /api/v1/reports/:id/review
 */
const reviewReport = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const userId = req.user?._id;

        if (!id || !mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid report ID',
            });
        }

        if (!userId) {
            return res.status(401).json({
                success: false,
                message: 'User not authenticated',
            });
        }

        const report = await Report.findById(id);
        if (!report) {
            return res.status(404).json({
                success: false,
                message: 'Report not found',
            });
        }

        if (report.reporting_status === 'signed_off') {
            return res.status(403).json({
                success: false,
                message: 'Report is already signed off',
            });
        }

        report.reporting_status = 'reviewed';
        report.reviewed_by = userId;
        report.reviewed_at = new Date();

        await report.save();

        return res.status(200).json({
            success: true,
            message: 'Report reviewed successfully',
            data: report,
        });
    } catch (error: any) {
        console.error('Error reviewing report:', error);
        return res.status(500).json({
            success: false,
            message: 'Failed to review report',
            error: error.message,
        });
    }
};

/**
 * Sign off report (finalize)
 * PUT /api/v1/reports/:id/signoff
 */
const signOffReport = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const userId = req.user?._id;

        if (!id || !mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid report ID',
            });
        }

        if (!userId) {
            return res.status(401).json({
                success: false,
                message: 'User not authenticated',
            });
        }

        const report = await Report.findById(id);
        if (!report) {
            return res.status(404).json({
                success: false,
                message: 'Report not found',
            });
        }

        if (report.reporting_status === 'signed_off') {
            return res.status(400).json({
                success: false,
                message: 'Report is already signed off',
            });
        }

        const signatureBlock = await buildSignatureBlock(userId, req.user?.full_name);

        // Save current version snapshot before final sign-off mutation
        report.version_history.push({
            version_number: report.version,
            content: report.content,
            content_html: report.content_html,
            content_plain_text: report.content_plain_text,
            title: report.title,
            modified_by: userId,
            modified_at: new Date(),
            change_description: 'Report signed off',
        });
        report.version += 1;

        report.reporting_status = 'signed_off';
        report.signed_off_by = userId;
        report.signed_off_at = signatureBlock.signed_at;
        report.signature_block = signatureBlock;
        report.content_html = appendSignatureToHtml(report.content_html || '', signatureBlock);
        report.content_plain_text = appendSignatureToPlainText(report.content_plain_text || '', signatureBlock);

        await report.save();

        // Update the case's reporting_status to 'signed_off'
        await DicomCase.findByIdAndUpdate(report.case_id, {
            reporting_status: 'signed_off'
        });

        // Notify all coordinators of this hospital that a report was signed off.
        // Fire-and-forget so notification infra never blocks the sign-off response.
        (async () => {
            try {
                const dicomCase = await DicomCase.findById(report.case_id).select('hospital_id').lean();
                if (!dicomCase?.hospital_id) return;

                const coordinators = await User.find({
                    hospital_id: dicomCase.hospital_id,
                    role: { $in: ['coordinator', 'super_coordinator'] },
                    is_active: true,
                }).select('_id').lean();

                const doctorName = req.user?.full_name || 'A doctor';
                await NotificationService.sendMany(
                    coordinators.map((u: any) => u._id.toString()),
                    {
                        type: 'report_signed_off',
                        title: 'Report signed off',
                        body: `${doctorName} signed off a report.`,
                        hospitalId: dicomCase.hospital_id.toString(),
                        data: {
                            case_id: report.case_id.toString(),
                            report_id: (report._id as mongoose.Types.ObjectId).toString(),
                            signed_off_by: userId.toString(),
                        },
                    }
                );
            } catch (err) {
                console.error('[notifications] report_signed_off fan-out failed:', err);
            }
        })();

        return res.status(200).json({
            success: true,
            message: 'Report signed off successfully',
            data: report,
        });
    } catch (error: any) {
        console.error('Error signing off report:', error);
        return res.status(500).json({
            success: false,
            message: 'Failed to sign off report',
            error: error.message,
        });
    }
};

/**
 * Add addendum to signed-off report
 * POST /api/v1/reports/:id/addendum
 */
const addAddendumToReport = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;
        const { addendum_text, content, content_html, content_plain_text } = req.body;
        const userId = req.user?._id;

        if (!id || !mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid report ID',
            });
        }

        if (!userId) {
            return res.status(401).json({
                success: false,
                message: 'User not authenticated',
            });
        }

        const addendumText = normalizeText(addendum_text);
        if (!addendumText) {
            return res.status(400).json({
                success: false,
                message: 'Addendum text is required',
            });
        }

        const report = await Report.findById(id);
        if (!report) {
            return res.status(404).json({
                success: false,
                message: 'Report not found',
            });
        }

        if (report.reporting_status !== 'signed_off') {
            return res.status(400).json({
                success: false,
                message: 'Addendum can only be added to signed-off reports',
            });
        }

        // Snapshot the current version before appending addendum
        report.version_history.push({
            version_number: report.version,
            content: report.content,
            content_html: report.content_html,
            content_plain_text: report.content_plain_text,
            title: report.title,
            modified_by: userId,
            modified_at: new Date(),
            change_description: 'Addendum appended',
        });
        report.version += 1;

        const addedAt = new Date();

        report.addendums.push({
            text: addendumText,
            added_by: userId,
            added_at: addedAt,
        });

        if (content !== undefined) {
            report.content = content;
        }

        if (content_html !== undefined) {
            report.content_html = content_html;
        } else {
            report.content_html = appendAddendumToHtml(report.content_html || '', addendumText, addedAt);
        }

        if (content_plain_text !== undefined) {
            report.content_plain_text = content_plain_text;
        } else {
            report.content_plain_text = appendAddendumToPlainText(report.content_plain_text || '', addendumText, addedAt);
        }

        report.signed_off_by = userId;
        report.signed_off_at = addedAt;

        const refreshedSignatureBlock = await buildSignatureBlock(userId, req.user?.full_name);
        report.signature_block = refreshedSignatureBlock;

        await report.save();

        await DicomCase.findByIdAndUpdate(report.case_id, {
            reporting_status: 'signed_off',
        });

        return res.status(200).json({
            success: true,
            message: 'Addendum added successfully',
            data: report,
        });
    } catch (error: any) {
        console.error('Error adding addendum:', error);
        return res.status(500).json({
            success: false,
            message: 'Failed to add addendum',
            error: error.message,
        });
    }
};

/**
 * Download report with full details (report + doctor + patient)
 * GET /api/v1/reports/:id/download
 */
const downloadReport = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;

        if (!id || !mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid report ID',
            });
        }

        // Fetch the report with populated fields
        const report = await Report.findById(id)
            .populate('created_by', 'full_name email')
            .populate('reviewed_by', 'full_name email')
            .populate('signed_off_by', 'full_name email')
            .lean();

        if (!report) {
            return res.status(404).json({
                success: false,
                message: 'Report not found',
            });
        }

        // Fetch the case to get patient and assigned doctor info
        const dicomCase = await DicomCase.findById(report.case_id).lean();
        if (!dicomCase) {
            return res.status(404).json({
                success: false,
                message: 'Associated case not found',
            });
        }

        // Fetch patient data
        const patient = await DicomPatient.findById(dicomCase.patient_id).lean();

        // Fetch doctor data (assigned_to is the User ID, need to find Doctor by doctor_id)
        let doctor = null;
        if (dicomCase.assigned_to) {
            doctor = await Doctor.findOne({ doctor_id: dicomCase.assigned_to })
                .populate('doctor_id', 'full_name email phone')
                .lean();
        }

        return res.status(200).json({
            success: true,
            message: 'Report downloaded successfully',
            data: {
                report: report,
                patient: patient || null,
                doctor: doctor || null,
                case: {
                    _id: dicomCase._id,
                    case_uid: dicomCase.case_uid,
                    accession_number: dicomCase.accession_number,
                    case_date: dicomCase.case_date,
                    case_time: dicomCase.case_time,
                    modality: dicomCase.modality,
                    description: dicomCase.description,
                    body_part: dicomCase.body_part,
                },
            },
        });
    } catch (error: any) {
        console.error('Error downloading report:', error);
        return res.status(500).json({
            success: false,
            message: 'Failed to download report',
            error: error.message,
        });
    }
};

/**
 * Delete report (only drafts)
 * DELETE /api/v1/reports/:id
 */
const deleteReport = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;

        if (!id || !mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid report ID',
            });
        }

        const report = await Report.findById(id);
        if (!report) {
            return res.status(404).json({
                success: false,
                message: 'Report not found',
            });
        }

        // Only allow deletion of drafts
        if (report.reporting_status !== 'draft') {
            return res.status(403).json({
                success: false,
                message: 'Cannot delete a non-draft report',
            });
        }

        await Report.findByIdAndDelete(id);

        return res.status(200).json({
            success: true,
            message: 'Report deleted successfully',
        });
    } catch (error: any) {
        console.error('Error deleting report:', error);
        return res.status(500).json({
            success: false,
            message: 'Failed to delete report',
            error: error.message,
        });
    }
};

/**
 * Get version history of a report
 * GET /api/v1/reports/:id/versions
 */
const getReportVersionHistory = async (req: Request, res: Response) => {
    try {
        const { id } = req.params;

        if (!id || !mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid report ID',
            });
        }

        const report = await Report.findById(id)
            .populate('version_history.modified_by', 'full_name email')
            .lean();

        if (!report) {
            return res.status(404).json({
                success: false,
                message: 'Report not found',
            });
        }

        // Handle reports created before versioning was implemented
        const currentVersion = report.version || 1;
        const versionHistory = report.version_history || [];

        return res.status(200).json({
            success: true,
            message: 'Version history fetched successfully',
            data: {
                current_version: currentVersion,
                total_versions: versionHistory.length + 1,
                version_history: versionHistory,
            },
        });
    } catch (error: any) {
        console.error('Error fetching version history:', error);
        return res.status(500).json({
            success: false,
            message: 'Failed to fetch version history',
            error: error.message,
        });
    }
};

/**
 * Get a specific version of a report
 * GET /api/v1/reports/:id/versions/:versionNumber
 */
const getReportVersion = async (req: Request, res: Response) => {
    try {
        const { id, versionNumber } = req.params;
        const versionNum = parseInt(versionNumber || '0');

        if (!id || !mongoose.Types.ObjectId.isValid(id)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid report ID',
            });
        }

        if (isNaN(versionNum) || versionNum < 1) {
            return res.status(400).json({
                success: false,
                message: 'Invalid version number',
            });
        }

        const report = await Report.findById(id)
            .populate('created_by', 'full_name email')
            .populate('version_history.modified_by', 'full_name email')
            .lean();

        if (!report) {
            return res.status(404).json({
                success: false,
                message: 'Report not found',
            });
        }

        // Handle reports created before versioning was implemented
        const currentVersion = report.version || 1;
        const versionHistory = report.version_history || [];

        // If requesting current version
        if (versionNum === currentVersion) {
            return res.status(200).json({
                success: true,
                message: 'Current version fetched successfully',
                data: {
                    version_number: currentVersion,
                    content: report.content,
                    content_html: report.content_html,
                    content_plain_text: report.content_plain_text,
                    title: report.title,
                    reporting_status: report.reporting_status,
                    is_current: true,
                    created_at: report.created_at,
                    updated_at: report.updated_at,
                },
            });
        }

        // Find the specific version in history
        const version = versionHistory.find(
            (v) => v.version_number === versionNum
        );

        if (!version) {
            return res.status(404).json({
                success: false,
                message: `Version ${versionNum} not found`,
            });
        }

        return res.status(200).json({
            success: true,
            message: 'Version fetched successfully',
            data: {
                ...version,
                is_current: false,
            },
        });
    } catch (error: any) {
        console.error('Error fetching report version:', error);
        return res.status(500).json({
            success: false,
            message: 'Failed to fetch report version',
            error: error.message,
        });
    }
};

const getReportsByPatientId = async (req: Request, res: Response) => {
    try {
        const { patientId } = req.params;

        if (!patientId || !mongoose.Types.ObjectId.isValid(patientId)) {
            return res.status(400).json({
                success: false,
                message: 'Invalid patient ID',
            });
        }

        // Find all cases for this patient
        const cases = await DicomCase.find({ patient_id: patientId })
            .select('_id')
            .lean();

        if (!cases || cases.length === 0) {
            return res.status(200).json({
                success: true,
                message: 'No cases found for this patient',
                data: [],
            });
        }

        const caseIds = cases.map((c: any) => c._id);

        // Find all signed-off reports for these cases
        const reports = await Report.find({
            case_id: { $in: caseIds },
            reporting_status: 'signed_off', // Only completed reports
        })
            .populate({
                path: 'case_id',
                select: 'case_date case_time modality description body_part accession_number',
            })
            .select('_id case_id content content_html content_plain_text title created_at updated_at signed_off_at reporting_status')
            .sort({ signed_off_at: -1, created_at: -1 }) // Latest first
            .lean();

        // Format response
        const formattedReports = reports.map((report: any) => {
            const caseData = report.case_id || {};
            return {
                _id: report._id,
                case_id: caseData._id || null,
                study_date: caseData.case_date || report.created_at,
                study_time: caseData.case_time,
                modality: caseData.modality || 'N/A',
                study_name: report.title || caseData.description || caseData.body_part || 'Study Report',
                accession_number: caseData.accession_number,
                content: report.content,
                content_html: report.content_html,
                content_plain_text: report.content_plain_text,
                is_signed_off: report.reporting_status === 'signed_off',
                created_at: report.created_at,
                signed_off_at: report.signed_off_at,
            };
        });

        return res.status(200).json({
            success: true,
            message: 'Reports fetched successfully',
            data: formattedReports,
        });
    } catch (error: any) {
        console.error('Error fetching reports by patient ID:', error);
        return res.status(500).json({
            success: false,
            message: 'Failed to fetch reports',
            error: error.message,
        });
    }
};

export {
    createReport,
    getReportById,
    getReportByCaseId,
    getReportsByCaseId,
    getReports,
    updateReport,
    reviewReport,
    signOffReport,
    addAddendumToReport,
    downloadReport,
    deleteReport,
    getReportVersionHistory,
    getReportVersion,
    getReportsByPatientId
};
