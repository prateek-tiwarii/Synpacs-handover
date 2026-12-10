import { jsPDF } from "jspdf";

export interface ReportPdfPayload {
  report: {
    title?: string;
    content_html?: string;
    content_plain_text?: string;
    signature_block?: {
      doctor_name?: string;
      degree?: string;
      registration_number?: string;
      signed_at?: string;
    } | null;
  };
  patient?: {
    name?: string;
    patient_id?: string;
    sex?: string;
    dob?: string;
    date_of_birth?: string;
  } | null;
  doctor?: {
    qualification?: string;
    medical_registration_number?: string;
  } | null;
  case?: {
    accession_number?: string;
    case_date?: string;
    case_time?: string;
    modality?: string;
    description?: string;
    body_part?: string;
  } | null;
}

export interface DownloadReportResponse {
  success: boolean;
  data?: ReportPdfPayload & {
    report: ReportPdfPayload["report"] & {
      reporting_status?: string;
    };
  };
}

const stripHtml = (value: string): string => {
  if (!value) return "";
  if (typeof document === "undefined") {
    return value.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
  }

  const node = document.createElement("div");
  node.innerHTML = value;
  return (node.textContent || "").replace(/\s+\n/g, "\n").trim();
};

const formatDicomDate = (value?: string): string => {
  if (!value) return "N/A";
  if (/^\d{8}$/.test(value)) {
    return `${value.slice(6, 8)}-${value.slice(4, 6)}-${value.slice(0, 4)}`;
  }
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleDateString("en-GB");
};

const formatDicomTime = (value?: string): string => {
  if (!value) return "N/A";
  if (/^\d{6}/.test(value)) {
    return `${value.slice(0, 2)}:${value.slice(2, 4)}`;
  }
  return value;
};

const buildFilename = (payload: ReportPdfPayload): string => {
  const patientName = (payload.patient?.name || "report")
    .replace(/[^a-z0-9]+/gi, "_")
    .replace(/^_+|_+$/g, "");
  const studyDate = formatDicomDate(payload.case?.case_date).replace(/[^0-9-]/g, "");
  return `${patientName || "report"}_${studyDate || "study"}.pdf`;
};

const drawWrappedText = (
  doc: jsPDF,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number,
): number => {
  const lines = doc.splitTextToSize(text || "", maxWidth);
  lines.forEach((line: string, index: number) => {
    doc.text(line, x, y + index * lineHeight);
  });
  return y + lines.length * lineHeight;
};

export const downloadReportPdf = (
  payload: ReportPdfPayload,
  fileName?: string,
) => {
  const doc = new jsPDF({
    unit: "pt",
    format: "a4",
    compress: true,
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 42;
  const contentWidth = pageWidth - margin * 2;
  const footerY = pageHeight - 24;
  const lineHeight = 16;
  let cursorY = margin;

  const ensureSpace = (requiredHeight: number) => {
    if (cursorY + requiredHeight <= pageHeight - margin) return;
    const pageNumber = doc.getNumberOfPages();
    doc.setFontSize(10);
    doc.setTextColor(110, 118, 129);
    doc.text(`Page ${pageNumber}`, pageWidth - margin, footerY, {
      align: "right",
    });
    doc.addPage();
    cursorY = margin;
  };

  const reportTitle = payload.report.title || "Medical Report";
  const studyName =
    payload.case?.description || payload.case?.body_part || "Study";
  const reportText =
    payload.report.content_plain_text?.trim() ||
    stripHtml(payload.report.content_html || "");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(18);
  doc.setTextColor(15, 23, 42);
  doc.text(reportTitle, margin, cursorY);
  cursorY += 26;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(71, 85, 105);
  doc.text(
    `Study: ${studyName}    Modality: ${payload.case?.modality || "N/A"}    Accession: ${payload.case?.accession_number || "N/A"}`,
    margin,
    cursorY,
  );
  cursorY += 14;
  doc.text(
    `Patient: ${payload.patient?.name || "N/A"}    Patient ID: ${payload.patient?.patient_id || "N/A"}    Sex: ${payload.patient?.sex || "N/A"}`,
    margin,
    cursorY,
  );
  cursorY += 14;
  doc.text(
    `Date: ${formatDicomDate(payload.case?.case_date)}    Time: ${formatDicomTime(payload.case?.case_time)}`,
    margin,
    cursorY,
  );
  cursorY += 20;

  doc.setDrawColor(203, 213, 225);
  doc.line(margin, cursorY, pageWidth - margin, cursorY);
  cursorY += 22;

  doc.setFont("times", "normal");
  doc.setFontSize(12);
  doc.setTextColor(15, 23, 42);

  const paragraphs = reportText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((line) => line.trimEnd());

  paragraphs.forEach((paragraph) => {
    const text = paragraph.trim();
    ensureSpace(text ? lineHeight * 2 : lineHeight);
    if (!text) {
      cursorY += lineHeight * 0.8;
      return;
    }
    cursorY = drawWrappedText(
      doc,
      text,
      margin,
      cursorY,
      contentWidth,
      lineHeight,
    );
    cursorY += 6;
  });

  const signature = payload.report.signature_block;
  if (signature?.doctor_name) {
    ensureSpace(90);
    cursorY += 8;
    doc.setDrawColor(203, 213, 225);
    doc.line(margin, cursorY, pageWidth - margin, cursorY);
    cursorY += 18;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.text("Signed By", margin, cursorY);
    cursorY += 16;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text(signature.doctor_name, margin, cursorY);
    cursorY += 14;

    if (signature.degree || payload.doctor?.qualification) {
      doc.text(signature.degree || payload.doctor?.qualification || "", margin, cursorY);
      cursorY += 14;
    }

    const registration =
      signature.registration_number || payload.doctor?.medical_registration_number;
    if (registration) {
      doc.text(`Reg No: ${registration}`, margin, cursorY);
      cursorY += 14;
    }

    if (signature.signed_at) {
      doc.text(
        `Signed At: ${new Date(signature.signed_at).toLocaleString()}`,
        margin,
        cursorY,
      );
      cursorY += 14;
    }
  }

  const totalPages = doc.getNumberOfPages();
  for (let page = 1; page <= totalPages; page += 1) {
    doc.setPage(page);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.setTextColor(110, 118, 129);
    doc.text(`Page ${page}`, pageWidth - margin, footerY, { align: "right" });
  }

  doc.save(fileName || buildFilename(payload));
};
