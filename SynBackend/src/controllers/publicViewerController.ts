import type { Request, Response } from "express";
import mongoose from "mongoose";
import { CaseShareLink } from "../models/caseShareLinkModel.js";
import { DicomCase } from "../models/dicomCaseModel.js";
import { DicomPatient } from "../models/dicomPatientModel.js";
import { DicomSeries } from "../models/dicomSeriesModel.js";
import { DicomInstance } from "../models/dicomInstanceModel.js";

/**
 * Public endpoint for token-gated viewer access.
 * No auth required. Returns a case payload compatible with the frontend
 * viewer, but stripped of PHI pieces the sharer should not expose:
 *   - notes are omitted
 *   - attached_report is omitted
 *   - assigned_to is omitted
 * Also sets publicMode: true so the UI can hide reporting / download affordances.
 */
export const getPublicCaseByToken = async (req: Request, res: Response) => {
    try {
        const { token } = req.params;
        if (!token) {
            return res.status(400).json({ success: false, message: "Token required" });
        }

        const link = await CaseShareLink.findOne({ token });
        if (!link || link.revoked) {
            return res.status(404).json({ success: false, message: "Link not found or revoked" });
        }

        const caseItem: any = await DicomCase.findById(link.case_id).lean();
        if (!caseItem) {
            return res.status(404).json({ success: false, message: "Case not found" });
        }

        // Patient (DICOM-layer — carries name / DOB that the viewer already displays)
        const patient = await DicomPatient.findById(caseItem.patient_id).lean();
        if (patient) caseItem.patient = patient;

        // Hospital name (for UI chrome; non-PHI)
        const hospital = await mongoose
            .model("Hospital")
            .findById(caseItem.hospital_id)
            .select("name pac_name")
            .lean();
        caseItem.hospital_name = hospital ? (hospital as any).name : null;
        caseItem.center_name = hospital ? ((hospital as any).pac_name || (hospital as any).name) : null;

        // Series + image counts (mirrors getCaseById)
        const series = await DicomSeries.find({ case_id: caseItem._id }).lean();
        const seriesWithImageCounts = await Promise.all(
            series.map(async (s) => {
                const imageCount = await DicomInstance.countDocuments({ series_id: s._id });
                return { ...s, image_count: imageCount };
            })
        );
        const filteredSeries = seriesWithImageCounts
            .filter((s) => s.image_count > 0)
            .map((s, index) => ({ ...s, series_number: index + 1 }));

        caseItem.series = filteredSeries;
        caseItem.series_count = filteredSeries.length;
        caseItem.instance_count = filteredSeries.reduce((sum, s) => sum + s.image_count, 0);

        if (!caseItem.status) caseItem.status = "Unassigned";
        if (!caseItem.case_type) caseItem.case_type = "Routine";

        // Explicitly strip reporting / PHI-adjacent fields for public share
        caseItem.notes = [];
        caseItem.attached_report = null;
        caseItem.assigned_to = null;
        caseItem.patient_history = [];

        return res.status(200).json({
            success: true,
            message: "Case fetched (public)",
            data: { ...caseItem, publicMode: true },
        });
    } catch (error) {
        console.error("Error fetching public case:", error);
        res.status(500).json({ success: false, message: "Internal server error" });
    }
};
