import { useEffect, useState } from "react";
import dicomParser from "dicom-parser";
import { Loader2, Database, AlertCircle } from "lucide-react";
import { getCookie } from "@/lib/cookies";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Pagination,
  PaginationContent,
  PaginationItem,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";

interface MetadataInstance {
  instance_uid: string;
  instance_number?: number;
}

interface MetadataTableViewerProps {
  instances: MetadataInstance[];
  seriesDescription?: string;
  modality?: string;
  className?: string;
}

interface TableRow {
  label: string;
  value: string;
  isHeader?: boolean;
}

const TAGS = {
  PatientName: "x00100010",
  PatientID: "x00100020",
  PatientBirthDate: "x00100030",
  PatientSex: "x00100040",
  StudyDate: "x00080020",
  StudyTime: "x00080030",
  StudyDescription: "x00081030",
  StudyInstanceUID: "x0020000d",
  SeriesInstanceUID: "x0020000e",
  SeriesDescription: "x0008103e",
  SeriesNumber: "x00200011",
  Modality: "x00080060",
  InstitutionName: "x00080080",
  Manufacturer: "x00080070",
  ManufacturerModel: "x00081090",
  StationName: "x00081010",
  BodyPart: "x00180015",
  ProtocolName: "x00181030",
  ContentDate: "x00080023",
  ContentTime: "x00080033",
  AcquisitionDate: "x00080022",
  AcquisitionTime: "x00080032",
  KVP: "x00180060",
  ExposureTime: "x00181150",
  XRayTubeCurrent: "x00181151",
  SliceThickness: "x00180050",
  SpacingBetweenSlices: "x00180088",
  PixelSpacing: "x00280030",
  ContentSequence: "x0040a730",
  ConceptNameCodeSequence: "x0040a043",
  ConceptCodeSequence: "x0040a168",
  ValueType: "x0040a040",
  TextValue: "x0040a160",
  NumericValue: "x0040a30a",
  MeasuredValueSequence: "x0040a300",
  CodeMeaning: "x00080104",
  MeasurementUnitsCodeSequence: "x004008ea",
};

const formatDate = (dateStr?: string): string => {
  if (!dateStr || dateStr.length !== 8) return dateStr || "";
  return `${dateStr.slice(6, 8)}/${dateStr.slice(4, 6)}/${dateStr.slice(0, 4)}`;
};

const formatTime = (timeStr?: string): string => {
  if (!timeStr || timeStr.length < 6) return timeStr || "";
  return `${timeStr.slice(0, 2)}:${timeStr.slice(2, 4)}:${timeStr.slice(4, 6)}`;
};

const extractContentSequence = (
  dataSet: dicomParser.DataSet,
  rows: TableRow[],
  depth = 0,
): void => {
  if (depth > 10) return;
  const contentSeq = dataSet.elements[TAGS.ContentSequence];
  if (!contentSeq?.items) return;

  for (const item of contentSeq.items) {
    if (!item.dataSet) continue;
    const valueType = item.dataSet.string(TAGS.ValueType) || "";

    let name = "";
    const nameSeq = item.dataSet.elements[TAGS.ConceptNameCodeSequence];
    if (nameSeq?.items?.[0]?.dataSet) {
      name = nameSeq.items[0].dataSet.string(TAGS.CodeMeaning) || "";
    }
    if (!name) continue;

    let value = "";
    switch (valueType) {
      case "TEXT":
        value = item.dataSet.string(TAGS.TextValue) || "";
        break;
      case "CODE": {
        const codeSeq = item.dataSet.elements[TAGS.ConceptCodeSequence];
        value = codeSeq?.items?.[0]?.dataSet?.string(TAGS.CodeMeaning) || "";
        break;
      }
      case "NUM": {
        const measuredSeq = item.dataSet.elements[TAGS.MeasuredValueSequence];
        if (measuredSeq?.items?.[0]?.dataSet) {
          const numVal =
            measuredSeq.items[0].dataSet.string(TAGS.NumericValue) || "";
          const unitSeq =
            measuredSeq.items[0].dataSet.elements[
              TAGS.MeasurementUnitsCodeSequence
            ];
          const unit =
            unitSeq?.items?.[0]?.dataSet?.string(TAGS.CodeMeaning) || "";
          value = unit ? `${numVal} ${unit}` : numVal;
        }
        break;
      }
      case "CONTAINER":
        rows.push({ label: name, value: "", isHeader: true });
        extractContentSequence(item.dataSet, rows, depth + 1);
        continue;
    }

    if (value && value.trim()) {
      rows.push({ label: name, value: value.trim() });
    }
  }
};

export function MetadataTableViewer({
  instances,
  seriesDescription,
  modality,
  className = "",
}: MetadataTableViewerProps) {
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [tableData, setTableData] = useState<TableRow[]>([]);
  const [title, setTitle] = useState(seriesDescription || "DICOM Metadata");
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const API_BASE_URL =
    import.meta.env.VITE_API_BASE_URL || "http://localhost:8080";

  useEffect(() => {
    if (instances.length === 0) return;

    let mounted = true;
    const instance = instances[0];

    const load = async () => {
      try {
        setIsLoading(true);
        setError(null);

        const url = `${API_BASE_URL}/api/v1/instances/${instance.instance_uid}/dicom`;
        const response = await fetch(url, {
          headers: { Authorization: `Bearer ${getCookie("jwt")}` },
        });
        if (!response.ok)
          throw new Error(`Failed to fetch: ${response.statusText}`);

        const arrayBuffer = await response.arrayBuffer();
        if (!mounted) return;

        const byteArray = new Uint8Array(arrayBuffer);
        const dataSet = dicomParser.parseDicom(byteArray);

        const seriesDesc = dataSet.string(TAGS.SeriesDescription);
        if (seriesDesc) setTitle(seriesDesc);
        else if (seriesDescription) setTitle(seriesDescription);

        const rows: TableRow[] = [];

        const patientName = dataSet
          .string(TAGS.PatientName)
          ?.replace(/\^/g, " ")
          .trim();
        const patientID = dataSet.string(TAGS.PatientID);
        const patientBirthDate = dataSet.string(TAGS.PatientBirthDate);
        const patientSex = dataSet.string(TAGS.PatientSex);
        const studyDate = dataSet.string(TAGS.StudyDate);
        const studyTime = dataSet.string(TAGS.StudyTime);
        const studyDesc = dataSet.string(TAGS.StudyDescription);
        const institutionName = dataSet.string(TAGS.InstitutionName);
        const manufacturer = dataSet.string(TAGS.Manufacturer);
        const model = dataSet.string(TAGS.ManufacturerModel);
        const station = dataSet.string(TAGS.StationName);
        const bodyPart = dataSet.string(TAGS.BodyPart);
        const protocolName = dataSet.string(TAGS.ProtocolName);
        const seriesModality = dataSet.string(TAGS.Modality);
        const seriesNumber = dataSet.string(TAGS.SeriesNumber);
        const acquisitionDate = dataSet.string(TAGS.AcquisitionDate);
        const acquisitionTime = dataSet.string(TAGS.AcquisitionTime);
        const kvp = dataSet.string(TAGS.KVP);
        const exposureTime = dataSet.string(TAGS.ExposureTime);
        const tubeCurrent = dataSet.string(TAGS.XRayTubeCurrent);
        const sliceThickness = dataSet.string(TAGS.SliceThickness);
        const spacing = dataSet.string(TAGS.SpacingBetweenSlices);
        const pixelSpacing = dataSet.string(TAGS.PixelSpacing);

        rows.push({ label: "Patient", value: "", isHeader: true });
        if (patientName) rows.push({ label: "Name", value: patientName });
        if (patientID) rows.push({ label: "ID", value: patientID });
        if (patientBirthDate)
          rows.push({
            label: "Birth Date",
            value: formatDate(patientBirthDate),
          });
        if (patientSex) rows.push({ label: "Sex", value: patientSex });

        rows.push({ label: "Study", value: "", isHeader: true });
        if (studyDesc) rows.push({ label: "Description", value: studyDesc });
        if (studyDate)
          rows.push({
            label: "Date",
            value:
              studyDate && studyTime
                ? `${formatDate(studyDate)} ${formatTime(studyTime)}`
                : formatDate(studyDate),
          });
        if (institutionName)
          rows.push({ label: "Institution", value: institutionName });

        rows.push({ label: "Series", value: "", isHeader: true });
        if (seriesNumber) rows.push({ label: "Number", value: seriesNumber });
        if (seriesDesc) rows.push({ label: "Description", value: seriesDesc });
        if (seriesModality || modality)
          rows.push({
            label: "Modality",
            value: seriesModality || modality || "",
          });
        if (bodyPart) rows.push({ label: "Body Part", value: bodyPart });
        if (protocolName)
          rows.push({ label: "Protocol", value: protocolName });

        if (manufacturer || model || station) {
          rows.push({ label: "Equipment", value: "", isHeader: true });
          if (manufacturer)
            rows.push({ label: "Manufacturer", value: manufacturer });
          if (model) rows.push({ label: "Model", value: model });
          if (station) rows.push({ label: "Station", value: station });
        }

        const acqRows: TableRow[] = [];
        if (acquisitionDate)
          acqRows.push({
            label: "Date/Time",
            value:
              acquisitionDate && acquisitionTime
                ? `${formatDate(acquisitionDate)} ${formatTime(acquisitionTime)}`
                : formatDate(acquisitionDate),
          });
        if (kvp) acqRows.push({ label: "KVP", value: kvp });
        if (exposureTime)
          acqRows.push({ label: "Exposure Time", value: `${exposureTime} ms` });
        if (tubeCurrent)
          acqRows.push({
            label: "X-Ray Tube Current",
            value: `${tubeCurrent} mA`,
          });
        if (sliceThickness)
          acqRows.push({
            label: "Slice Thickness",
            value: `${sliceThickness} mm`,
          });
        if (spacing)
          acqRows.push({
            label: "Spacing Between Slices",
            value: `${spacing} mm`,
          });
        if (pixelSpacing)
          acqRows.push({ label: "Pixel Spacing", value: pixelSpacing });
        if (acqRows.length > 0) {
          rows.push({ label: "Acquisition", value: "", isHeader: true });
          rows.push(...acqRows);
        }

        const beforeContent = rows.length;
        extractContentSequence(dataSet, rows);
        if (rows.length > beforeContent) {
          rows.splice(beforeContent, 0, {
            label: "Content",
            value: "",
            isHeader: true,
          });
        }

        rows.push({ label: "Instances", value: "", isHeader: true });
        rows.push({ label: "Count", value: String(instances.length) });

        if (mounted) setTableData(rows);
      } catch (err) {
        console.error("Error loading metadata:", err);
        if (mounted)
          setError(err instanceof Error ? err.message : "Failed to load");
      } finally {
        if (mounted) setIsLoading(false);
      }
    };

    load();
    return () => {
      mounted = false;
    };
  }, [instances, API_BASE_URL, seriesDescription, modality]);

  useEffect(() => {
    setCurrentPage(1);
  }, [tableData.length, pageSize]);

  if (isLoading) {
    return (
      <div
        className={`flex items-center justify-center bg-[#0a0a0f] ${className}`}
      >
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 text-blue-500 animate-spin" />
          <p className="text-gray-500 text-sm">Loading metadata...</p>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div
        className={`flex items-center justify-center bg-[#0a0a0f] ${className}`}
      >
        <div className="text-center">
          <AlertCircle className="w-10 h-10 text-red-500/80 mx-auto mb-3" />
          <p className="text-red-400 text-sm">{error}</p>
        </div>
      </div>
    );
  }

  const totalPages = Math.max(1, Math.ceil(tableData.length / pageSize));
  const paginatedTableData = tableData.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize,
  );

  return (
    <div
      className={`min-w-0 overflow-auto overscroll-contain bg-[#0a0a0f] ${className}`}
    >
      <div className="w-full max-w-4xl min-w-0 mx-auto p-8">
        <div className="flex items-center gap-4 mb-8 pb-6 border-b border-gray-800/60">
          <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-amber-500/20 to-amber-600/10 flex items-center justify-center border border-amber-500/20">
            <Database className="w-6 h-6 text-amber-400" />
          </div>
          <div>
            <h1 className="text-xl font-semibold text-white tracking-tight">
              {title}
            </h1>
            <p className="text-gray-500 text-sm mt-0.5">
              Non-image DICOM series (metadata view)
            </p>
          </div>
        </div>

        {tableData.length > 0 ? (
          <div className="bg-[#111118] rounded-xl border border-gray-800/60 overflow-hidden">
            <table className="w-full">
              <tbody>
                {paginatedTableData.map((row, idx) =>
                  row.isHeader ? (
                    <tr key={idx} className="bg-gray-800/30">
                      <td
                        colSpan={2}
                        className="px-5 py-3 text-xs font-semibold text-gray-400 uppercase tracking-wider"
                      >
                        {row.label}
                      </td>
                    </tr>
                  ) : (
                    <tr
                      key={idx}
                      className="border-t border-gray-800/40 hover:bg-gray-800/20 transition-colors"
                    >
                      <td className="px-5 py-3.5 text-sm text-gray-400 w-[200px] align-top">
                        {row.label}
                      </td>
                      <td className="px-5 py-3.5 text-sm text-gray-100 break-all">
                        {row.value}
                      </td>
                    </tr>
                  ),
                )}
              </tbody>
            </table>
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 px-5 py-3 border-t border-gray-800/60 bg-[#0f0f16]">
              <div className="flex items-center gap-2">
                <p className="text-xs text-gray-400">Rows per page</p>
                <Select
                  value={`${pageSize}`}
                  onValueChange={(value) => {
                    setPageSize(Number(value));
                    setCurrentPage(1);
                  }}
                >
                  <SelectTrigger className="h-7 w-24 text-xs border-gray-700 bg-[#111118] text-gray-200">
                    <SelectValue placeholder={`${pageSize}`} />
                  </SelectTrigger>
                  <SelectContent side="top">
                    {[10, 20, 50].map((size) => (
                      <SelectItem
                        key={size}
                        value={`${size}`}
                        className="text-xs"
                      >
                        {size}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="flex items-center gap-4">
                <p className="text-xs text-gray-400">
                  Page {currentPage} of {totalPages}
                </p>
                <Pagination className="mx-0 w-auto justify-start">
                  <PaginationContent>
                    <PaginationItem>
                      <PaginationPrevious
                        href="#"
                        onClick={(e) => {
                          e.preventDefault();
                          setCurrentPage((prev) => Math.max(1, prev - 1));
                        }}
                        className={
                          currentPage <= 1
                            ? "pointer-events-none opacity-50 text-gray-500"
                            : "cursor-pointer text-gray-300 hover:text-white"
                        }
                      />
                    </PaginationItem>
                    <PaginationItem>
                      <PaginationNext
                        href="#"
                        onClick={(e) => {
                          e.preventDefault();
                          setCurrentPage((prev) =>
                            Math.min(totalPages, prev + 1),
                          );
                        }}
                        className={
                          currentPage >= totalPages
                            ? "pointer-events-none opacity-50 text-gray-500"
                            : "cursor-pointer text-gray-300 hover:text-white"
                        }
                      />
                    </PaginationItem>
                  </PaginationContent>
                </Pagination>
              </div>
            </div>
          </div>
        ) : (
          <div className="bg-[#111118] rounded-xl border border-gray-800/60 p-12 text-center">
            <Database className="w-10 h-10 text-gray-700 mx-auto mb-3" />
            <p className="text-gray-500">No metadata found</p>
          </div>
        )}
      </div>
    </div>
  );
}

export default MetadataTableViewer;
