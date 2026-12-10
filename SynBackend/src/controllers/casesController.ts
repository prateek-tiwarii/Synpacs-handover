import type { Request, Response } from "express";
import mongoose from "mongoose";
import archiver from "archiver";
import crypto from "crypto";
import { Readable } from "stream";
import { DicomCase } from "../models/dicomCaseModel.js";
import { uploadToS3, getObjectStream } from "../config/s3.js";
import { DicomPatient } from "../models/dicomPatientModel.js";
import { DicomSeries } from "../models/dicomSeriesModel.js";
import { DicomInstance } from "../models/dicomInstanceModel.js";
import { User } from "../models/authModel.js";
import { Note } from "../models/noteModel.js";
import Doctor from "../models/doctorModel.js";
import { Report } from "../models/dicomReportModel.js";
import Patient from "../models/patientModel.js";
import { CaseShareLink } from "../models/caseShareLinkModel.js";
import { NotificationService } from "../notifications/service.js";

// Build a Set of case IDs (as strings) the current user has bookmarked.
// Non-doctors have no Doctor profile, so the set is empty.
const getUserBookmarkedCaseIdSet = async (userId: any): Promise<Set<string>> => {
  if (!userId) return new Set();
  const doctor = await Doctor.findOne({ doctor_id: userId }).select('bookmarked_cases').lean();
  if (!doctor?.bookmarked_cases) return new Set();
  return new Set(doctor.bookmarked_cases.map((id: any) => id.toString()));
};

const getCases = async (req: Request, res: Response) => {
  try {
    const { active_hospital, active_hospitals, page, limit, filters } = req.body;
    const userHospitalIds = Array.isArray(req.user?.hospital_id)
      ? req.user.hospital_id
      : req.user?.hospital_id
      ? [req.user.hospital_id]
      : [];

    const userHospitalIdStrings = userHospitalIds.map((id: any) => id.toString());

    // Support multi-hospital: active_hospitals (array) takes priority over active_hospital (string)
    // Cast to ObjectId — aggregate $match does not auto-cast strings via Mongoose schema.
    const toObjectId = (id: any) => new mongoose.Types.ObjectId(id.toString());
    let hospitalFilter: any;
    if (Array.isArray(active_hospitals) && active_hospitals.length > 0) {
      const valid = active_hospitals.filter((id: string) => userHospitalIdStrings.includes(id.toString()));
      const ids = (valid.length > 0 ? valid : userHospitalIdStrings).map(toObjectId);
      hospitalFilter = ids.length === 1 ? ids[0] : { $in: ids };
    } else if (active_hospital && userHospitalIdStrings.includes(active_hospital.toString())) {
      hospitalFilter = toObjectId(active_hospital);
    } else {
      const ids = userHospitalIds.map(toObjectId);
      hospitalFilter = ids.length === 1 ? ids[0] : { $in: ids };
    }

    if (!hospitalFilter || userHospitalIds.length === 0) {
      return res.status(400).json({
        success: false,
        message: "Hospital ID not found in user session or request body",
      });
    }

    // Pagination parameters
    const pageNumber = parseInt(page) || 1;
    const pageSize = parseInt(limit) || 20;
    const skip = (pageNumber - 1) * pageSize;

    // Validate pagination parameters
    if (pageNumber < 1 || pageSize < 1) {
      return res.status(400).json({
        success: false,
        message: "Page and limit must be positive integers",
      });
    }

    // Build query for DicomCase
    const caseQuery: any = { hospital_id: hospitalFilter };

    // Apply date range filter
    if (filters?.start_date || filters?.end_date) {
      caseQuery.case_date = {};
      if (filters.start_date) {
        // Convert YYYY-MM-DD to YYYYMMDD
        const startDate = filters.start_date.replace(/-/g, "");
        caseQuery.case_date.$gte = startDate;
      }
      if (filters.end_date) {
        // Convert YYYY-MM-DD to YYYYMMDD
        const endDate = filters.end_date.replace(/-/g, "");
        caseQuery.case_date.$lte = endDate;
      }
    }

    // Apply modality filter
    if (filters?.modality) {
      const modality = filters.modality.toUpperCase();
      // Handle "CTMR" as either CT or MR
      if (modality === "CTMR") {
        caseQuery.modality = { $in: ["CT", "MR"] };
      } else {
        caseQuery.modality = modality;
      }
    }

    // Apply body part filter
    // if (filters?.body_part) {
    //   caseQuery.body_part = { $regex: filters.body_part, $options: "i" };
    // }

    // Apply status filter
    if (filters?.status) {
      // Map status values - handle both lowercase and capitalized
      const statusMap: { [key: string]: string } = {
        assigned: "Assigned",
        unassigned: "Unassigned",
        Assigned: "Assigned",
        Unassigned: "Unassigned",
      };
      const mappedStatus = statusMap[filters.status] || filters.status;
      caseQuery.status = mappedStatus;
    }

    // Handle patient name, patient_id, and gender filters (need to lookup patients first)
    let patientIds: any[] | null = null;
    if (filters?.patient_name || filters?.patient_id || filters?.gender) {
      const patientQuery: any = {};

      if (filters.patient_name) {
        // Case-insensitive partial match for patient name
        patientQuery.name = { $regex: filters.patient_name, $options: "i" };
      }

      if (filters.patient_id) {
        // Case-insensitive partial match for patient ID
        patientQuery.patient_id = { $regex: filters.patient_id, $options: "i" };
      }

      if (filters.gender) {
        patientQuery.sex = filters.gender.toUpperCase();
      }

      // Find matching patients and get their IDs
      const matchingPatients = await DicomPatient.find(patientQuery)
        .select("_id")
        .lean();
      patientIds = matchingPatients.map((p) => p._id);

      // If no patients match the criteria, return empty result
      if (patientIds.length === 0) {
        return res.status(200).json({
          success: true,
          message: "Cases fetched successfully",
          count: 0,
          pagination: {
            currentPage: pageNumber,
            pageSize: pageSize,
            totalCases: 0,
            totalPages: 0,
            hasNextPage: false,
            hasPrevPage: false,
          },
          data: {
            cases: [],
          },
        });
      }

      // Add patient_id filter to case query
      caseQuery.patient_id = { $in: patientIds };
    }

    const bookmarkedSet = await getUserBookmarkedCaseIdSet(req.user?._id);

    // Get total count of cases matching the filters
    const totalCases = await DicomCase.countDocuments(caseQuery);

    // Fetch paginated cases matching the filters.
    // Sort: Critical first, then most-recent case_date.
    // Using aggregation so Critical is always at the top across pages.
    const cases = await DicomCase.aggregate([
      { $match: caseQuery },
      {
        $addFields: {
          _priorityRank: { $cond: [{ $eq: ["$case_type", "Critical"] }, 0, 1] },
        },
      },
      { $sort: { _priorityRank: 1, case_date: -1, case_time: -1 } },
      { $project: { _priorityRank: 0 } },
      { $skip: skip },
      { $limit: pageSize },
    ]);

    for (const caseItem of cases) {
      const patient = await DicomPatient.findById(caseItem.patient_id);
      if (patient) {
        (caseItem as any).patient = patient;
      }

      // Fetch body_part from the first instance of this case
      const series = await DicomSeries.find({ case_id: caseItem._id })
        .select("_id")
        .lean();
      if (series.length > 0) {
        const seriesIds = series.map((s) => s._id);
        const instance = await DicomInstance.findOne({
          series_id: { $in: seriesIds },
          body_part_examined: { $exists: true, $nin: [null, ""] },
        })
          .select("body_part_examined")
          .lean();

        (caseItem as any).body_part = instance?.body_part_examined || null;
      } else {
        (caseItem as any).body_part = null;
      }

      // Get image counts
      if (series.length > 0) {
        const seriesIds = series.map((s) => s._id);
        const instanceCount = await DicomInstance.countDocuments({
          series_id: { $in: seriesIds },
        });
        (caseItem as any).uploaded_images_count = instanceCount;
        (caseItem as any).present_images_count = instanceCount;
      } else {
        (caseItem as any).uploaded_images_count = 0;
        (caseItem as any).present_images_count = 0;
      }

      // Add history_date_time (when case was created)
      (caseItem as any).history_date_time = (caseItem as any).createdAt || null;

      // Add reporting_date_time (when report was created/submitted)
      if (caseItem.attached_report) {
        const report = await Report.findById(caseItem.attached_report)
          .select("created_at")
          .lean();
        (caseItem as any).reporting_date_time = report?.created_at || null;
      } else {
        (caseItem as any).reporting_date_time = null;
      }

      // Populate hospital_name
      const hospital = await mongoose
        .model("Hospital")
        .findById(caseItem.hospital_id)
        .select("name")
        .lean();
      (caseItem as any).hospital_name = hospital
        ? (hospital as any).name
        : null;
      (caseItem as any).center_name = hospital ? (hospital as any).name : null;

      // Get referring_doctor_name from Patient model (if linked)
      const patientRecord = await mongoose
        .model("Patient")
        .findOne({
          dicom_cases: caseItem._id,
        })
        .select("referring_doctor")
        .lean();
      (caseItem as any).referring_doctor_name = patientRecord
        ? (patientRecord as any).referring_doctor
        : null;

      // Ensure status, case_type, and assigned_to are always included
      if (!caseItem.status) {
        (caseItem as any).status = "Unassigned";
      }
      if (!caseItem.case_type) {
        (caseItem as any).case_type = "Routine";
      }

      // Per-user bookmark flag
      (caseItem as any).isBookmarked = bookmarkedSet.has(caseItem._id.toString());

      // Populate assigned_to user if it exists
      if (caseItem.assigned_to) {
        const assignedUser = await User.findById(caseItem.assigned_to)
          .select("full_name email role")
          .lean();
        if (assignedUser) {
          (caseItem as any).assigned_to = assignedUser;
        } else {
          (caseItem as any).assigned_to = null;
        }
      } else {
        (caseItem as any).assigned_to = null;
      }

      // Populate attached_report if it exists
      // if (caseItem.attached_report) {
      //   const report = await Report.findById(caseItem.attached_report)
      //     .select(
      //       "title is_draft is_reviewed is_signed_off content_plain_text created_at created_by",
      //     )
      //     .populate("created_by", "full_name email")
      //     .lean();
        
      //   (caseItem as any).attached_report = report || null;
      // } else {
      //   (caseItem as any).attached_report = null;
      // }

      // Populate attached_report if it exists
if (caseItem.attached_report) {
  const report = await Report.findById(caseItem.attached_report)
    .select(
      "title reporting_status content_plain_text created_at created_by reviewed_by signed_off_by reviewed_at signed_off_at",
    )
    .populate("created_by", "full_name email")
    .lean();
  
  if (report) {
    // Map reporting_status to boolean flags for frontend compatibility
    (report as any).is_draft = report.reporting_status === 'drafted';
    (report as any).is_reviewed = report.reporting_status === 'reviewed';
    (report as any).is_signed_off = report.reporting_status === 'signed_off';
    (caseItem as any).attached_report = report;
  } else {
    (caseItem as any).attached_report = null;
  }
} else {
  (caseItem as any).attached_report = null;
}

      // Ensure patient_history is present
      if (!(caseItem as any).patient_history) {
        (caseItem as any).patient_history = [];
      }
    }

    // Calculate pagination metadata
    const totalPages = Math.ceil(totalCases / pageSize);
    const hasNextPage = pageNumber < totalPages;
    const hasPrevPage = pageNumber > 1;

    res.status(200).json({
      success: true,
      message: "Cases fetched successfully",
      count: cases.length,
      pagination: {
        currentPage: pageNumber,
        pageSize: pageSize,
        totalCases: totalCases,
        totalPages: totalPages,
        hasNextPage: hasNextPage,
        hasPrevPage: hasPrevPage,
      },
      data: {
        cases: cases,
      },
    });
  } catch (error) {
    console.error("Error fetching cases:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
};

const assignCase = async (req: Request, res: Response) => {
  try {
    const { case_id, assigned_to, active_hospital } = req.body;
    const coordinator_hospital_id = req.user?.hospital_id;
    const coordinator_id = req.user?._id;

    const coordinatorHospitalIds = Array.isArray(coordinator_hospital_id)
      ? coordinator_hospital_id
      : coordinator_hospital_id
      ? [coordinator_hospital_id]
      : [];
    const coordinatorHospitalIdStrings = coordinatorHospitalIds.map((id: any) =>
      id.toString(),
    );

    console.log("assignCase incoming request:", {
      case_id,
      assigned_to,
      active_hospital,
      coordinator_id,
      coordinator_hospital_ids: coordinatorHospitalIdStrings,
    });

    if (coordinatorHospitalIdStrings.length === 0 || !coordinator_id) {
      return res.status(400).json({
        success: false,
        message: "Hospital ID or User ID not found in session",
      });
    }

    if (!case_id || !assigned_to) {
      return res.status(400).json({
        success: false,
        message: "Missing required fields: case_id and assigned_to",
      });
    }

    const caseItem = await DicomCase.findById(case_id);
    if (!caseItem) {
      return res.status(404).json({
        success: false,
        message: "Case not found",
      });
    }

    const caseHospitalId = caseItem.hospital_id.toString();

    if (
      active_hospital &&
      !coordinatorHospitalIdStrings.includes(active_hospital.toString())
    ) {
      return res.status(403).json({
        success: false,
        message: "Selected hospital is not available for this user",
      });
    }

    if (!coordinatorHospitalIdStrings.includes(caseHospitalId)) {
      return res.status(403).json({
        success: false,
        message: "You can only assign cases from your own hospital",
      });
    }

    if (active_hospital && caseHospitalId !== active_hospital.toString()) {
      return res.status(403).json({
        success: false,
        message: "Case does not belong to the selected hospital",
      });
    }

    const assignedUser = await User.findById(assigned_to);
    if (!assignedUser) {
      return res.status(404).json({
        success: false,
        message: "User not found",
      });
    }

    // Check if assigned user belongs to the same hospital
    // hospital_id is an array, so we need to check if it includes the coordinator's hospital
    const assignedUserHospitalIds = Array.isArray(assignedUser.hospital_id)
      ? assignedUser.hospital_id
      : assignedUser.hospital_id
      ? [assignedUser.hospital_id]
      : [];
    const userHospitalIds = assignedUserHospitalIds.map((id: any) =>
      id.toString(),
    );
    if (!userHospitalIds.includes(caseHospitalId)) {
      return res.status(403).json({
        success: false,
        message: "You can only assign cases to users from your own hospital",
      });
    }

    // Verify that the assigned user is a doctor
    if (assignedUser.role !== "doctor") {
      return res.status(400).json({
        success: false,
        message: "You can only assign cases to doctors",
      });
    }

    // Update the case with the assigned doctor
    caseItem.assigned_to = assignedUser._id;
    caseItem.status = "Assigned";
    await caseItem.save();

    // Notify the doctor — fire-and-forget so a queue/Redis hiccup never fails the assignment.
    NotificationService.send({
      userId: assignedUser._id.toString(),
      type: "case_assigned",
      title: "New case assigned to you",
      body: `A ${caseItem.modality || "case"} has been assigned to you.`,
      hospitalId: caseItem.hospital_id.toString(),
      data: {
        case_id: caseItem._id.toString(),
        modality: caseItem.modality,
        case_type: caseItem.case_type,
        assigned_by: coordinator_id?.toString(),
      },
    }).catch((err) => console.error("[notifications] case_assigned failed:", err));

    res.status(200).json({
      success: true,
      message: "Case assigned successfully",
      data: {
        case_id: caseItem._id,
        assigned_to: {
          _id: assignedUser._id,
          full_name: assignedUser.full_name,
          email: assignedUser.email,
          role: assignedUser.role,
        },
        status: caseItem.status,
      },
    });
  } catch (error) {
    console.error("Error assigning case:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
};

const getAssignedCases = async (req: Request, res: Response) => {
  try {
    const doctor_id = req.user?._id;
    const { filters } = req.body;

    if (!doctor_id) {
      return res.status(401).json({
        success: false,
        message: "Doctor ID not found in token",
      });
    }

    if (req.user?.role !== "doctor") {
      return res.status(403).json({
        success: false,
        message: "Only doctors can access assigned cases",
      });
    }

    // Fetch doctor profile to determine scope
    const doctorProfile = await Doctor.findOne({ doctor_id: doctor_id }).select('scope').lean();
    const doctorScope = doctorProfile?.scope || 'my_case';

    // Build query based on scope
    const caseQuery: any = {};
    if (doctorScope === 'institution') {
      const doctorUser = await User.findById(doctor_id).select('hospital_id').lean();
      const hospitalIds = doctorUser?.hospital_id || [];
      if (hospitalIds.length > 0) {
        caseQuery.hospital_id = { $in: hospitalIds };
      } else {
        return res.status(200).json({
          success: true,
          message: "Assigned cases fetched successfully",
          count: 0,
          data: [],
        });
      }
    } else {
      caseQuery.assigned_to = doctor_id;
    }

    // Apply date range filter (default to last 7 days if not provided)
    const hasStartDate = filters?.start_date && filters.start_date.trim();
    const hasEndDate = filters?.end_date && filters.end_date.trim();

    caseQuery.case_date = {};
    if (hasStartDate) {
      caseQuery.case_date.$gte = filters.start_date.replace(/-/g, "");
    } else {
      // Default to 30 days ago (1 month)
      const thirtyDaysAgo = new Date();
      thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);
      const defaultStart = thirtyDaysAgo
        .toISOString()
        .slice(0, 10)
        .replace(/-/g, "");
      caseQuery.case_date.$gte = defaultStart;
    }
    if (hasEndDate) {
      caseQuery.case_date.$lte = filters.end_date.replace(/-/g, "");
    } else {
      // Default to today
      const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
      caseQuery.case_date.$lte = today;
    }

    // Apply modality filter
    if (filters?.modality && filters.modality.trim()) {
      const modality = filters.modality.toUpperCase();
      if (modality === "CTMR") {
        caseQuery.modality = { $in: ["CT", "MR"] };
      } else {
        caseQuery.modality = modality;
      }
    }

    // Apply status filter - handle reporting status values
    if (
      filters?.reporting_status &&
      filters.reporting_status.trim() &&
      filters.reporting_status !== "all"
    ) {
      const statusLower = filters.reporting_status.toLowerCase();
      if (["unreported", "drafted", "signed_off"].includes(statusLower)) {
        // Use the reporting_status field for faster filtering
        caseQuery.reporting_status = statusLower;
      } else {
        caseQuery.status = filters.reporting_status;
      }
    }

    // Apply body part filter
    if (filters?.body_part && filters.body_part.trim()) {
      caseQuery.body_part = { $regex: filters.body_part, $options: "i" };
    }

    // Handle patient filters (name, patient_id, gender)
    let patientIds: any[] | null = null;
    const hasPatientName = filters?.patient_name && filters.patient_name.trim();
    const hasPatientId = filters?.patient_id && filters.patient_id.trim();
    const hasGender = filters?.gender && filters.gender.trim();

    if (hasPatientName || hasPatientId || hasGender) {
      const patientQuery: any = {};

      if (hasPatientName) {
        patientQuery.name = { $regex: filters.patient_name, $options: "i" };
      }

      if (hasPatientId) {
        // Case-insensitive partial match for patient ID
        patientQuery.patient_id = { $regex: filters.patient_id, $options: "i" };
      }

      if (hasGender) {
        patientQuery.sex = filters.gender.toUpperCase();
      }

      const matchingPatients = await DicomPatient.find(patientQuery)
        .select("_id")
        .lean();
      patientIds = matchingPatients.map((p) => p._id);

      if (patientIds.length === 0) {
        return res.status(200).json({
          success: true,
          message: "Assigned cases fetched successfully",
          count: 0,
          data: [],
        });
      }

      caseQuery.patient_id = { $in: patientIds };
    }

    const assignedCases = await DicomCase.find(caseQuery).lean();

    const bookmarkedSet = await getUserBookmarkedCaseIdSet(req.user?._id);

    // Populate patient information and count instances...
    for (const caseItem of assignedCases) {
      (caseItem as any).isBookmarked = bookmarkedSet.has(caseItem._id.toString());
      const patient = await DicomPatient.findById(caseItem.patient_id);
      if (patient) {
        // Calculate age from date_of_birth
        const patientData: any = patient.toObject();
        const dob = patientData.dob || patientData.date_of_birth;
        if (dob && dob.length === 8) {
          const birthYear = parseInt(dob.substring(0, 4));
          const birthMonth = parseInt(dob.substring(4, 6)) - 1;
          const birthDay = parseInt(dob.substring(6, 8));
          const birthDate = new Date(birthYear, birthMonth, birthDay);
          const today = new Date();
          let age = today.getFullYear() - birthDate.getFullYear();
          const monthDiff = today.getMonth() - birthDate.getMonth();
          if (
            monthDiff < 0 ||
            (monthDiff === 0 && today.getDate() < birthDate.getDate())
          ) {
            age--;
          }
          patientData.age = age;
        }
        (caseItem as any).patient = patientData;
      }

      // Count series and DICOM instances (images) for this case
      const series = await DicomSeries.find({ case_id: caseItem._id })
        .select("_id modality")
        .lean();
      const seriesIds = series.map((s) => s._id);
      const instanceCount = await DicomInstance.countDocuments({
        series_id: { $in: seriesIds },
      });
      (caseItem as any).series_count = series.length;
      (caseItem as any).instance_count = instanceCount;

      // Get modality from case or first series
      if (!caseItem.modality && series.length > 0) {
        const firstSeriesWithModality = series.find((s: any) => s.modality);
        if (firstSeriesWithModality) {
          (caseItem as any).modality = (
            firstSeriesWithModality as any
          ).modality;
        }
      }

      // Get body_part from case or first instance
      if (!caseItem.body_part && seriesIds.length > 0) {
        const instance = await DicomInstance.findOne({
          series_id: { $in: seriesIds },
          body_part_examined: { $exists: true, $nin: [null, ""] },
        })
          .select("body_part_examined")
          .lean();
        (caseItem as any).body_part = instance?.body_part_examined || null;
      }

      if (!caseItem.status) {
        (caseItem as any).status = "Unassigned";
      }
      if (!caseItem.case_type) {
        (caseItem as any).case_type = "Routine";
      }

      // Populate notes from the Note collection with user details
      const notes = await Note.find({ case_id: caseItem._id })
        .populate("user_id", "full_name email role")
        .sort({ created_at: -1 })
        .lean();
      (caseItem as any).notes = notes;

      // Populate attached_report if it exists
      if (caseItem.attached_report) {
        const report = await Report.findById(caseItem.attached_report)
          .select(
            "title is_draft is_reviewed is_signed_off created_at created_by",
          )
          .populate("created_by", "full_name email")
          .lean();
        (caseItem as any).attached_report = report || null;
      } else {
        (caseItem as any).attached_report = null;
      }

      // Ensure patient_history is present
      if (!(caseItem as any).patient_history) {
        (caseItem as any).patient_history = [];
      }

      // Populate center_id and center_name from hospital
      const hospital = await mongoose
        .model("Hospital")
        .findById(caseItem.hospital_id)
        .select("pac_name name")
        .lean();
      (caseItem as any).center_id = caseItem.hospital_id;
      (caseItem as any).center_name = hospital
        ? (hospital as any).pac_name || (hospital as any).name
        : null;
      (caseItem as any).hospital_name = hospital
        ? (hospital as any).name
        : null;

      // Add history_date_time (when case was created)
      (caseItem as any).history_date_time =
        (caseItem as any).createdAt || (caseItem as any).created_at || null;

      // Get referring_doctor_name from Patient model (if linked)
      const patientRecord = await mongoose
        .model("Patient")
        .findOne({
          dicom_cases: caseItem._id,
        })
        .select("referring_doctor")
        .lean();
      (caseItem as any).referring_doctor_name = patientRecord
        ? (patientRecord as any).referring_doctor
        : null;

      delete (caseItem as any).hospital_id;
    }

    res.status(200).json({
      success: true,
      message: "Assigned cases fetched successfully",
      count: assignedCases.length,
      data: assignedCases,
    });
  } catch (error) {
    console.error("Error getting assigned cases:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
};

const addNoteToCase = async (req: Request, res: Response) => {
  try {
    const { case_id, note, flag_type } = req.body;

    const caseItem = await DicomCase.findById(case_id);

    if (!caseItem) {
      return res.status(404).json({
        success: false,
        message: "Case not found",
      });
    }

    const newNote = await Note.create({
      case_id: case_id,
      note,
      flag_type: flag_type || "routine",
      user_id: req.user?._id,
    });

    // Populate the user_id field to get full user details
    await newNote.populate("user_id", "full_name email");

    // Initialize notes array if it doesn't exist
    if (!caseItem.notes) {
      caseItem.notes = [];
    }

    // Add the note reference to the case
    caseItem.notes.push(newNote._id);
    await caseItem.save();

    // Transform the response to match frontend expectations
    const noteResponse = {
      _id: newNote._id,
      case_id: newNote.case_id,
      note: newNote.note,
      flag_type: newNote.flag_type,
      user_id: newNote.user_id,
      created_at: newNote.created_at,
      updated_at: newNote.updated_at,
      createdAt: newNote.created_at,
      updatedAt: newNote.updated_at,
      created_by: newNote.user_id,
    };

    res.status(200).json({
      success: true,
      message: "Note added successfully",
      data: noteResponse,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
};

const updateNote = async (req: Request, res: Response) => {
  try {
    const { noteId } = req.params;
    const { note } = req.body;

    if (!noteId) {
      return res.status(400).json({
        success: false,
        message: "Note ID is required",
      });
    }

    if (!note || note.trim() === '') {
      return res.status(400).json({
        success: false,
        message: "Note content is required",
      });
    }

    // Find and update the note
    const updatedNote = await Note.findByIdAndUpdate(
      noteId,
      { note: note.trim() },
      { new: true }
    ).populate("user_id", "full_name email");

    if (!updatedNote) {
      return res.status(404).json({
        success: false,
        message: "Note not found",
      });
    }

    // Transform the response to match frontend expectations
    const noteResponse = {
      _id: updatedNote._id,
      case_id: updatedNote.case_id,
      note: updatedNote.note,
      flag_type: updatedNote.flag_type,
      user_id: updatedNote.user_id,
      created_at: updatedNote.created_at,
      updated_at: updatedNote.updated_at,
      createdAt: updatedNote.created_at,
      updatedAt: updatedNote.updated_at,
      created_by: updatedNote.user_id,
    };

    res.status(200).json({
      success: true,
      message: "Note updated successfully",
      data: noteResponse,
    });
  } catch (error) {
    console.error("Error updating note:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
};

const addBookmark = async (req: Request, res: Response) => {
  try {
    const { case_id } = req.body;
    const doctor_id = req.user?._id;

    if (!doctor_id) {
      return res.status(401).json({
        success: false,
        message: "User not authenticated",
      });
    }

    if (!case_id) {
      return res.status(400).json({
        success: false,
        message: "Missing required field: case_id",
      });
    }

    // Check if case exists
    const caseItem = await DicomCase.findById(case_id);
    if (!caseItem) {
      return res.status(404).json({
        success: false,
        message: "Case not found",
      });
    }

    // Find doctor profile
    const doctor = await Doctor.findOne({ doctor_id });
    if (!doctor) {
      return res.status(404).json({
        success: false,
        message: "Doctor profile not found",
      });
    }

    // Check if already bookmarked
    if (doctor.bookmarked_cases.includes(case_id)) {
      return res.status(400).json({
        success: false,
        message: "Case is already bookmarked",
      });
    }

    doctor.bookmarked_cases.push(case_id);
    await doctor.save();

    res.status(200).json({
      success: true,
      message: "Case bookmarked successfully",
      data: {
        case_id,
        bookmarked_cases: doctor.bookmarked_cases,
      },
    });
  } catch (error) {
    console.error("Error adding bookmark:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
};

const removeBookmark = async (req: Request, res: Response) => {
  try {
    const { case_id } = req.body;
    const doctor_id = req.user?._id;

    if (!doctor_id) {
      return res.status(401).json({
        success: false,
        message: "User not authenticated",
      });
    }

    if (!case_id) {
      return res.status(400).json({
        success: false,
        message: "Missing required field: case_id",
      });
    }

    // Find doctor profile
    const doctor = await Doctor.findOne({ doctor_id });
    if (!doctor) {
      return res.status(404).json({
        success: false,
        message: "Doctor profile not found",
      });
    }

    // Check if bookmark exists
    const bookmarkIndex = doctor.bookmarked_cases.findIndex(
      (id: any) => id.toString() === case_id.toString(),
    );

    if (bookmarkIndex === -1) {
      return res.status(404).json({
        success: false,
        message: "Bookmark not found",
      });
    }

    doctor.bookmarked_cases.splice(bookmarkIndex, 1);
    await doctor.save();

    res.status(200).json({
      success: true,
      message: "Bookmark removed successfully",
      data: {
        case_id,
        bookmarked_cases: doctor.bookmarked_cases,
      },
    });
  } catch (error) {
    console.error("Error removing bookmark:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
};

const getBookmarkedCases = async (req: Request, res: Response) => {
  try {
    const doctor_id = req.user?._id;

    if (!doctor_id) {
      return res.status(401).json({
        success: false,
        message: "User not authenticated",
      });
    }

    // Find doctor profile
    const doctor = await Doctor.findOne({ doctor_id });
    if (!doctor) {
      return res.status(404).json({
        success: false,
        message: "Doctor profile not found",
      });
    }

    // Get all bookmarked cases
    const bookmarkedCases = await DicomCase.find({
      _id: { $in: doctor.bookmarked_cases },
    }).lean();

    // Populate patient information for each case
    for (const caseItem of bookmarkedCases) {
      const patient = await DicomPatient.findById(caseItem.patient_id);
      if (patient) {
        (caseItem as any).patient = patient;
      }

      // ✅ FETCH NOTES FOR THIS CASE
      const notes = await Note.find({ case_id: caseItem._id })
        .populate('user_id', 'full_name email')
        .lean();
      (caseItem as any).notes = notes || [];

      // Count series and instances
      const series = await DicomSeries.find({ case_id: caseItem._id })
        .select("_id")
        .lean();
      const seriesIds = series.map((s) => s._id);
      const instanceCount = await DicomInstance.countDocuments({
        series_id: { $in: seriesIds },
      });
      (caseItem as any).series_count = series.length;
      (caseItem as any).instance_count = instanceCount;

      // Set defaults if they don't exist
      if (!caseItem.status) {
        (caseItem as any).status = "Unassigned";
      }
      if (!caseItem.case_type) {
        (caseItem as any).case_type = "Routine";
      }

      // Ensure patient_history is present
      if (!(caseItem as any).patient_history) {
        (caseItem as any).patient_history = [];
      }
    }

    res.status(200).json({
      success: true,
      message: "Bookmarked cases fetched successfully",
      count: bookmarkedCases.length,
      data: {
        cases: bookmarkedCases,
      },
    });
  } catch (error) {
    console.error("Error getting bookmarked cases:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
};

const getCaseById = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;

    if (!id) {
      return res.status(400).json({
        success: false,
        message: "Case ID is required",
      });
    }

    // Find the case by ID
    const caseItem = await DicomCase.findById(id).lean();

    if (!caseItem) {
      return res.status(404).json({
        success: false,
        message: "Case not found",
      });
    }

    // Populate patient information
    const patient = await DicomPatient.findById(caseItem.patient_id);
    if (patient) {
      (caseItem as any).patient = patient;
    }

    // Populate hospital information
    const hospital = await mongoose
      .model("Hospital")
      .findById(caseItem.hospital_id)
      .select("name pac_name")
      .lean();

    (caseItem as any).hospital_name = hospital ? (hospital as any).name : null;
    (caseItem as any).center_name = hospital
      ? (hospital as any).pac_name || (hospital as any).name
      : null;

    // Fetch series data with image counts for each series
    const series = await DicomSeries.find({ case_id: caseItem._id }).lean();

    // Add image count to each series
    const seriesWithImageCounts = await Promise.all(
      series.map(async (s) => {
        const imageCount = await DicomInstance.countDocuments({
          series_id: s._id,
        });
        return {
          ...s,
          image_count: imageCount,
        };
      }),
    );

    // Filter out series with 0 images and re-number them
    const filteredSeries = seriesWithImageCounts
      .filter((s) => s.image_count > 0)
      .map((s, index) => ({
        ...s,
        series_number: index + 1,
      }));

    (caseItem as any).series = filteredSeries;
    (caseItem as any).series_count = filteredSeries.length;
    (caseItem as any).instance_count = filteredSeries.reduce(
      (sum, s) => sum + s.image_count,
      0,
    );

    // Set defaults if they don't exist
    if (!caseItem.status) {
      (caseItem as any).status = "Unassigned";
    }
    if (!caseItem.case_type) {
      (caseItem as any).case_type = "Routine";
    }

    // Populate assigned_to user if it exists
    if (caseItem.assigned_to) {
      const assignedUser = await User.findById(caseItem.assigned_to)
        .select("full_name email role")
        .lean();
      if (assignedUser) {
        (caseItem as any).assigned_to = assignedUser;
      } else {
        (caseItem as any).assigned_to = null;
      }
    } else {
      (caseItem as any).assigned_to = null;
    }

    // Populate notes from the Note collection
    const notes = await Note.find({ case_id: caseItem._id })
      .populate("user_id", "full_name email")
      .sort({ created_at: -1 })
      .lean();

    // Transform notes to match frontend expectations
    const transformedNotes = notes.map((note) => ({
      ...note,
      createdAt: note.created_at,
      updatedAt: note.updated_at,
      created_by: note.user_id,
    }));

    (caseItem as any).notes = transformedNotes;

    // Ensure patient_history is present
    if (!(caseItem as any).patient_history) {
      (caseItem as any).patient_history = [];
    }

    res.status(200).json({
      success: true,
      message: "Case fetched successfully",
      data: caseItem,
    });
  } catch (error) {
    console.error("Error fetching case:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
};



/**
 * Update a case's metadata and upload patient history images
 */
const updateCase = async (req: Request, res: Response) => {
  try {
    const { case_id } = req.params;
    const { accession_number, body_part, description, case_type } = req.body;

    if (!case_id) {
      return res.status(400).json({
        success: false,
        message: "Case ID is required",
      });
    }

    // Find the case
    const caseItem = await DicomCase.findById(case_id);
    if (!caseItem) {
      return res.status(404).json({
        success: false,
        message: "Case not found",
      });
    }

    // Build update object with only provided fields
    const updateFields: any = {};

    if (accession_number !== undefined) {
      updateFields.accession_number = accession_number;
    }

    if (body_part !== undefined) {
      updateFields.body_part = body_part;
    }

    if (description !== undefined) {
      updateFields.description = description;
    }

    if (case_type !== undefined) {
      const validCaseTypes = ["Routine", "Critical"];
      if (!validCaseTypes.includes(case_type)) {
        return res.status(400).json({
          success: false,
          message: `Invalid case_type. Must be one of: ${validCaseTypes.join(", ")}`,
        });
      }
      updateFields.case_type = case_type;
    }

    // Handle patient_history image uploads
    const uploadedUrls: string[] = [];
    if (req.files && Array.isArray(req.files) && req.files.length > 0) {
      for (const file of req.files as Express.Multer.File[]) {
        const s3Url = await uploadToS3(file, "patient-history");
        uploadedUrls.push(s3Url);
      }
      // Append new URLs to existing patient_history
      updateFields.patient_history = [
        ...(caseItem.patient_history || []),
        ...uploadedUrls,
      ];
    }

    // Update the case
    const updatedCase = await DicomCase.findByIdAndUpdate(
      case_id,
      { $set: updateFields },
      { new: true },
    ).lean();

    res.status(200).json({
      success: true,
      message: "Case updated successfully",
      data: {
        case: updatedCase,
        uploaded_files: uploadedUrls.length > 0 ? uploadedUrls : undefined,
      },
    });
  } catch (error) {
    console.error("Error updating case:", error);
    res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  }
};

const deleteCase = async (req: Request, res: Response) => {
  const session = await mongoose.startSession();

  try {
    const { caseId } = req.params;

    if (!caseId || !mongoose.Types.ObjectId.isValid(caseId)) {
      return res.status(400).json({
        success: false,
        message: "Valid case ID is required",
      });
    }

    const caseItem = await DicomCase.findById(caseId)
      .select("_id hospital_id")
      .lean();

    if (!caseItem) {
      return res.status(404).json({
        success: false,
        message: "Case not found",
      });
    }

    const userHospitalIds = Array.isArray(req.user?.hospital_id)
      ? req.user.hospital_id
      : req.user?.hospital_id
      ? [req.user.hospital_id]
      : [];

    const userHospitalIdStrings = userHospitalIds.map((id: any) => id.toString());

    if (
      userHospitalIds.length === 0 ||
      !userHospitalIdStrings.includes(caseItem.hospital_id.toString())
    ) {
      return res.status(403).json({
        success: false,
        message: "You do not have access to delete this case",
      });
    }

    session.startTransaction();

    const seriesList = await DicomSeries.find({ case_id: caseItem._id })
      .select("_id")
      .session(session)
      .lean();
    const seriesIds = seriesList.map((series) => series._id);

    let deletedInstancesCount = 0;
    if (seriesIds.length > 0) {
      const deleteInstancesResult = await DicomInstance.deleteMany({
        series_id: { $in: seriesIds },
      }).session(session);
      deletedInstancesCount = deleteInstancesResult.deletedCount ?? 0;
    }

    const deleteSeriesResult = await DicomSeries.deleteMany({
      case_id: caseItem._id,
    }).session(session);

    const deleteNotesResult = await Note.deleteMany({
      case_id: caseItem._id,
    }).session(session);

    const deleteReportsResult = await Report.deleteMany({
      case_id: caseItem._id,
    }).session(session);

    await Patient.updateMany(
      { dicom_cases: caseItem._id },
      { $pull: { dicom_cases: caseItem._id } },
      { session },
    );

    await DicomCase.deleteOne({ _id: caseItem._id }).session(session);

    await session.commitTransaction();

    return res.status(200).json({
      success: true,
      message: "Case deleted successfully",
      data: {
        deleted_case_id: caseItem._id,
        deleted_series_count: deleteSeriesResult.deletedCount ?? 0,
        deleted_instances_count: deletedInstancesCount,
        deleted_notes_count: deleteNotesResult.deletedCount ?? 0,
        deleted_reports_count: deleteReportsResult.deletedCount ?? 0,
      },
    });
  } catch (error) {
    if (session.inTransaction()) {
      await session.abortTransaction();
    }
    console.error("Error deleting case:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error",
      error: error instanceof Error ? error.message : "Unknown error",
    });
  } finally {
    session.endSession();
  }
};

/**
 * Export case DICOM as a ZIP (streaming, optimized for large image counts).
 * Includes only original stored instances (is_renderable); excludes generated MPR/MIP (not stored in DB).
 */
const exportCaseDicomZip = async (req: Request, res: Response) => {
  try {
    const { caseId } = req.params;
    if (!caseId || !mongoose.Types.ObjectId.isValid(caseId)) {
      return res.status(400).json({
        success: false,
        error: "Valid case ID is required",
      });
    }

    const caseItem = await DicomCase.findById(caseId).lean();
    if (!caseItem) {
      return res.status(404).json({
        success: false,
        error: "Case not found",
      });
    }

    const patient = await DicomPatient.findById((caseItem as any).patient_id).lean();
    const patientName = (patient as any)?.name ?? "Unknown";
    const safeName = String(patientName).replace(/[^a-zA-Z0-9._-]/g, "_").replace(/_+/g, "_").slice(0, 100) || "Unknown";
    const dateStr = new Date().toISOString().slice(0, 10);
    const filename = `${safeName}_${dateStr}.zip`;

    const seriesList = await DicomSeries.find({ case_id: new mongoose.Types.ObjectId(caseId) })
      .sort({ series_number: 1 })
      .lean();
    if (!seriesList.length) {
      return res.status(404).json({
        success: false,
        error: "No series found for this case",
      });
    }

    const seriesIds = seriesList.map((s) => s._id);
    const instances = await DicomInstance.find({
      series_id: { $in: seriesIds },
      is_renderable: true,
      "storage.key": { $exists: true, $ne: "" },
    })
      .sort({ series_id: 1, sort_key: 1, instance_number: 1 })
      .lean();

    if (!instances.length) {
      return res.status(404).json({
        success: false,
        error: "No DICOM images found to export",
      });
    }

    const safe = (s: string) => s.replace(/[/\\]/g, "_");

    res.setHeader("Content-Type", "application/zip");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");

    const archive = archiver("zip", {
      zlib: { level: 6 },
      highWaterMark: 1024 * 1024,
    });
    archive.on("error", (err) => {
      console.error("Archiver error:", err);
      if (!res.headersSent) res.status(500).end();
    });
    archive.pipe(res);

    for (const inst of instances) {
      const zipPath = `${safe(inst.instance_uid)}.dcm`;

      try {
        const { stream } = await getObjectStream(inst.storage.key, inst.storage?.bucket);
        if (!stream) continue;
        const nodeStream =
          stream instanceof Readable ? stream : Readable.fromWeb(stream as any);
        archive.append(nodeStream, { name: zipPath });
      } catch (e: any) {
        continue;
      }
    }

    await archive.finalize();
  } catch (error) {
    console.error("Export DICOM ZIP error:", error);
    if (!res.headersSent) {
      res.status(500).json({
        success: false,
        error: error instanceof Error ? error.message : "Export failed",
      });
    }
  }
};

const createShareLink = async (req: Request, res: Response) => {
  try {
    const { caseId } = req.params;
    const user = req.user;
    if (!user) {
      return res.status(401).json({ success: false, message: "User not authenticated" });
    }
    if (!mongoose.Types.ObjectId.isValid(caseId as string)) {
      return res.status(400).json({ success: false, message: "Invalid case id" });
    }

    const caseDoc = await DicomCase.findById(caseId);
    if (!caseDoc) {
      return res.status(404).json({ success: false, message: "Case not found" });
    }

    // Hospital access check
    const userHospitalIds = (user.hospital_id || []).map((id: any) => id.toString());
    if (!userHospitalIds.includes(caseDoc.hospital_id.toString())) {
      return res.status(403).json({ success: false, message: "No access to this case" });
    }

    // Reuse an existing non-revoked link if it exists
    let link = await CaseShareLink.findOne({ case_id: caseDoc._id, revoked: false });
    if (!link) {
      const token = crypto.randomBytes(24).toString('hex');
      link = await CaseShareLink.create({
        token,
        case_id: caseDoc._id,
        hospital_id: caseDoc.hospital_id,
        created_by: user._id,
        revoked: false,
      });
    }

    return res.status(200).json({
      success: true,
      data: {
        token: link.token,
        // Full URL is constructed on the client (uses window.location.origin)
        path: `/viewer/shared/${link.token}`,
      },
    });
  } catch (error) {
    console.error("Error creating share link:", error);
    res.status(500).json({ success: false, message: "Internal server error" });
  }
};

export {
  getCases,
  getCaseById,
  assignCase,
  getAssignedCases,
  addNoteToCase,
  updateNote,
  addBookmark,
  removeBookmark,
  getBookmarkedCases,
  updateCase,
  deleteCase,
  exportCaseDicomZip,
  createShareLink,
};
