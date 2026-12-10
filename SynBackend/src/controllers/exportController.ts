import type { Request, Response } from "express";
import mongoose from "mongoose";
import ExcelJS from "exceljs";
import { Document, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType, BorderStyle, AlignmentType, HeadingLevel } from "docx";
import { DicomCase } from "../models/dicomCaseModel.js";
import { DicomPatient } from "../models/dicomPatientModel.js";
import { DicomSeries } from "../models/dicomSeriesModel.js";
import { DicomInstance } from "../models/dicomInstanceModel.js";
import { User } from "../models/authModel.js";
import { Note } from "../models/noteModel.js";
import Doctor from "../models/doctorModel.js";
import { Report } from "../models/dicomReportModel.js";

type ExportType = "search" | "bookmarks" | "audit";
type ExportFormat = "excel" | "csv";

interface ExportRequestBody {
  exportType?: ExportType | string;
  fileFormat?: ExportFormat | string;
  columns?: string[];
  active_hospital?: string;
  searchFilters?: any;
  bookmarkOptions?: {
    caseIds?: string[];
    includeNotes?: boolean;
  };
  auditFilters?: {
    startDate?: string;
    endDate?: string;
    modalities?: string[];
  };
}

// Column configuration with mapping
// Column order matches the table display: Patient Name, Case ID, Age, Sex, Study Date & Time, 
// History Date & Time, Reporting Date & Time, Accession Number, Center, Referring Doctor,
// Image Count, Study Description, Modality, Case Type
const COLUMN_CONFIG: Record<string, { label: string; width: number }> = {
  patientName: { label: "Patient Name", width: 25 },
  patientId: { label: "Patient ID", width: 15 },
  caseId: { label: "Case ID", width: 20 },
  age: { label: "Age", width: 8 },
  sex: { label: "Sex", width: 8 },
  studyDate: { label: "Study Date", width: 15 },
  studyTime: { label: "Study Time", width: 12 },
  historyDate: { label: "History Date & Time", width: 20 },
  reportingDate: { label: "Reporting Date & Time", width: 20 },
  accessionNumber: { label: "Accession Number", width: 18 },
  center: { label: "Center", width: 25 },
  referringDoctor: { label: "Referring Doctor", width: 20 },
  imageCount: { label: "Image Count", width: 12 },
  description: { label: "Study Description", width: 30 },
  modality: { label: "Modality", width: 12 },
  caseType: { label: "Case Type", width: 12 },
  bodyPart: { label: "Body Part", width: 15 },
  dob: { label: "Date of Birth", width: 15 },
  status: { label: "Status", width: 12 },
  notes: { label: "Notes", width: 50 },
  bookmarkNotes: { label: "Bookmark Notes", width: 50 },
};

const toObjectId = (value: unknown): mongoose.Types.ObjectId | null => {
  if (value instanceof mongoose.Types.ObjectId) return value;
  if (typeof value === "string" && mongoose.Types.ObjectId.isValid(value)) {
    return new mongoose.Types.ObjectId(value);
  }
  return null;
};

const normalizeHospitalIds = (value: unknown): mongoose.Types.ObjectId[] => {
  if (Array.isArray(value)) {
    return value
      .map((entry) => toObjectId(entry))
      .filter((entry): entry is mongoose.Types.ObjectId => entry !== null);
  }

  const single = toObjectId(value);
  return single ? [single] : [];
};

const toDateOnly = (date: Date): string => {
  return date.toISOString().slice(0, 10);
};

// Calculate age from DOB
const calculateAge = (dob: string | undefined): string => {
  if (!dob) return "";
  try {
    // Handle YYYYMMDD or YYYY-MM-DD format
    let birthDate: Date;
    if (dob.includes("-")) {
      birthDate = new Date(dob);
    } else if (dob.length === 8) {
      birthDate = new Date(`${dob.slice(0, 4)}-${dob.slice(4, 6)}-${dob.slice(6, 8)}`);
    } else {
      return "";
    }
    const today = new Date();
    let age = today.getFullYear() - birthDate.getFullYear();
    const monthDiff = today.getMonth() - birthDate.getMonth();
    if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
      age--;
    }
    return age.toString();
  } catch {
    return "";
  }
};

// Format date from YYYYMMDD to readable format
const formatDate = (date: string | undefined): string => {
  if (!date) return "";
  try {
    if (date.includes("-")) return date;
    if (date.length === 8) {
      return `${date.slice(0, 4)}-${date.slice(4, 6)}-${date.slice(6, 8)}`;
    }
    return date;
  } catch {
    return "";
  }
};

// Format time from HHMMSS to HH:MM:SS
const formatTime = (time: string | undefined): string => {
  if (!time) return "";
  try {
    if (time.includes(":")) return time;
    if (time.length >= 6) {
      return `${time.slice(0, 2)}:${time.slice(2, 4)}:${time.slice(4, 6)}`;
    }
    return time;
  } catch {
    return "";
  }
};

// Format datetime
const formatDateTime = (date: Date | undefined | null): string => {
  if (!date) return "";
  try {
    return new Date(date).toISOString().replace("T", " ").slice(0, 19);
  } catch {
    return "";
  }
};

const getPatientDobValue = (patient: any): string | undefined => {
  const value = patient?.date_of_birth || patient?.dob || patient?.birth_date;
  return typeof value === "string" ? value : undefined;
};

// Build aggregation pipeline for fetching cases with all related data
const buildCaseAggregationPipeline = (
  matchStage: any,
  columns: string[]
): any[] => {
  const pipeline: any[] = [{ $match: matchStage }];

  // Lookup patient data
  pipeline.push({
    $lookup: {
      from: "dicom_patients",
      localField: "patient_id",
      foreignField: "_id",
      as: "patient",
    },
  });
  pipeline.push({ $unwind: { path: "$patient", preserveNullAndEmptyArrays: true } });

  // Lookup hospital data
  pipeline.push({
    $lookup: {
      from: "hospitals",
      localField: "hospital_id",
      foreignField: "_id",
      as: "hospital",
    },
  });
  pipeline.push({ $unwind: { path: "$hospital", preserveNullAndEmptyArrays: true } });



  // Lookup report for reporting date
  if (columns.includes("reportingDate") || columns.includes("reported") || columns.includes("reportStatus")) {
    pipeline.push({
      $lookup: {
        from: "reports",
        localField: "attached_report",
        foreignField: "_id",
        as: "report",
      },
    });
    pipeline.push({ $unwind: { path: "$report", preserveNullAndEmptyArrays: true } });
  }

  // Lookup series for series count
  pipeline.push({
    $lookup: {
      from: "dicom_series",
      localField: "_id",
      foreignField: "case_id",
      as: "series",
    },
  });

  // Lookup notes if needed
  if (columns.includes("notes") || columns.includes("bookmarkNotes")) {
    pipeline.push({
      $lookup: {
        from: "notes",
        localField: "notes",
        foreignField: "_id",
        as: "caseNotes",
        pipeline: [
          {
            $lookup: {
              from: "users",
              localField: "user_id",
              foreignField: "_id",
              as: "noteUser",
            },
          },
          { $unwind: { path: "$noteUser", preserveNullAndEmptyArrays: true } },
        ],
      },
    });
  }

  // Project required fields
  pipeline.push({
    $project: {
      case_uid: 1,
      accession_number: 1,
      case_date: 1,
      case_time: 1,
      modality: 1,
      description: 1,
      body_part: 1,
      status: 1,
      case_type: 1,
      reporting_status: 1,
      referring_physician: 1,
      createdAt: 1,
      updatedAt: 1,
      patient: 1,
      hospital: 1,

      report: { created_at: 1, reporting_status: 1 },
      seriesCount: { $size: "$series" },
      seriesIds: "$series._id",
      caseNotes: 1,
    },
  });

  return pipeline;
};

// Extract column value from case data
const extractColumnValue = (
  caseData: any,
  column: string,
  instanceCounts: Map<string, number>
): string => {
  switch (column) {
    case "patientId":
      return caseData.patient?.patient_id || "";
    case "patientName":
      return caseData.patient?.name || "";
    case "dob":
      return formatDate(getPatientDobValue(caseData.patient));
    case "age":
      return calculateAge(getPatientDobValue(caseData.patient));
    case "sex":
      return caseData.patient?.sex || "";
    case "modality":
      return caseData.modality || "";
    case "caseId":
      // Match table display: shows patient_id, not case_uid
      return caseData.patient?.patient_id || "";
    case "studyDate":
      return formatDate(caseData.case_date);
    case "studyTime":
      return formatTime(caseData.case_time);
    case "historyDate":
      return formatDateTime(caseData.updatedAt);
    case "reportingDate":
      return formatDateTime(caseData.report?.created_at);
    case "accessionNumber":
      return caseData.accession_number || "";
    case "center":
      return caseData.hospital?.name || "";
    case "referringDoctor":
      return caseData.referring_physician || "";
    case "imageCount":
      return (instanceCounts.get(caseData._id.toString()) || 0).toString();
    case "description":
      return caseData.description || "";
    case "modality":
      return caseData.modality || "";
    case "caseType":
      return caseData.case_type === "Critical" ? "Critical" : "Routine";
    case "bodyPart":
      return caseData.body_part || "";
    case "status":
      return caseData.status || "";
    case "notes":
      if (!caseData.caseNotes || caseData.caseNotes.length === 0) return "";
      return caseData.caseNotes
        .filter((note: any) => note.flag_type !== "bookmark_note")
        .map((note: any) => {
          const flagType = note.flag_type?.toUpperCase() || "ROUTINE";
          const userName = note.noteUser?.full_name || "Unknown";
          const date = formatDateTime(note.created_at);
          return `[${flagType}] ${note.note} (by ${userName}, ${date})`;
        })
        .join("; ");
    case "bookmarkNotes":
      if (!caseData.caseNotes || caseData.caseNotes.length === 0) return "";
      return caseData.caseNotes
        .filter((note: any) => note.flag_type === "bookmark_note")
        .map((note: any) => {
          const flagType = note.flag_type?.toUpperCase() || "BOOKMARK_NOTE";
          const userName = note.noteUser?.full_name || "Unknown";
          const date = formatDateTime(note.created_at);
          return `[${flagType}] ${note.note} (by ${userName}, ${date})`;
        })
        .join("; ");
    default:
      return "";
  }
};

// Build match stage for search filters
const buildSearchMatchStage = (
  hospitalId: mongoose.Types.ObjectId | mongoose.Types.ObjectId[],
  filters: any
): any => {
  const match: any = {};

  // Hospital filter
  if (Array.isArray(hospitalId)) {
    match.hospital_id = { $in: hospitalId };
  } else {
    match.hospital_id = hospitalId;
  }

  // Center/specific hospital filter
  if (filters?.centerId) {
    match.hospital_id = new mongoose.Types.ObjectId(filters.centerId);
  }

  // Date range filter
  if (filters?.startDate || filters?.endDate) {
    match.case_date = {};
    if (filters.startDate) {
      match.case_date.$gte = filters.startDate.replace(/-/g, "");
    }
    if (filters.endDate) {
      match.case_date.$lte = filters.endDate.replace(/-/g, "");
    }
  }

  // Modality filter
  if (filters?.modality) {
    match.modality = filters.modality.toUpperCase();
  }

  // Reported only filter
  if (filters?.reportedOnly === true) {
    match.reporting_status = "signed_off";
  }

  return match;
};

// Build patient match stage for age/sex filters
const buildPatientMatchStage = async (filters: any): Promise<mongoose.Types.ObjectId[] | null> => {
  const patientMatch: any = {};
  let needsPatientFilter = false;

  // Age range filter
  if (filters?.minAge || filters?.maxAge) {
    needsPatientFilter = true;
    const today = new Date();

    if (filters.minAge) {
      const maxBirthDate = new Date(today.getFullYear() - filters.minAge, today.getMonth(), today.getDate());
      const maxBirthDateStr = maxBirthDate.toISOString().slice(0, 10).replace(/-/g, "");
      patientMatch.date_of_birth = { ...patientMatch.date_of_birth, $lte: maxBirthDateStr };
    }

    if (filters.maxAge) {
      const minBirthDate = new Date(today.getFullYear() - filters.maxAge - 1, today.getMonth(), today.getDate());
      const minBirthDateStr = minBirthDate.toISOString().slice(0, 10).replace(/-/g, "");
      patientMatch.date_of_birth = { ...patientMatch.date_of_birth, $gte: minBirthDateStr };
    }
  }

  // Sex filter
  if (filters?.sex) {
    needsPatientFilter = true;
    patientMatch.sex = filters.sex.toUpperCase();
  }

  if (!needsPatientFilter) return null;

  const patients = await DicomPatient.find(patientMatch).select("_id").lean();
  return patients.map((p) => p._id);
};

// Get instance counts for multiple series
const getInstanceCounts = async (cases: any[]): Promise<Map<string, number>> => {
  const counts = new Map<string, number>();

  // Collect all series IDs
  const allSeriesIds: mongoose.Types.ObjectId[] = [];
  const caseSeriesMap = new Map<string, mongoose.Types.ObjectId[]>();

  for (const caseData of cases) {
    const seriesIds = caseData.seriesIds || [];
    caseSeriesMap.set(caseData._id.toString(), seriesIds);
    allSeriesIds.push(...seriesIds);
  }

  if (allSeriesIds.length === 0) return counts;

  // Count instances per series in one query
  const instanceCounts = await DicomInstance.aggregate([
    { $match: { series_id: { $in: allSeriesIds } } },
    { $group: { _id: "$series_id", count: { $sum: 1 } } },
  ]);

  // Build series ID to count map
  const seriesCountMap = new Map<string, number>();
  for (const item of instanceCounts) {
    seriesCountMap.set(item._id.toString(), item.count);
  }

  // Calculate total instance count per case
  for (const [caseId, seriesIds] of caseSeriesMap) {
    let total = 0;
    for (const seriesId of seriesIds) {
      total += seriesCountMap.get(seriesId.toString()) || 0;
    }
    counts.set(caseId, total);
  }

  return counts;
};

// Generate Excel file
const generateExcel = async (
  data: any[],
  columns: string[],
  exportType: string
): Promise<Buffer> => {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "SyncPAC";
  workbook.created = new Date();

  const worksheet = workbook.addWorksheet("Export Data");

  // Set up columns
  worksheet.columns = columns.map((col) => ({
    header: COLUMN_CONFIG[col]?.label || col,
    key: col,
    width: COLUMN_CONFIG[col]?.width || 15,
  }));

  // Style header row
  const headerRow = worksheet.getRow(1);
  headerRow.font = { bold: true, color: { argb: "FFFFFFFF" } };
  headerRow.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: { argb: "FF4472C4" },
  };
  headerRow.alignment = { vertical: "middle", horizontal: "center" };

  // Add data rows
  for (const row of data) {
    const rowData: Record<string, string> = {};
    for (const col of columns) {
      rowData[col] = row[col] || "";
    }
    worksheet.addRow(rowData);
  }

  // Auto filter
  worksheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: columns.length },
  };

  // Freeze header row
  worksheet.views = [{ state: "frozen", ySplit: 1 }];

  const buffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(buffer);
};

// Generate CSV
const generateCSV = (data: any[], columns: string[]): Buffer => {
  const headers = columns.map((col) => COLUMN_CONFIG[col]?.label || col);
  const rows = [headers.join(",")];

  for (const row of data) {
    const values = columns.map((col) => {
      let value = row[col] || "";
      // Escape quotes and wrap in quotes if contains comma or quote
      if (typeof value === "string" && (value.includes(",") || value.includes('"') || value.includes("\n"))) {
        value = `"${value.replace(/"/g, '""')}"`;
      }
      return value;
    });
    rows.push(values.join(","));
  }

  return Buffer.from(rows.join("\n"), "utf-8");
};

// Generate Word document
const generateWord = async (
  data: any[],
  columns: string[],
  exportType: string
): Promise<Buffer> => {
  const tableRows: TableRow[] = [];

  // Header row
  const headerCells = columns.map(
    (col) =>
      new TableCell({
        children: [
          new Paragraph({
            children: [new TextRun({ text: COLUMN_CONFIG[col]?.label || col, bold: true, size: 20 })],
            alignment: AlignmentType.CENTER,
          }),
        ],
        shading: { fill: "4472C4" },
      })
  );
  tableRows.push(new TableRow({ children: headerCells }));

  // Data rows
  for (const row of data) {
    const cells = columns.map(
      (col) =>
        new TableCell({
          children: [
            new Paragraph({
              children: [new TextRun({ text: row[col] || "", size: 18 })],
            }),
          ],
        })
    );
    tableRows.push(new TableRow({ children: cells }));
  }

  const doc = new Document({
    sections: [
      {
        children: [
          new Paragraph({
            text: `${exportType.charAt(0).toUpperCase() + exportType.slice(1)} Export`,
            heading: HeadingLevel.HEADING_1,
            alignment: AlignmentType.CENTER,
          }),
          new Paragraph({
            text: `Generated on ${new Date().toISOString().slice(0, 10)}`,
            alignment: AlignmentType.CENTER,
          }),
          new Paragraph({ text: "" }),
          new Table({
            rows: tableRows,
            width: { size: 100, type: WidthType.PERCENTAGE },
          }),
        ],
      },
    ],
  });

  return await Packer.toBuffer(doc);
};

// Main export handler
export const exportData = async (req: Request, res: Response) => {
  try {
    const body = (req.body || {}) as ExportRequestBody;
    const {
      exportType,
      fileFormat = "excel",
      columns,
      searchFilters,
      bookmarkOptions,
      auditFilters,
      active_hospital,
    } = body;

    const requestedColumns =
      Array.isArray(columns) && columns.length > 0
        ? columns
        : ["patientName", "caseId", "age", "sex", "studyDate", "description", "modality", "caseType"];

    // Validate export type
    if (typeof exportType !== "string" || !["search", "bookmarks", "audit"].includes(exportType)) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_EXPORT_TYPE", message: "Export type must be 'search', 'bookmarks', or 'audit'" },
      });
    }
    const normalizedExportType = exportType as ExportType;

    // Validate file format
    if (typeof fileFormat !== "string" || !["excel", "csv"].includes(fileFormat)) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_FILE_FORMAT", message: "File format must be 'excel' or 'csv'" },
      });
    }
    const normalizedFileFormat = fileFormat as ExportFormat;

    // Validate columns
    const validColumns = Object.keys(COLUMN_CONFIG);
    const invalidColumns = requestedColumns.filter((col: string) => !validColumns.includes(col));
    if (invalidColumns.length > 0) {
      return res.status(400).json({
        success: false,
        error: { code: "INVALID_COLUMNS", message: `Invalid columns: ${invalidColumns.join(", ")}` },
      });
    }

    const userHospitalIds = normalizeHospitalIds(req.user?.hospital_id);
    const activeHospitalId = toObjectId(active_hospital);

    if (activeHospitalId && userHospitalIds.length > 0) {
      const isAllowedActiveHospital = userHospitalIds.some((id) => id.equals(activeHospitalId));
      if (!isAllowedActiveHospital) {
        return res.status(403).json({
          success: false,
          error: { code: "INVALID_HOSPITAL", message: "Selected hospital is not accessible to the user" },
        });
      }
    }

    let hospitalId: mongoose.Types.ObjectId | mongoose.Types.ObjectId[] | null = null;
    if (activeHospitalId) {
      hospitalId = activeHospitalId;
    } else if (userHospitalIds.length === 1) {
      hospitalId = userHospitalIds[0] || null;
    } else if (userHospitalIds.length > 1) {
      hospitalId = userHospitalIds;
    }

    if (!hospitalId) {
      return res.status(400).json({
        success: false,
        error: { code: "NO_HOSPITAL", message: "User hospital ID not found" },
      });
    }

    let cases: any[] = [];
    let exportColumns: string[] = Array.from(new Set(requestedColumns));

    // Handle different export types
    switch (normalizedExportType) {
      case "search": {
        if (!searchFilters) {
          return res.status(400).json({
            success: false,
            error: { code: "MISSING_FILTERS", message: "Search filters are required for search export" },
          });
        }

        // Build match stage
        let matchStage = buildSearchMatchStage(hospitalId, searchFilters);

        // Handle patient filters (age, sex)
        const patientIds = await buildPatientMatchStage(searchFilters);
        if (patientIds !== null) {
          if (patientIds.length === 0) {
            // No patients match the criteria
            return res.status(200).json({
              success: true,
              data: { message: "No cases match the criteria", rowCount: 0 },
            });
          }
          matchStage.patient_id = { $in: patientIds };
        }

        // Execute aggregation
        const pipeline = buildCaseAggregationPipeline(matchStage, exportColumns);
        cases = await DicomCase.aggregate(pipeline);
        break;
      }

      case "bookmarks": {
        if (!bookmarkOptions?.caseIds || bookmarkOptions.caseIds.length === 0) {
          return res.status(400).json({
            success: false,
            error: { code: "MISSING_CASE_IDS", message: "Case IDs are required for bookmark export" },
          });
        }

        // Include both regular notes and bookmark notes as separate columns
        if (bookmarkOptions.includeNotes) {
          if (!exportColumns.includes("notes")) {
            exportColumns.push("notes");
          }
          if (!exportColumns.includes("bookmarkNotes")) {
            exportColumns.push("bookmarkNotes");
          }
        }

        const caseObjectIds = bookmarkOptions.caseIds
          .filter((id: string) => mongoose.Types.ObjectId.isValid(id))
          .map((id: string) => new mongoose.Types.ObjectId(id));

        if (caseObjectIds.length === 0) {
          return res.status(400).json({
            success: false,
            error: { code: "INVALID_CASE_IDS", message: "No valid case IDs provided for bookmark export" },
          });
        }

        const matchStage: any = {
          _id: { $in: caseObjectIds },
        };

        if (Array.isArray(hospitalId)) {
          matchStage.hospital_id = { $in: hospitalId };
        } else {
          matchStage.hospital_id = hospitalId;
        }

        const pipeline = buildCaseAggregationPipeline(matchStage, exportColumns);
        cases = await DicomCase.aggregate(pipeline);
        break;
      }

      case "audit": {
        if (!auditFilters?.startDate || !auditFilters?.endDate) {
          return res.status(400).json({
            success: false,
            error: { code: "INVALID_DATE_RANGE", message: "Start date and end date are required for audit export" },
          });
        }

        // Validate date range
        const startDate = new Date(auditFilters.startDate);
        const endDate = new Date(auditFilters.endDate);
        if (endDate < startDate) {
          return res.status(400).json({
            success: false,
            error: { code: "INVALID_DATE_RANGE", message: "End date must be after start date" },
          });
        }

        const matchStage: any = {};

        // Hospital filter
        if (Array.isArray(hospitalId)) {
          matchStage.hospital_id = { $in: hospitalId };
        } else {
          matchStage.hospital_id = hospitalId;
        }

        // Date range
        matchStage.case_date = {
          $gte: auditFilters.startDate.slice(0, 10).replace(/-/g, ""),
          $lte: auditFilters.endDate.slice(0, 10).replace(/-/g, ""),
        };

        // Modality filter
        if (auditFilters.modalities && auditFilters.modalities.length > 0) {
          matchStage.modality = { $in: auditFilters.modalities.map((m: string) => m.toUpperCase()) };
        }

        const pipeline = buildCaseAggregationPipeline(matchStage, exportColumns);
        cases = await DicomCase.aggregate(pipeline);
        break;
      }
    }

    // Get instance counts
    const instanceCounts = await getInstanceCounts(cases);

    // Transform data for export
    const exportData = cases.map((caseData) => {
      const row: Record<string, string> = {};
      for (const col of exportColumns) {
        row[col] = extractColumnValue(caseData, col, instanceCounts);
      }
      return row;
    });

    // Generate file based on format
    let fileBuffer: Buffer;
    let contentType: string;
    let fileExtension: string;

    switch (normalizedFileFormat) {
      case "excel":
        fileBuffer = await generateExcel(exportData, exportColumns, normalizedExportType);
        contentType = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
        fileExtension = "xlsx";
        break;
      case "csv":
        fileBuffer = generateCSV(exportData, exportColumns);
        contentType = "text/csv";
        fileExtension = "csv";
        break;
      default:
        throw new Error("Invalid file format");
    }

    const filename = `export_${normalizedExportType}_${new Date().toISOString().slice(0, 10)}.${fileExtension}`;

    res.setHeader("Content-Type", contentType);
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.setHeader("Content-Length", fileBuffer.length);

    return res.send(fileBuffer);
  } catch (error: any) {
    console.error("Export error:", error);
    return res.status(500).json({
      success: false,
      error: { code: "EXPORT_ERROR", message: error.message || "An error occurred during export" },
    });
  }
};

// Separate endpoints for each export type (Option B)
export const exportSearch = async (req: Request, res: Response) => {
  req.body.exportType = "search";
  req.body.searchFilters = req.body.filters;
  return exportData(req, res);
};

export const exportBookmarks = async (req: Request, res: Response) => {
  req.body.exportType = "bookmarks";
  req.body.bookmarkOptions = {
    caseIds: req.body.caseIds,
    includeNotes: req.body.includeNotes,
  };
  return exportData(req, res);
};

export const exportAudit = async (req: Request, res: Response) => {
  req.body.exportType = "audit";
  req.body.auditFilters = {
    startDate: req.body.startDate,
    endDate: req.body.endDate,
    modalities: req.body.modalities,
  };
  return exportData(req, res);
};
