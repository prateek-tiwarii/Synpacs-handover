import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from "react";
import dicomParser from "dicom-parser";
import {
  ChevronDown,
  ChevronRight,
  Image,
  Layers,
  Calendar,
  FileText,
  Zap,
  Box,
  Crosshair,
  Camera,
  ScanLine,
  Star,
  File,
  Database,
  ClipboardList,
  FileCheck,
} from "lucide-react";
import {
  useViewerContext,
  type SidebarColumns,
  type SidebarPosition,
} from "@/components/ViewerLayout";
import toast from "react-hot-toast";
import { getCookie } from "@/lib/cookies";
import { generateDicomInstanceThumbnail } from "@/lib/dicom/thumbnail";

interface Series {
  _id: string;
  series_uid: string;
  description: string;
  modality: string;
  series_number: number;
  case_id: string;
  image_count: number;
}

interface TablePreviewRow {
  label: string;
  value: string;
  isHeader?: boolean;
}

const EMPTY_SERIES: Series[] = [];

const NON_PREVIEW_MODALITIES = new Set([
  "SR",
  "RTDOSE",
  "RTSTRUCT",
  "RTPLAN",
  "RTRECORD",
  "KO",
  "PR",
  "SEG",
  "REG",
  "FID",
  "DOC",
]);

const SR_TAGS = {
  ContentSequence: "x0040a730",
  ConceptNameCodeSequence: "x0040a043",
  ConceptCodeSequence: "x0040a168",
  ValueType: "x0040a040",
  TextValue: "x0040a160",
  NumericValue: "x0040a30a",
  MeasuredValueSequence: "x0040a300",
  CodeMeaning: "x00080104",
  MeasurementUnitsCodeSequence: "x004008ea",
} as const;

const MAX_TABLE_PREVIEW_ROWS = 5;
const MAX_TABLE_PREVIEW_TEXT = 24;
const TABLE_PREVIEW_DESCRIPTION_REGEX =
  /raw\s*data|ct\s*raw|patient\s*protocol|protocol\s*summary|dose\s*report|examination\s*report/i;
const SIDEBAR_THUMBNAIL_SIZE = 112;

const BASIC_PREVIEW_TAGS: Array<{ label: string; tag: string }> = [
  { label: "Patient Name", tag: "x00100010" },
  { label: "Patient ID", tag: "x00100020" },
  { label: "Study Date", tag: "x00080020" },
  { label: "Modality", tag: "x00080060" },
  { label: "Institution", tag: "x00080080" },
  { label: "Manufacturer", tag: "x00080070" },
  { label: "Model", tag: "x00081090" },
  { label: "Body Part", tag: "x00180015" },
  { label: "Protocol", tag: "x00181030" },
  { label: "Series Desc", tag: "x0008103e" },
  { label: "Study Desc", tag: "x00081030" },
];

const truncatePreviewText = (value: string): string => {
  const trimmed = value.trim();
  if (trimmed.length <= MAX_TABLE_PREVIEW_TEXT) return trimmed;
  return `${trimmed.slice(0, MAX_TABLE_PREVIEW_TEXT - 1)}…`;
};

const extractBasicPreviewRows = (
  dataSet: dicomParser.DataSet,
  rows: TablePreviewRow[],
): void => {
  for (const { label, tag } of BASIC_PREVIEW_TAGS) {
    if (rows.length >= MAX_TABLE_PREVIEW_ROWS) return;
    const raw = dataSet.string(tag);
    if (!raw) continue;
    const cleaned = raw.replace(/\^/g, " ").trim();
    if (!cleaned) continue;
    rows.push({
      label: truncatePreviewText(label),
      value: truncatePreviewText(cleaned),
    });
  }
};

const extractTablePreviewRows = (
  dataSet: dicomParser.DataSet,
  rows: TablePreviewRow[],
  depth = 0,
): void => {
  if (depth > 6 || rows.length >= MAX_TABLE_PREVIEW_ROWS) return;

  const contentSeq = dataSet.elements[SR_TAGS.ContentSequence];
  if (!contentSeq?.items) {
    if (depth === 0 && rows.length === 0) {
      extractBasicPreviewRows(dataSet, rows);
    }
    return;
  }

  for (const item of contentSeq.items) {
    if (rows.length >= MAX_TABLE_PREVIEW_ROWS) return;
    if (!item.dataSet) continue;

    const valueType = item.dataSet.string(SR_TAGS.ValueType) || "";

    let name = "";
    const nameSeq = item.dataSet.elements[SR_TAGS.ConceptNameCodeSequence];
    if (nameSeq?.items?.[0]?.dataSet) {
      name = nameSeq.items[0].dataSet.string(SR_TAGS.CodeMeaning) || "";
    }
    if (!name) continue;

    let value = "";
    switch (valueType) {
      case "TEXT":
        value = item.dataSet.string(SR_TAGS.TextValue) || "";
        break;
      case "CODE": {
        const codeSeq = item.dataSet.elements[SR_TAGS.ConceptCodeSequence];
        value = codeSeq?.items?.[0]?.dataSet?.string(SR_TAGS.CodeMeaning) || "";
        break;
      }
      case "NUM": {
        const measuredSeq = item.dataSet.elements[SR_TAGS.MeasuredValueSequence];
        if (measuredSeq?.items?.[0]?.dataSet) {
          const numVal =
            measuredSeq.items[0].dataSet.string(SR_TAGS.NumericValue) || "";
          const unitSeq =
            measuredSeq.items[0].dataSet.elements[
              SR_TAGS.MeasurementUnitsCodeSequence
            ];
          const unit = unitSeq?.items?.[0]?.dataSet?.string(SR_TAGS.CodeMeaning) || "";
          value = unit ? `${numVal} ${unit}` : numVal;
        }
        break;
      }
      case "CONTAINER":
        rows.push({
          label: truncatePreviewText(name),
          value: "",
          isHeader: true,
        });
        extractTablePreviewRows(item.dataSet, rows, depth + 1);
        continue;
      default:
        continue;
    }

    if (!value.trim()) continue;
    rows.push({
      label: truncatePreviewText(name),
      value: truncatePreviewText(value),
    });
  }
};

type ModalityFallback = {
  icon: typeof FileText;
  label: string;
  tooltip: string;
};

const MODALITY_FALLBACK: Record<string, ModalityFallback> = {
  SR: {
    icon: FileText,
    label: "Structured Report",
    tooltip: "Structured Report: machine-readable clinical report (e.g. CAD, measurements)",
  },
  RTDOSE: {
    icon: Zap,
    label: "Dose",
    tooltip: "Dose: radiation dose distribution from treatment planning",
  },
  RTSTRUCT: { icon: Box, label: "RT Structure", tooltip: "RT Structure: contours and regions of interest" },
  RTPLAN: { icon: Crosshair, label: "RT Plan", tooltip: "RT Plan: treatment plan parameters" },
  RTRECORD: { icon: FileText, label: "RT Record", tooltip: "RT Record: treatment session record" },
  SC: {
    icon: Camera,
    label: "Secondary Capture",
    tooltip: "Secondary Capture: screenshots, photos, or non-DICOM images saved as DICOM",
  },
  KO: { icon: Star, label: "Key Object", tooltip: "Key Object: key image selection" },
  PR: { icon: ScanLine, label: "Presentation State", tooltip: "Presentation State: display settings and annotations" },
  SEG: { icon: Layers, label: "Segmentation", tooltip: "Segmentation: segmentation mask or ROI" },
  DOC: { icon: File, label: "Document", tooltip: "Document: PDF or other document" },
  OT: { icon: File, label: "Other", tooltip: "Other: uncategorized modality" },
};

// Description-based fallbacks — checked FIRST so e.g. "Dose Report" / "Examination Report" (SR) get distinct icons
const DESCRIPTION_FALLBACKS: Array<{
  pattern: RegExp;
  icon: typeof FileText;
  label: string;
  tooltip: string;
}> = [
  {
    pattern: /dose\s*report|^dose$/i,
    icon: Zap,
    label: "Dose Report",
    tooltip: "Dose Report: radiation dose summary or report",
  },
  {
    pattern: /examination\s*report|^examination\s*report$/i,
    icon: FileCheck,
    label: "Examination Report",
    tooltip: "Examination Report: clinical examination or study report",
  },
  {
    pattern: /raw\s*data|ct\s*raw/i,
    icon: Database,
    label: "CT Raw Data",
    tooltip: "CT Raw Data: unprocessed or raw CT projection/sinogram data",
  },
  {
    pattern: /patient\s*protocol|protocol\s*summary/i,
    icon: ClipboardList,
    label: "Patient Protocol",
    tooltip: "Patient Protocol: scan protocol or acquisition parameters for the patient",
  },
];

const getModalityFallback = (modality: string): ModalityFallback | null => {
  const key = (modality || "").toUpperCase();
  return MODALITY_FALLBACK[key] ?? null;
};

const getSeriesFallback = (series: { modality?: string; description?: string }): ModalityFallback | null => {
  const desc = (series.description ?? "").trim();
  if (desc) {
    for (const { pattern, icon, label, tooltip } of DESCRIPTION_FALLBACKS) {
      if (pattern.test(desc)) return { icon, label, tooltip };
    }
  }
  return getModalityFallback(series.modality ?? "");
};

const SERIES_DND_MIME = "application/x-sync-pacs-series";

interface DragSeriesPayload {
  seriesId: string;
  kind: "regular" | "mpr";
}

const setSeriesDragData = (
  event: DragEvent<HTMLDivElement>,
  payload: DragSeriesPayload,
) => {
  event.dataTransfer.effectAllowed = "copyMove";
  event.dataTransfer.setData(SERIES_DND_MIME, JSON.stringify(payload));
  event.dataTransfer.setData("text/plain", payload.seriesId);
};

const formatCaseDate = (dateStr: string) => {
  if (!dateStr || dateStr.length !== 8) return dateStr;
  const year = dateStr.substring(0, 4);
  const month = dateStr.substring(4, 6);
  const day = dateStr.substring(6, 8);
  const date = new Date(parseInt(year), parseInt(month) - 1, parseInt(day));
  return date.toLocaleDateString("en-US", {
    year: "numeric",
    month: "short",
    day: "numeric",
  });
};

// Generate a consistent color based on series description
const getSeriesColor = (description: string): string => {
  const colors = [
    "#2a2a3a",
    "#3a2a2a",
    "#2a3a2a",
    "#2a3a3a",
    "#3a3a2a",
    "#3a2a3a",
    "#2a2a4a",
    "#4a2a2a",
  ];
  let hash = 0;
  for (let i = 0; i < description.length; i++) {
    hash = description.charCodeAt(i) + ((hash << 5) - hash);
  }
  return colors[Math.abs(hash) % colors.length];
};

const arePreviewMapsEqual = <T,>(
  left: Record<string, T>,
  right: Record<string, T>,
): boolean => {
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);

  if (leftKeys.length !== rightKeys.length) {
    return false;
  }

  return leftKeys.every((key) => Object.is(left[key], right[key]));
};

const areSetsEqual = (left: Set<string>, right: Set<string>): boolean => {
  if (left.size !== right.size) {
    return false;
  }

  for (const value of left) {
    if (!right.has(value)) {
      return false;
    }
  }

  return true;
};

const isExpectedThumbnailError = (error: unknown): boolean =>
  error instanceof Error &&
  (
    error.message === "Invalid DICOM dimensions" ||
    error.message === "Pixel Data not found"
  );

interface SeriesItemProps {
  series: Series;
  isSelected: boolean;
  onClick: () => void;
  onVisibilityChange?: (seriesId: string, isVisible: boolean) => void;
  thumbnailUrl?: string | null;
  thumbnailLoading?: boolean;
  tablePreviewRows?: TablePreviewRow[] | null;
  tablePreviewLoading?: boolean;
  loadProgress?: { fetched: number; total: number } | null;
  isDownloaded?: boolean;
  dragPayload?: DragSeriesPayload;
  isDraggable?: boolean;
  className?: string;
  isCompact?: boolean;
  singleLine?: boolean;
  showInlineImageCount?: boolean;
}

const TablePreviewThumbnail = ({
  rows,
  compact = false,
}: {
  rows: TablePreviewRow[];
  compact?: boolean;
}) => {
  const visibleRows = rows.slice(0, MAX_TABLE_PREVIEW_ROWS);
  return (
    <div className="w-full h-full p-1.5 flex flex-col bg-[#0b0f16]">
      <div className="text-[8px] text-cyan-300/80 font-semibold uppercase tracking-wide">
        Table Preview
      </div>
      <div className="mt-1 rounded border border-cyan-900/40 overflow-hidden bg-[#0f1520]">
        {visibleRows.length === 0 ? (
          <div className="px-1.5 py-1 text-[8px] text-gray-500">No table rows</div>
        ) : (
          visibleRows.map((row, index) => (
            <div
              key={`${row.label}-${index}`}
              className={`grid grid-cols-[1fr_1fr] ${
                index !== visibleRows.length - 1 ? "border-b border-cyan-950/30" : ""
              }`}
            >
              <div
                className={`px-1.5 py-0.5 text-[8px] truncate ${
                  row.isHeader ? "text-cyan-200 font-semibold col-span-2" : "text-slate-300"
                }`}
                title={row.label}
              >
                {row.label}
              </div>
              {!row.isHeader && (
                <div className="px-1.5 py-0.5 text-[8px] text-slate-400 truncate" title={row.value}>
                  {row.value}
                </div>
              )}
            </div>
          ))
        )}
      </div>
      {!compact && (
        <div className="mt-1 text-[7px] text-gray-500 uppercase tracking-wide">Small data only</div>
      )}
    </div>
  );
};

const SeriesItemSingleLine = ({
  series,
  isSelected,
  onClick,
  thumbnailUrl = null,
  thumbnailLoading = false,
  tablePreviewRows = null,
  tablePreviewLoading = false,
  loadProgress,
  isDownloaded = false,
  dragPayload,
  isDraggable = true,
  className = "",
}: Omit<SeriesItemProps, "isCompact" | "singleLine">) => (
  <div
    draggable={isDraggable}
    onDragStart={(event) => {
      if (!dragPayload) return;
      setSeriesDragData(event, dragPayload);
    }}
    onClick={onClick}
    className={`rounded-md overflow-hidden border transition-all ${className} ${
      isDraggable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
    } ${
      isSelected
        ? "border-blue-500 bg-blue-500/10 shadow-[0_0_0_1px_rgba(59,130,246,0.45)]"
        : "border-gray-700/60 bg-gray-900/70 hover:border-gray-500 hover:bg-gray-800/70"
    }`}
  >
    <div className="flex flex-col p-1.5 gap-1.5">
      {/* Thumbnail */}
      <div className="w-full h-[120px] rounded-md overflow-hidden bg-[#0a0a14] flex items-center justify-center relative">
        {tablePreviewRows && tablePreviewRows.length > 0 ? (
          <TablePreviewThumbnail rows={tablePreviewRows} compact />
        ) : tablePreviewLoading ? (
          <div className="w-full h-full p-2">
            <div className="w-full h-full rounded bg-gray-700/30 animate-pulse" />
          </div>
        ) : thumbnailUrl ? (
          <img
            src={thumbnailUrl}
            alt={`${series.description} preview`}
            className="w-full h-full object-contain"
            loading="lazy"
          />
        ) : thumbnailLoading ? (
          <div className="w-16 h-16 rounded bg-gray-700/40 animate-pulse" />
        ) : (() => {
          const fallback = getSeriesFallback(series);
          if (fallback?.label === "Structured Report") {
            const srTooltip = MODALITY_FALLBACK.SR?.tooltip ?? "Structured Report";
            return (
              <div className="flex flex-col items-center gap-1" title={srTooltip}>
                <FileText size={24} className="text-amber-400/80" />
                <div className="w-12 flex flex-col gap-[2px]">
                  <div className="w-full h-[2px] rounded-full bg-gray-500/50" />
                  <div className="w-[75%] h-[2px] rounded-full bg-gray-500/40" />
                </div>
              </div>
            );
          }
          if (fallback) {
            const FallbackIcon = fallback.icon;
            return (
              <div className="flex flex-col items-center gap-0.5" title={fallback.tooltip}>
                <FallbackIcon size={28} className="text-gray-400" />
                <span className="text-[9px] text-gray-500 font-medium">{fallback.label}</span>
              </div>
            );
          }
          return (
              <div title="Image series">
                <Image size={28} className="text-gray-500" />
              </div>
            );
        })()}
        <span className="absolute top-0.5 left-0.5 bg-black/70 backdrop-blur-sm px-1 rounded text-white font-mono text-[8px]">
          {series.modality}
        </span>
      </div>

      {/* Series info — single compact line */}
      <div className="flex items-center gap-1.5 min-w-0 px-0.5">
        <span className="text-blue-400 font-semibold text-[10px] shrink-0">
          S{series.series_number}
        </span>
        <span className="text-white text-[11px] font-medium truncate flex-1 min-w-0">
          {series.description || "Untitled"}
        </span>
        {isDownloaded && !loadProgress && (
          <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shrink-0" title="Downloaded" />
        )}
        <span className="text-gray-500 text-[10px] tabular-nums shrink-0">
          {series.image_count}
        </span>
      </div>
    </div>

    {loadProgress && loadProgress.total > 0 && (
      <div className="w-full h-0.5 bg-black">
        <div
          className="h-full bg-blue-500 transition-all duration-300"
          style={{
            width: `${(loadProgress.fetched / loadProgress.total) * 100}%`,
          }}
        />
      </div>
    )}
  </div>
);

const SeriesItemCard = ({
  series,
  isSelected,
  onClick,
  thumbnailUrl = null,
  thumbnailLoading = false,
  tablePreviewRows = null,
  tablePreviewLoading = false,
  loadProgress,
  isDownloaded = false,
  dragPayload,
  isDraggable = true,
  className = "",
  isCompact = false,
  showInlineImageCount = false,
}: Omit<SeriesItemProps, "singleLine">) => (
  <div
    draggable={isDraggable}
    onDragStart={(event) => {
      if (!dragPayload) return;
      setSeriesDragData(event, dragPayload);
    }}
    onClick={onClick}
    className={`rounded-lg overflow-hidden border transition-all ${className} ${
      isDraggable ? "cursor-grab active:cursor-grabbing" : "cursor-pointer"
    } ${
      isSelected
        ? "border-blue-500 bg-blue-500/10 shadow-[0_0_0_1px_rgba(59,130,246,0.45)]"
        : "border-gray-700 bg-gray-900/70 hover:border-gray-500 hover:bg-gray-800/70"
    }`}
  >
    <div className={isCompact ? "p-1" : "p-1.5"}>
      {/* Thumbnail */}
      <div
        className={`w-full flex items-center justify-center relative overflow-hidden bg-[#0a0a14] ${
          isCompact ? "h-[72px] rounded-sm" : "h-[120px] rounded-md"
        }`}
      >
        {tablePreviewRows && tablePreviewRows.length > 0 ? (
          <TablePreviewThumbnail rows={tablePreviewRows} compact={isCompact} />
        ) : tablePreviewLoading ? (
          <div className="w-full h-full flex items-center justify-center">
            <div
              className="rounded bg-gray-700/40 animate-pulse"
              style={{ width: "82%", height: "72%" }}
            />
          </div>
        ) : thumbnailUrl ? (
          <img
            src={thumbnailUrl}
            alt={`${series.description} preview`}
            className="w-full h-full object-contain"
            loading="lazy"
          />
        ) : thumbnailLoading ? (
          <div className="w-full h-full flex items-center justify-center">
            <div
              className="rounded bg-gray-700/40 animate-pulse"
              style={{ width: "60%", height: "60%" }}
            />
          </div>
        ) : (() => {
          const fallback = getSeriesFallback(series);
          const srTooltip = MODALITY_FALLBACK.SR?.tooltip ?? "Structured Report";
          if (fallback?.label === "Structured Report") {
            return (
              <div
                className="flex flex-col items-center justify-center w-full h-full px-2"
                title={srTooltip}
              >
                <div
                  className={`bg-gray-800 border border-gray-600/50 rounded shadow-sm flex flex-col items-center justify-center ${
                    isCompact
                      ? "w-[52px] h-[52px] gap-0.5 px-1"
                      : "w-[80px] h-[80px] gap-1 px-2"
                  }`}
                >
                  <FileText
                    size={isCompact ? 14 : 20}
                    className="text-amber-400/90 shrink-0"
                  />
                  <div className="w-full flex flex-col gap-[2px]">
                    <div className="w-full h-[2px] rounded-full bg-gray-500/50" />
                    <div className="w-[75%] h-[2px] rounded-full bg-gray-500/40" />
                    <div className="w-[60%] h-[2px] rounded-full bg-gray-500/30" />
                  </div>
                </div>
                <span
                  className={`text-amber-400/70 font-medium mt-1 ${
                    isCompact ? "text-[7px]" : "text-[9px]"
                  }`}
                >
                  Structured Report
                </span>
              </div>
            );
          }
          if (fallback) {
            const FallbackIcon = fallback.icon;
            return (
              <div
                className="flex flex-col items-center gap-1.5 opacity-80"
                title={fallback.tooltip}
              >
                <div
                  className={`flex items-center justify-center rounded-lg ${
                    isCompact ? "w-8 h-8" : "w-11 h-11"
                  }`}
                  style={{ backgroundColor: getSeriesColor(series.description) }}
                >
                  <FallbackIcon
                    size={isCompact ? 16 : 22}
                    className="text-gray-300"
                  />
                </div>
                <span
                  className={`text-gray-400 font-medium text-center leading-tight px-1 ${
                    isCompact ? "text-[7px]" : "text-[9px]"
                  }`}
                >
                  {fallback.label}
                </span>
              </div>
            );
          }
          return (
            <div className="flex flex-col items-center gap-1.5 opacity-80" title="Image series (no preview)">
              <div
                className={`flex items-center justify-center rounded-lg ${
                  isCompact ? "w-8 h-8" : "w-11 h-11"
                }`}
                style={{ backgroundColor: getSeriesColor(series.description) }}
              >
                <Image
                  size={isCompact ? 16 : 22}
                  className="text-gray-300"
                />
              </div>
              <span
                className={`text-gray-500 font-medium text-center leading-tight px-1 ${
                  isCompact ? "text-[7px]" : "text-[9px]"
                }`}
              >
                No Preview
              </span>
            </div>
          );
        })()}
        <span
          className={`absolute top-0.5 left-0.5 bg-black/70 backdrop-blur-sm px-1 rounded text-white font-mono ${
            isCompact ? "text-[7px]" : "text-[8px]"
          }`}
        >
          {series.modality}
        </span>
      </div>

      {/* Series info */}
      <div className={isCompact ? "min-w-0 mt-1" : "min-w-0 mt-1.5"}>
        <div className="flex items-center justify-between gap-2">
          <p
            className={`text-blue-300 font-semibold tracking-wide ${
              isCompact ? "text-[9px]" : "text-[10px]"
            }`}
          >
            SERIES {series.series_number}
          </p>
          {showInlineImageCount && (
            <div
              className="flex items-center gap-1 text-gray-400 shrink-0"
              title={`${series.image_count} images`}
            >
              {isDownloaded && !loadProgress && (
                <span
                  className={`${isCompact ? "h-1.5 w-1.5" : "h-2 w-2"} rounded-full bg-emerald-400`}
                  title="Downloaded"
                />
              )}
              <Image
                size={isCompact ? 10 : 12}
                className="text-gray-500"
                aria-hidden="true"
              />
              <span
                className={`tabular-nums ${
                  isCompact ? "text-[10px]" : "text-[11px]"
                }`}
              >
                {series.image_count}
              </span>
              <span className="sr-only">{series.image_count} images</span>
            </div>
          )}
        </div>
        <div className="mt-0.5 flex items-center justify-between gap-2">
          <p
            className={`text-white font-medium leading-tight break-words h-4 overflow-hidden ${
              isCompact ? "text-[10px]" : "text-[11px]"
            }`}
          >
            {series.description || "Untitled series"}
          </p>
        </div>
        {!showInlineImageCount && (
          <div className="mt-1">
            <p
              className={`text-gray-400 ${
                isCompact ? "text-[10px]" : "text-[11px]"
              }`}
            >
              {series.image_count} images
            </p>
            {isDownloaded && !loadProgress && (
              <div className="mt-1 flex items-center">
                <span
                  className={`${isCompact ? "h-1.5 w-1.5" : "h-2 w-2"} rounded-full bg-emerald-400`}
                  title="Downloaded"
                />
                <span className="sr-only">Downloaded</span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>

    {/* Download Progress Bar */}
    {loadProgress && loadProgress.total > 0 && (
      <div className="w-full h-1 bg-black">
        <div
          className="h-full bg-blue-500 transition-all duration-300"
          style={{
            width: `${(loadProgress.fetched / loadProgress.total) * 100}%`,
          }}
        />
      </div>
    )}
  </div>
);

const SeriesItem = ({
  singleLine = false,
  onVisibilityChange,
  series,
  ...props
}: SeriesItemProps) => {
  const itemRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const element = itemRef.current;
    if (!element || !onVisibilityChange || typeof IntersectionObserver === "undefined") {
      return;
    }

    const observer = new IntersectionObserver(
      ([entry]) => {
        onVisibilityChange(series._id, entry.isIntersecting);
      },
      {
        root: null,
        rootMargin: "240px 0px",
        threshold: 0.01,
      },
    );

    observer.observe(element);
    return () => {
      observer.disconnect();
      onVisibilityChange(series._id, false);
    };
  }, [onVisibilityChange, series._id]);

  const renderedItem = singleLine ? (
    <SeriesItemSingleLine series={series} {...props} />
  ) : (
    <SeriesItemCard series={series} {...props} />
  );

  return <div ref={itemRef}>{renderedItem}</div>;
};

// Study accordion for grouping series by date
interface StudyAccordionProps {
  date: string;
  description: string;
  seriesCount: number;
  imageCount: number;
  children: React.ReactNode;
  defaultOpen?: boolean;
  isCurrent?: boolean;
  showHeader?: boolean;
  contentClassName?: string;
}

const StudyAccordion = ({
  date,
  description,
  seriesCount,
  imageCount,
  children,
  defaultOpen = false,
  isCurrent = false,
  showHeader = true,
  contentClassName = "px-2 pb-2 space-y-1",
}: StudyAccordionProps) => {
  const [isOpen, setIsOpen] = useState(defaultOpen);

  if (!showHeader) {
    return <div className={contentClassName}>{children}</div>;
  }

  return (
    <div className={`border-b border-gray-700 ${isCurrent ? "bg-gray-800/30" : ""}`}>
      <button
        onClick={() => setIsOpen(!isOpen)}
        className="w-full flex items-center gap-2 p-2 hover:bg-gray-800 transition-colors text-left"
      >
        {isOpen ? (
          <ChevronDown size={14} className="text-gray-400 flex-shrink-0" />
        ) : (
          <ChevronRight size={14} className="text-gray-400 flex-shrink-0" />
        )}
        <Calendar size={14} className="text-gray-500 flex-shrink-0" />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <p className="text-xs text-white font-medium">{date}</p>
            {isCurrent && (
              <span className="text-[9px] bg-blue-600 px-1 rounded text-white">Current</span>
            )}
          </div>
          <p className="text-[10px] text-gray-400 truncate">
            {description} • {seriesCount} series • {imageCount} images
          </p>
        </div>
      </button>
      {isOpen && <div className={contentClassName}>{children}</div>}
    </div>
  );
};

interface ViewerSidebarProps {
  position?: SidebarPosition;
  columns?: SidebarColumns;
}

const ViewerSidebar = ({ position = "side", columns = 1 }: ViewerSidebarProps) => {
  const {
    caseData,
    selectedSeries,
    setSelectedSeries,
    setActivePaneSeries,
    selectedTemporarySeriesId,
    setSelectedTemporarySeriesId,
    seriesLoadProgress,
    downloadedSeriesIds,
    isVRTActive,
  } = useViewerContext();
  const API_BASE_URL =
    import.meta.env.VITE_API_BASE_URL || "http://localhost:8080";
  const [seriesThumbnails, setSeriesThumbnails] = useState<
    Record<string, string | null>
  >({});
  const seriesThumbnailsRef = useRef<Record<string, string | null>>({});
  const [seriesTablePreviews, setSeriesTablePreviews] = useState<
    Record<string, TablePreviewRow[] | null>
  >({});
  const seriesTablePreviewsRef = useRef<Record<string, TablePreviewRow[] | null>>({});
  const [visibleSeriesIds, setVisibleSeriesIds] = useState<Set<string>>(new Set());
  const seriesSignature =
    caseData?.series
      ?.map(
        (series) =>
          `${series._id}:${series.image_count}:${series.series_number}:${series.modality}:${series.description}`,
      )
      .join("|") ?? "";
  const stableSeries = useMemo(
    () => caseData?.series ?? EMPTY_SERIES,
    [seriesSignature],
  );

  // Handle selecting a regular series (deselect any temp series); set active pane so each pane can show different series
  const handleSelectSeries = (series: Series) => {
    if (isVRTActive) {
      toast("Exit VRT mode before switching series");
      return;
    }
    setSelectedSeries(series);
    setSelectedTemporarySeriesId(null);
    setActivePaneSeries(series._id);
  };

  const handleSeriesVisibilityChange = useCallback((seriesId: string, isVisible: boolean) => {
    setVisibleSeriesIds((prev) => {
      const alreadyVisible = prev.has(seriesId);
      if (isVisible === alreadyVisible) {
        return prev;
      }

      const next = new Set(prev);
      if (isVisible) {
        next.add(seriesId);
      } else {
        next.delete(seriesId);
      }
      return next;
    });
  }, []);

  useEffect(() => {
    const validSeriesIds = new Set(stableSeries.map((series) => series._id));
    setVisibleSeriesIds((prev) => {
      const next = new Set<string>();
      prev.forEach((seriesId) => {
        if (validSeriesIds.has(seriesId)) {
          next.add(seriesId);
        }
      });
      return areSetsEqual(prev, next) ? prev : next;
    });
  }, [stableSeries]);

  useEffect(() => {
    if (!stableSeries.length) {
      seriesThumbnailsRef.current = {};
      setSeriesThumbnails({});
      return;
    }

    const activeSeries = stableSeries.filter((series) => {
      if (series.image_count <= 0) return false;
      const modality = (series.modality || "").toUpperCase();
      return (
        !NON_PREVIEW_MODALITIES.has(modality) &&
        !TABLE_PREVIEW_DESCRIPTION_REGEX.test(series.description || "")
      );
    });
    const activeSeriesIds = new Set(activeSeries.map((series) => series._id));
    const nextThumbnails: Record<string, string | null> = {};
    for (const [seriesId, thumbnailUrl] of Object.entries(seriesThumbnailsRef.current)) {
      if (activeSeriesIds.has(seriesId)) {
        nextThumbnails[seriesId] = thumbnailUrl;
      }
    }
    const hasThumbnailMapChanged = !arePreviewMapsEqual(
      seriesThumbnailsRef.current,
      nextThumbnails,
    );
    seriesThumbnailsRef.current = nextThumbnails;
    if (hasThumbnailMapChanged) {
      setSeriesThumbnails(nextThumbnails);
    }

    const token = getCookie("jwt");
    const visibleActiveSeries = activeSeries.filter((series) =>
      visibleSeriesIds.has(series._id),
    );
    const missingSeries = visibleActiveSeries.filter(
      (series) => !(series._id in nextThumbnails),
    );
    if (missingSeries.length === 0) {
      return;
    }

    let cancelled = false;
    const queue = [...missingSeries];
    const workerCount = Math.min(2, queue.length);

    const loadOneSeriesThumbnail = async (seriesId: string): Promise<string | null> => {
      const middleResponse = await fetch(
        `${API_BASE_URL}/api/v1/series/${seriesId}/middle-instance`,
        {
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        },
      );

      // 404 is expected for series that have no renderable instances.
      if (middleResponse.status === 404) {
        return null;
      }

      if (!middleResponse.ok) {
        throw new Error(`Middle instance lookup failed (${middleResponse.status})`);
      }

      const middlePayload = await middleResponse.json();
      const middleInstanceUid = middlePayload?.data?.instance_uid as
        | string
        | undefined;

      if (!middleInstanceUid) {
        return null;
      }

      return generateDicomInstanceThumbnail(middleInstanceUid, {
        apiBaseUrl: API_BASE_URL,
        authToken: token || undefined,
        size: SIDEBAR_THUMBNAIL_SIZE,
      });
    };

    const runWorker = async () => {
      while (!cancelled) {
        const currentSeries = queue.shift();
        if (!currentSeries) return;

        try {
          const thumbnailUrl = await loadOneSeriesThumbnail(currentSeries._id);
          if (!cancelled) {
            setSeriesThumbnails((prev) => {
              if (Object.is(prev[currentSeries._id], thumbnailUrl)) {
                return prev;
              }
              const next = {
                ...prev,
                [currentSeries._id]: thumbnailUrl,
              };
              seriesThumbnailsRef.current = next;
              return next;
            });
          }
        } catch (error) {
          if (!isExpectedThumbnailError(error)) {
            console.error(
              `Failed to generate thumbnail for series ${currentSeries._id}`,
              error,
            );
          }
          if (!cancelled) {
            setSeriesThumbnails((prev) => {
              if (prev[currentSeries._id] === null) {
                return prev;
              }
              const next = {
                ...prev,
                [currentSeries._id]: null,
              };
              seriesThumbnailsRef.current = next;
              return next;
            });
          }
        }
      }
    };

    void Promise.all(Array.from({ length: workerCount }, () => runWorker()));

    return () => {
      cancelled = true;
    };
  }, [API_BASE_URL, seriesSignature, stableSeries, visibleSeriesIds]);

  useEffect(() => {
    if (!stableSeries.length) {
      seriesTablePreviewsRef.current = {};
      setSeriesTablePreviews({});
      return;
    }

    const tablePreviewSeries = stableSeries.filter((series) => {
      if (series.image_count <= 0) return false;
      const modality = (series.modality || "").toUpperCase();
      return (
        modality === "SR" ||
        TABLE_PREVIEW_DESCRIPTION_REGEX.test(series.description || "")
      );
    });

    const activeIds = new Set(tablePreviewSeries.map((series) => series._id));
    const nextPreviews: Record<string, TablePreviewRow[] | null> = {};
    for (const [seriesId, rows] of Object.entries(seriesTablePreviewsRef.current)) {
      if (activeIds.has(seriesId)) {
        nextPreviews[seriesId] = rows;
      }
    }
    const hasPreviewMapChanged = !arePreviewMapsEqual(
      seriesTablePreviewsRef.current,
      nextPreviews,
    );
    seriesTablePreviewsRef.current = nextPreviews;
    if (hasPreviewMapChanged) {
      setSeriesTablePreviews(nextPreviews);
    }

    const token = getCookie("jwt");
    const visibleTablePreviewSeries = tablePreviewSeries.filter((series) =>
      visibleSeriesIds.has(series._id),
    );
    const missingSeries = visibleTablePreviewSeries.filter(
      (series) => !(series._id in nextPreviews),
    );
    if (missingSeries.length === 0) {
      return;
    }

    let cancelled = false;
    const queue = [...missingSeries];
    const workerCount = Math.min(2, queue.length);

    const loadOneTablePreview = async (
      seriesId: string,
    ): Promise<TablePreviewRow[] | null> => {
      const seriesResponse = await fetch(
        `${API_BASE_URL}/api/v1/series/${seriesId}/instances`,
        {
          headers: {
            "Content-Type": "application/json",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
        },
      );

      if (!seriesResponse.ok) {
        throw new Error(`Series instances lookup failed (${seriesResponse.status})`);
      }

      const seriesPayload = await seriesResponse.json();
      const firstInstance = seriesPayload?.instances?.[0];
      const instanceUid = firstInstance?.instance_uid as string | undefined;

      if (!instanceUid) return null;

      let dicomResponse: Response;
      if (typeof firstInstance?.dicom_url === "string" && firstInstance.dicom_url) {
        dicomResponse = await fetch(firstInstance.dicom_url);
      } else {
        dicomResponse = await fetch(
          `${API_BASE_URL}/api/v1/instances/${instanceUid}/dicom`,
          {
            headers: {
              ...(token ? { Authorization: `Bearer ${token}` } : {}),
            },
          },
        );
      }

      if (!dicomResponse.ok) {
        throw new Error(`DICOM fetch failed (${dicomResponse.status})`);
      }

      const bytes = new Uint8Array(await dicomResponse.arrayBuffer());
      const dataSet = dicomParser.parseDicom(bytes);
      const rows: TablePreviewRow[] = [];
      extractTablePreviewRows(dataSet, rows, 0);
      return rows.slice(0, MAX_TABLE_PREVIEW_ROWS);
    };

    const runWorker = async () => {
      while (!cancelled) {
        const currentSeries = queue.shift();
        if (!currentSeries) return;

        try {
          const previewRows = await loadOneTablePreview(currentSeries._id);
          if (!cancelled) {
            setSeriesTablePreviews((prev) => {
              if (Object.is(prev[currentSeries._id], previewRows)) {
                return prev;
              }
              const next = {
                ...prev,
                [currentSeries._id]: previewRows,
              };
              seriesTablePreviewsRef.current = next;
              return next;
            });
          }
        } catch (error) {
          console.error(
            `Failed to generate table preview for series ${currentSeries._id}`,
            error,
          );
          if (!cancelled) {
            setSeriesTablePreviews((prev) => {
              if (prev[currentSeries._id] === null) {
                return prev;
              }
              const next = {
                ...prev,
                [currentSeries._id]: null,
              };
              seriesTablePreviewsRef.current = next;
              return next;
            });
          }
        }
      }
    };

    void Promise.all(Array.from({ length: workerCount }, () => runWorker()));

    return () => {
      cancelled = true;
    };
  }, [API_BASE_URL, seriesSignature, stableSeries, visibleSeriesIds]);

  const isHorizontal = position !== "side";
  const isCompact = isHorizontal;
  const isSingleLine = position === "side" && columns === 1;
  const showInlineImageCount = isHorizontal || (position === "side" && columns === 2);
  const gridClassName = columns === 2 ? "grid-cols-2 gap-2" : isSingleLine ? "grid-cols-1 gap-1" : "grid-cols-1 gap-3";
  const seriesListClassName = isHorizontal
    ? "flex gap-2 overflow-x-auto pb-1 items-stretch"
    : `grid ${gridClassName}`;
  const seriesItemClassName = isHorizontal
    ? "w-[160px] flex-shrink-0"
    : "";
  const borderClass =
    position === "side"
      ? "border-r"
      : position === "top"
        ? "border-b"
        : "border-t";
  const sizeClass = position === "side" ? "w-64" : "w-full h-36";

  if (!caseData) {
    return (
      <aside
        className={`${sizeClass} bg-gray-900 ${borderClass} border-gray-700 flex flex-col items-center justify-center p-4`}
      >
        <p className="text-red-400 text-sm text-center">No data available</p>
      </aside>
    );
  }

  return (
    <aside
      className={`${sizeClass} bg-gray-900 ${borderClass} border-gray-700 flex flex-col overflow-hidden`}
    >
      {/* Patient Header */}
      {position === "side" && (
        <div className="p-3 border-b border-gray-700 bg-gray-800/50">
          <p className="text-sm font-semibold text-white truncate">
            {caseData.patient?.name || "Unknown Patient"}
          </p>
          <p className="text-[11px] text-gray-400 mt-0.5">
            ID: {caseData.patient?.patient_id || "N/A"} • {caseData.patient?.sex || "U"}
          </p>
        </div>
      )}

      {/* VRT active indicator */}
      {isVRTActive && (
        <div
          className={`${isHorizontal ? "px-2 py-1" : "px-3 py-2"} bg-purple-900/30 border-b border-purple-800/50`}
        >
          <p className="text-[11px] text-purple-400 font-medium">VRT Mode Active</p>
          <p className="text-[10px] text-gray-500">Exit VRT to switch series</p>
        </div>
      )}

      {/* Studies List */}
      <div className={`flex-1 overflow-y-auto ${isVRTActive ? "opacity-50" : ""}`}>
        {/* Current Study */}
        <StudyAccordion
          date={formatCaseDate(caseData.case_date)}
          description={caseData.description}
          seriesCount={caseData.series_count}
          imageCount={caseData.instance_count}
          defaultOpen={true}
          isCurrent={true}
          showHeader={position === "side"}
          contentClassName={isHorizontal ? "px-2 pb-1" : "px-2 pb-2 space-y-1"}
        >
          <div className={seriesListClassName}>
            {caseData.series
              .filter((series) => series.image_count > 0)
              .sort((a, b) => a.series_number - b.series_number)
              .map((series) => (
                <SeriesItem
                  key={series._id}
                  series={series}
                  isSelected={
                    selectedSeries?._id === series._id &&
                    !selectedTemporarySeriesId
                  }
                  onClick={() => handleSelectSeries(series)}
                  onVisibilityChange={handleSeriesVisibilityChange}
                  thumbnailUrl={seriesThumbnails[series._id] ?? null}
                  thumbnailLoading={
                    visibleSeriesIds.has(series._id) &&
                    (series.modality || "").toUpperCase() !== "SR" &&
                    !(series._id in seriesThumbnails) &&
                    !NON_PREVIEW_MODALITIES.has((series.modality || "").toUpperCase())
                  }
                  tablePreviewRows={seriesTablePreviews[series._id] ?? null}
                  tablePreviewLoading={
                    visibleSeriesIds.has(series._id) &&
                    ((series.modality || "").toUpperCase() === "SR" ||
                      TABLE_PREVIEW_DESCRIPTION_REGEX.test(series.description || "")) &&
                    !(series._id in seriesTablePreviews)
                  }
                  dragPayload={{ seriesId: series._id, kind: "regular" }}
                  isDraggable={!isVRTActive}
                  loadProgress={
                    seriesLoadProgress?.seriesId === series._id
                      ? { fetched: seriesLoadProgress.fetched, total: seriesLoadProgress.total }
                      : null
                  }
                  isDownloaded={downloadedSeriesIds.has(series._id)}
                  className={seriesItemClassName}
                  isCompact={isCompact}
                  singleLine={isSingleLine}
                  showInlineImageCount={showInlineImageCount}
                />
              ))}
          </div>
        </StudyAccordion>

        {/* Placeholder for previous studies - would be populated from API */}
        {/* Previous studies would be fetched based on patient_id and displayed here */}
      </div>

      {/* Footer with selected series info */}
      <div
        className={`${isHorizontal ? "p-1" : "p-2"} border-t border-gray-700 bg-gray-800/50`}
      >
        <div className="text-[10px] text-gray-400">
          <span className="text-gray-500">Selected: </span>
          <span className="text-white">
            {selectedSeries ? `S${selectedSeries.series_number}` : "None"}
          </span>
          {selectedSeries && (
            <span className="text-gray-500"> • {selectedSeries.image_count} images</span>
          )}
        </div>
      </div>
    </aside>
  );
};

export default ViewerSidebar;
