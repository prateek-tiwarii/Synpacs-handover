import { useEffect, useState, useMemo } from "react";
import { apiService } from "@/lib/api";
import {
  type ColumnDef,
  type ColumnSizingState,
  type RowSelectionState,
  type VisibilityState,
} from "@tanstack/react-table";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { ArrowRight, ChevronDown, ChevronUp, SlidersHorizontal, ClipboardCheck, FolderOpen, AlertTriangle, Link2, ShieldCheck, Copy, Check, Settings } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Link } from "react-router-dom";
import { format } from "date-fns";
import { DataTable, CellWithCopy } from "@/components/common/DataTable";
import FilterPanel, { type FilterState } from "@/components/common/FilterPanel";
import { openReportInSingleWindow } from "@/lib/reportWindow";
import { downloadReportPdf } from "@/lib/reportPdf";
import PatientHistoryModal from "@/components/dashboard/doctorDashboard/molecules/PatientHistoryModal";
import DocumentDialog from "@/components/dashboard/doctorDashboard/molecules/DocumentDialog";
import toast from "react-hot-toast";

interface AssignedDoctor {
  _id: string;
  email: string;
  full_name: string;
}

interface CaseInfo {
  case_uid: string;
  body_part: string;
 }

interface AttachedReport {
  _id: string;
  title: string;
  is_draft: boolean;
  is_reviewed: boolean;
  is_signed_off: boolean;
  created_by?: {
    _id: string;
    email: string;
    full_name: string;
  };
  created_at: string;
}

interface Patient {
  _id: string;
  patient_doc_id?: string;
  name: string;
  pac_patinet_id: string;
  dob?: string;
  hospital_id?: string;
  hospital_name?: string;
  case_type?: string;
  sex: string;
  age: string;
  case_description?: string;
  description?: string;
  case: CaseInfo;
  body_part?: string;
  modality?: string;
  case_uid?: string;
  case_date?: string;
  case_time?: string;
  treatment_type?: string;
  date_of_capture?: string;
  referring_doctor?: string;
  referring_physician?: string;
  accession_number?: string;
  pac_images?: string[];
  pac_images_count?: number;
  instance_count?: number;
  status: string;
  reporting_status?: string;
  updatedAt?: string;
  assigned_to: string | AssignedDoctor | null;
  attached_report?: AttachedReport | null;
  patient_history?: string[];
  docs?: any[];
}

interface Case {
  _id: string;
  case_uid: string;
  accession_number: string;
  description: string;
  hospital_id: string;
  hospital_name: string;
  patient_id: string;
  referring_physician: string | null;
  case_date: string;
  case_time: string;
  body_part: string;
  assigned_to: AssignedDoctor | null;
  case_type: string;
  status: string;
  attached_report: AttachedReport | null;
  patient: {
    _id: string;
    patient_id: string;
    dob: string;
    name: string;
    sex: string;
  };
}

interface ApiResponse {
  success: boolean;
  message: string;
  count: number;
  pagination: {
    currentPage: number;
    pageSize: number;
    totalCases: number;
    totalPages: number;
    hasNextPage: boolean;
    hasPrevPage: boolean;
  };
  data: {
    cases: Case[];
  };
}

// Default column visibility configuration
const DEFAULT_COLUMN_VISIBILITY: VisibilityState = {
  select: true,
  actions: true,
  name: true,
  case_id: true,
  age: true,
  sex: true,
  study_date_time: true,
  history_date_time: true,
  reporting_date_time: false,
  accession_number: true,
  center: true,
  referring_doctor: true,
  image_count: true,
  description: true,
  modality: true,
  case_type: true,
  status: true,
  assigned_to: true,
  reported: true,
};

const STORAGE_KEY = 'recent_pacs_table_columns_v2';
const STORAGE_KEY_COLUMN_SIZING = 'recent_pacs_table_column_sizing_v2';

interface RecentPatientTableProps {
  onDateRangeChange?: (dateRange: { from: string; to: string }) => void;
  externalDateRange?: { from: string; to: string };
  selectedHospitals?: string[];
  defaultPeriodDays?: number;
  title?: string;
  description?: string;
  showViewAllLink?: boolean;
  availableCenters?: { id: string; name: string }[];
}

const RecentPatientTable = ({
  onDateRangeChange,
  externalDateRange,
  selectedHospitals,
  defaultPeriodDays = 3,
  title = "Recently Added Cases",
  description = "The Recent Cases added to the system",
  showViewAllLink = true,
  availableCenters: availableCentersProp,
}: RecentPatientTableProps = {}) => {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
  const [isFilterCollapsed, setIsFilterCollapsed] = useState(true);
  const [internalCenters, setInternalCenters] = useState<{ id: string; name: string }[]>([]);
  const availableCenters = availableCentersProp ?? internalCenters;
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [selectedPatientForHistory, setSelectedPatientForHistory] = useState<Patient | null>(null);
  const [documentDialogOpen, setDocumentDialogOpen] = useState(false);
  const [selectedPatientForDocs, setSelectedPatientForDocs] = useState<Patient | null>(null);
  const [shareDialogOpen, setShareDialogOpen] = useState(false);
  const [sharePatientName, setSharePatientName] = useState<string>("");
  const [shareUrl, setShareUrl] = useState<string>("");
  const [shareLoadingCaseId, setShareLoadingCaseId] = useState<string | null>(null);
  const [shareCopied, setShareCopied] = useState(false);

  const handleCreateShareLink = async (patient: Patient) => {
    if (shareLoadingCaseId) return;
    setShareLoadingCaseId(patient._id);
    try {
      const response = await apiService.createShareLink(patient._id);
      if (response.success && response.data?.path) {
        const url = `${window.location.origin}${response.data.path}`;
        setShareUrl(url);
        setSharePatientName(patient.name || "");
        setShareCopied(false);
        setShareDialogOpen(true);
      } else {
        toast.error("Failed to generate share link");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to generate share link");
    } finally {
      setShareLoadingCaseId(null);
    }
  };

  const handleCopyShareUrl = async () => {
    if (!shareUrl) return;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setShareCopied(true);
      toast.success("Link copied to clipboard");
      setTimeout(() => setShareCopied(false), 2000);
    } catch {
      toast.error("Could not copy to clipboard");
    }
  };

  // Fetch available centers only when the parent doesn't provide them
  useEffect(() => {
    if (availableCentersProp) return;
    const fetchCenters = async () => {
      try {
        const response = await apiService.getAllManagedHospitals() as any;
        if (response.success && response.data) {
          const centers = response.data.map((hospital: any) => ({
            id: hospital._id,
            name: hospital.hospital_name || hospital.name
          }));
          setInternalCenters(centers);
        }
      } catch (error) {
        console.error('Failed to fetch centers:', error);
      }
    };
    fetchCenters();
  }, [availableCentersProp]);

  const [isColumnModalOpen, setIsColumnModalOpen] = useState(false);

  // Initialize column visibility from localStorage or use default
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        return { ...parsed, select: true, actions: true };
      }
    } catch (error) {
      console.error('Failed to load column visibility from localStorage:', error);
    }
    return DEFAULT_COLUMN_VISIBILITY;
  });

  const [columnSizing, setColumnSizing] = useState<ColumnSizingState>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY_COLUMN_SIZING);
      if (stored) return JSON.parse(stored);
    } catch (error) {
      console.error('Failed to load column sizing from localStorage:', error);
    }
    return {};
  });

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_COLUMN_SIZING, JSON.stringify(columnSizing));
    } catch (error) {
      console.error('Failed to save column sizing to localStorage:', error);
    }
  }, [columnSizing]);

  const getDefaultDateRange = () => {
    const endDate = new Date();
    const startDate = new Date();
    startDate.setDate(startDate.getDate() - defaultPeriodDays);
    return {
      start: format(startDate, "yyyy-MM-dd"),
      end: format(endDate, "yyyy-MM-dd"),
    };
  };

  const defaultDates = getDefaultDateRange();
  const [filters, setFilters] = useState<FilterState>({
    patientName: "",
    patientId: "",
    bodyPart: "",
    hospital: "",
    startDate: defaultDates.start,
    endDate: defaultDates.end,
    status: "all",
    gender: { M: false, F: false },
    centers: [],
    studyStatus: { reported: false, drafted: false, unreported: false, reviewed: false },
    reportStatus: { reported: false, drafted: false, unreported: false },
    modalities: {
      ALL: true,
      CT: true,
      MRI: true,
      CR: true,
      USG: true,
      DX: true,
      NM: true,
      ECHO: true,
    } as any,
  });

  // Save column visibility to localStorage whenever it changes
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(columnVisibility));
    } catch (error) {
      console.error('Failed to save column visibility to localStorage:', error);
    }
  }, [columnVisibility]);

  // Sync from external date range (dashboard header)
  useEffect(() => {
    if (externalDateRange && (externalDateRange.from !== filters.startDate || externalDateRange.to !== filters.endDate)) {
      setFilters(prev => ({
        ...prev,
        startDate: externalDateRange.from,
        endDate: externalDateRange.to,
      }));
    }
  }, [externalDateRange]);

  // Notify parent component about date range changes
  useEffect(() => {
    if (onDateRangeChange && filters.startDate && filters.endDate) {
      onDateRangeChange({
        from: filters.startDate,
        to: filters.endDate
      });
    }
  }, [filters.startDate, filters.endDate, onDateRangeChange]);

  useEffect(() => {
    fetchPatients();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters, selectedHospitals]);

  const fetchPatients = async () => {
    try {
      setLoading(true);
      setError(null);

      // Build filters object for API
      const apiFilters: any = {
        start_date: filters.startDate,
        end_date: filters.endDate,
      };

      // Add optional filters if they have values
      if (filters.patientName) apiFilters.patient_name = filters.patientName;
      if (filters.patientId) apiFilters.patient_id = filters.patientId;
      // Note: bodyPart filter is applied client-side to search both description and report content
      if (filters.hospital) apiFilters.hospital = filters.hospital;
      if (filters.status && filters.status !== "all") apiFilters.status = filters.status;

      // Handle report status filter
      const reportStatusFilters = [];
      if (filters.reportStatus?.reported) reportStatusFilters.push('reported');
      if (filters.reportStatus?.drafted) reportStatusFilters.push('drafted');
      if (filters.reportStatus?.unreported) reportStatusFilters.push('unreported');
      if (reportStatusFilters.length > 0) {
        apiFilters.report_status = reportStatusFilters.join(',');
      }

      // Handle gender filter
      if (filters.gender.M && !filters.gender.F) {
        apiFilters.gender = "M";
      } else if (filters.gender.F && !filters.gender.M) {
        apiFilters.gender = "F";
      }

      // Handle modality filter - only send if specific modalities are selected (not all)
      const selectedModalities = Object.entries(filters.modalities)
        .filter(([key, isSelected]) => isSelected && key !== "ALL")
        .map(([key]) => key);
      const allModalityKeys = Object.keys(filters.modalities).filter(k => k !== "ALL");
      const allModalitiesSelected = allModalityKeys.every(
        key => filters.modalities[key as keyof typeof filters.modalities]
      );
      if (selectedModalities.length > 0 && !allModalitiesSelected) {
        apiFilters.modality = selectedModalities[0];
      }

      const response = await apiService.getAllCasesWithFilters(1, 10, apiFilters, selectedHospitals) as ApiResponse;

      if (response.success && response.data?.cases) {
        let casesData = response.data.cases;
        
        // Apply client-side filtering for study description search in report content
        if (filters.bodyPart && filters.bodyPart.trim() !== '') {
          const searchTerm = filters.bodyPart.toLowerCase().trim();
          casesData = casesData.filter((caseItem: any) => {
            // Search in study description
            const descriptionMatch = (caseItem.description || '').toLowerCase().includes(searchTerm);
            
            // Search in report content if report exists
            const reportContentMatch = caseItem.attached_report?.content_plain_text
              ? caseItem.attached_report.content_plain_text.toLowerCase().includes(searchTerm)
              : false;
            
            // Return true if match found in either description or report content
            return descriptionMatch || reportContentMatch;
          });
        }
        
        // Map cases to Patient format
        const mappedPatients: Patient[] = casesData.map((caseItem) => {
          const calculateAge = (dob: string): string => {
            if (!dob || dob.length !== 8) return '';
            const year = parseInt(dob.substring(0, 4));
            const month = parseInt(dob.substring(4, 6)) - 1;
            const day = parseInt(dob.substring(6, 8));
            const birthDate = new Date(year, month, day);
            const today = new Date();
            let age = today.getFullYear() - birthDate.getFullYear();
            const monthDiff = today.getMonth() - birthDate.getMonth();
            if (monthDiff < 0 || (monthDiff === 0 && today.getDate() < birthDate.getDate())) {
              age--;
            }
            return age.toString();
          };

          // Format case date from YYYYMMDD to readable format
          const formatCaseDate = (caseDate: string): string => {
            if (!caseDate || caseDate.length !== 8) return caseDate || '';
            const year = caseDate.substring(0, 4);
            const month = caseDate.substring(4, 6);
            const day = caseDate.substring(6, 8);
            return `${year}-${month}-${day}`;
          };

          return {
            _id: caseItem._id,
            patient_doc_id: caseItem.patient?._id || '',
            name: caseItem.patient?.name || 'N/A',
            pac_patinet_id: caseItem.patient?.patient_id || '',
            dob: caseItem.patient?.dob || '',
            hospital_id: caseItem.hospital_id,
            hospital_name: caseItem.hospital_name || (caseItem as any).center_name || '',
            case_type: caseItem.case_type || 'Routine',
            sex: caseItem.patient?.sex || '',
            age: calculateAge(caseItem.patient?.dob || ''),
            case_description: caseItem.description || '',
            description: caseItem.description || '',
            case: {
              case_uid: caseItem.case_uid,
              body_part: caseItem.body_part || '',
            },
            body_part: caseItem.body_part || '',
            modality: (caseItem as any).modality || '',
            case_uid: caseItem.case_uid,
            case_date: caseItem.case_date,
            case_time: caseItem.case_time,
            treatment_type: caseItem.case_type || '',
            date_of_capture: formatCaseDate(caseItem.case_date),
            referring_doctor: caseItem.referring_physician || '',
            referring_physician: caseItem.referring_physician || '',
            accession_number: caseItem.accession_number || '',
            instance_count: (caseItem as any).uploaded_images_count ?? (caseItem as any).instance_count ?? 0,
            status: caseItem.status || 'Unassigned',
            reporting_status: (caseItem as any).reporting_status || '',
            updatedAt: (caseItem as any).updatedAt || (caseItem as any).history_date_time || '',
            assigned_to: caseItem.assigned_to,
            attached_report: caseItem.attached_report,
            patient_history: (caseItem as any).patient_history || [],
            docs: (caseItem as any).docs || [],
          };
        });
        setPatients(mappedPatients);
      } else {
        setError(response.message || "Failed to fetch patients");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "An error occurred while fetching patients");
    } finally {
      setLoading(false);
    }
  };

  const getStatusVariant = (status: string) => {
    if (!status || typeof status !== 'string') return "secondary";
    switch (status.toLowerCase()) {
      case "reported":
        return "success";
      case "unreported":
        return "destructive";
      case "in_progress":
        return "info";
      default:
        return "secondary";
    }
  };

  const getAssignedToName = (assignedTo: string | AssignedDoctor | null): string => {
    if (!assignedTo) return "Unassigned";
    if (typeof assignedTo === 'string') return assignedTo;
    return assignedTo.full_name || "Unassigned";
  };

  const formatDicomDate = (dateStr?: string): string => {
    if (!dateStr || dateStr.length !== 8) return '-';
    return `${dateStr.substring(6, 8)}-${dateStr.substring(4, 6)}-${dateStr.substring(0, 4)}`;
  };

  const formatDicomTime = (timeStr?: string): string => {
    if (!timeStr) return '';
    const t = timeStr.split('.')[0];
    if (t.length >= 4) return `${t.substring(0, 2)}:${t.substring(2, 4)}`;
    return '';
  };

  const formatIsoDate = (dateString?: string): string => {
    if (!dateString) return '-';
    try {
      return new Date(dateString).toLocaleString('en-GB', {
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      });
    } catch {
      return dateString;
    }
  };

  // Handle filter changes from FilterPanel
  const handleFilterChange = (newFilters: FilterState) => {
    setFilters(newFilters);
  };

  // Handle filter reset
  const handleFilterReset = () => {
    const defaultFilters: FilterState = {
      patientName: "",
      patientId: "",
      bodyPart: "",
      hospital: "",
      startDate: defaultDates.start,
      endDate: defaultDates.end,
      status: "all",
      gender: { M: false, F: false },
      centers: [],
      studyStatus: { reported: false, drafted: false, unreported: false, reviewed: false },
      reportStatus: { reported: false, drafted: false, unreported: false },
      modalities: {
        ALL: true,
        CT: true,
        MRI: true,
        CR: true,
        USG: true,
        DX: true,
        NM: true,
        ECHO: true,
      } as any,
    };
    setFilters(defaultFilters);
  };


  const handleCaseTypeChange = async (caseId: string, newCaseType: string) => {
    try {
      await apiService.updateCase(caseId, { case_type: newCaseType });
      setPatients(prev => prev.map(p => p._id === caseId ? { ...p, case_type: newCaseType } : p));
      toast.success(`Case type set to ${newCaseType}`);
    } catch (err) {
      toast.error('Failed to update case type');
    }
  };

  const columns = useMemo<ColumnDef<Patient>[]>(() => [
    {
      id: "select",
      header: ({ table }) => (
        <Checkbox
          checked={table.getIsAllPageRowsSelected()}
          onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
          aria-label="Select all"
        />
      ),
      cell: ({ row }) => (
        <Checkbox
          checked={row.getIsSelected()}
          onCheckedChange={(value) => row.toggleSelected(!!value)}
          aria-label="Select row"
          onClick={(e) => e.stopPropagation()}
        />
      ),
      enableSorting: false,
      enableHiding: false,
      enableResizing: false,
      size: 36,
      minSize: 36,
      maxSize: 36,
    },
    {
      id: "actions",
      header: () => (
        <div className="flex items-center gap-1">
          <span>Action</span>
          <button
            onClick={(e) => {
              e.stopPropagation();
              setIsColumnModalOpen(true);
            }}
            className="p-0.5 hover:bg-gray-200 rounded"
            title="Column Settings"
          >
            <Settings className="w-3 h-3 text-gray-600" />
          </button>
        </div>
      ),
      enableSorting: false,
      enableHiding: false,
      size: 110,
      minSize: 100,
      cell: ({ row }: any) => {
        const patient = row.original as Patient;
        const isCritical = patient.case_type?.toLowerCase() === 'critical';
        return (
          <TooltipProvider delayDuration={200}>
            <div className="flex items-center gap-0" onClick={(e) => e.stopPropagation()}>
              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    className="p-0.5 hover:bg-blue-50 rounded cursor-pointer"
                    onClick={() => { setSelectedPatientForHistory(patient); setHistoryModalOpen(true); }}
                  >
                    <ClipboardCheck className="w-3.5 h-3.5 text-blue-500" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="text-[10px]">Patient History</TooltipContent>
              </Tooltip>

              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    className="p-0.5 hover:bg-yellow-50 rounded cursor-pointer"
                    onClick={() => { setSelectedPatientForDocs(patient); setDocumentDialogOpen(true); }}
                  >
                    <FolderOpen className="w-3.5 h-3.5 text-yellow-500" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="text-[10px]">Patient Docs</TooltipContent>
              </Tooltip>

              <DropdownMenu>
                <Tooltip>
                  <TooltipTrigger asChild>
                    <DropdownMenuTrigger asChild>
                      <button
                        className={`p-0.5 rounded cursor-pointer ${
                          isCritical
                            ? 'text-red-500 hover:bg-red-50'
                            : 'text-slate-400 hover:bg-slate-100'
                        }`}
                      >
                        {isCritical ? <AlertTriangle className="w-3.5 h-3.5" /> : <ShieldCheck className="w-3.5 h-3.5" />}
                      </button>
                    </DropdownMenuTrigger>
                  </TooltipTrigger>
                  <TooltipContent side="bottom" className="text-[10px]">
                    {isCritical ? 'Critical' : 'Routine'} — click to change
                  </TooltipContent>
                </Tooltip>
                <DropdownMenuContent align="start" className="min-w-[120px]">
                  <DropdownMenuItem
                    className={`text-xs gap-2 ${!isCritical ? 'bg-slate-50 font-medium' : ''}`}
                    onClick={() => handleCaseTypeChange(patient._id, 'Routine')}
                  >
                    <ShieldCheck className="h-3.5 w-3.5 text-slate-500" />
                    Routine
                  </DropdownMenuItem>
                  <DropdownMenuItem
                    className={`text-xs gap-2 ${isCritical ? 'bg-red-50 font-medium text-red-600' : ''}`}
                    onClick={() => handleCaseTypeChange(patient._id, 'Critical')}
                  >
                    <AlertTriangle className="h-3.5 w-3.5 text-red-500" />
                    Critical
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>

              <Tooltip>
                <TooltipTrigger asChild>
                  <button
                    className="p-0.5 hover:bg-slate-100 rounded cursor-pointer text-slate-400 hover:text-slate-700 disabled:opacity-50"
                    onClick={() => handleCreateShareLink(patient)}
                    disabled={shareLoadingCaseId === patient._id}
                  >
                    <Link2 className="w-3.5 h-3.5" />
                  </button>
                </TooltipTrigger>
                <TooltipContent side="bottom" className="text-[10px]">Share Link</TooltipContent>
              </Tooltip>
            </div>
          </TooltipProvider>
        );
      },
    },
    {
      accessorKey: "name",
      header: "Patient Name",
      enableSorting: true,
      size: 130,
      minSize: 30,
      cell: ({ row }) => {
        const name = row.original.name;
        const caseId = row.original._id;
        return (
          <button
            onClick={() => {
              window.open(`${window.location.origin}/case/${caseId}/viewer`, `viewer_${caseId}`, 'width=1200,height=800,resizable=yes,scrollbars=yes');
            }}
            className="text-blue-600 hover:text-blue-800 hover:underline cursor-pointer font-medium text-left text-xs"
          >
            {name || '-'}
          </button>
        );
      },
    },
    {
      id: "case_id",
      header: "Case ID",
      enableSorting: false,
      size: 70,
      minSize: 30,
      cell: (props: any) => {
        const patientId = props.row.original.pac_patinet_id || '-';
        return <CellWithCopy content={patientId} cellId={`${props.row.id}-case-id`} />;
      },
    },
    {
      id: "age",
      header: "Age",
      enableSorting: false,
      size: 35,
      minSize: 20,
      cell: (props: any) => {
        const age = props.row.original.age || '-';
        return <CellWithCopy content={String(age)} cellId={`${props.row.id}-age`} />;
      },
    },
    {
      id: "sex",
      header: "Sex",
      enableSorting: false,
      size: 35,
      minSize: 20,
      cell: (props: any) => {
        const sex = props.row.original.sex || '-';
        return <CellWithCopy content={sex} cellId={`${props.row.id}-sex`} />;
      },
    },
    {
      accessorFn: (row: Patient) => {
        const dateStr = row.case_date || '';
        const timeStr = row.case_time || '';
        return dateStr + (timeStr.split('.')[0] || '000000').padEnd(6, '0');
      },
      id: "study_date_time",
      header: "Study Date & Time",
      enableSorting: true,
      size: 110,
      minSize: 30,
      cell: (props: any) => {
        const formattedDate = formatDicomDate(props.row.original.case_date || '');
        const formattedTime = formatDicomTime(props.row.original.case_time || '');
        return <CellWithCopy content={`${formattedDate} ${formattedTime}`.trim()} cellId={`${props.row.id}-study-dt`} />;
      },
    },
    {
      accessorFn: (row: Patient) => row.updatedAt ? new Date(row.updatedAt).getTime() : Number.MAX_SAFE_INTEGER,
      id: "history_date_time",
      header: "History Date & Time",
      enableSorting: true,
      size: 110,
      minSize: 30,
      cell: (props: any) => {
        const formatted = formatIsoDate(props.row.original.updatedAt);
        if (formatted === '-') return <span className="text-gray-400">-</span>;
        return <CellWithCopy content={formatted} cellId={`${props.row.id}-history-dt`} />;
      },
    },
    {
      accessorKey: "accession_number",
      header: "Accession Number",
      enableSorting: false,
      size: 90,
      minSize: 30,
      cell: (info: any) => <CellWithCopy content={info.getValue() || '-'} cellId={`${info.row.id}-accession`} />,
    },
    {
      id: "center",
      header: "Center",
      enableSorting: false,
      size: 100,
      minSize: 30,
      cell: (props: any) => {
        const centerName = props.row.original.hospital_name;
        if (!centerName) return <span className="text-gray-400">-</span>;
        return (
          <Badge variant="default" className="font-normal text-[10px] px-1.5 py-0.5 truncate max-w-full" title={centerName}>
            {centerName}
          </Badge>
        );
      },
    },
    {
      id: "referring_doctor",
      header: "Referring Doctor",
      enableSorting: false,
      size: 100,
      minSize: 30,
      cell: (props: any) => {
        const ref = props.row.original.referring_physician || props.row.original.referring_doctor || '-';
        return <CellWithCopy content={ref} cellId={`${props.row.id}-ref-doc`} />;
      },
    },
    {
      id: "image_count",
      header: "Image Count",
      enableSorting: false,
      size: 65,
      minSize: 30,
      cell: (props: any) => {
        const totalCount = props.row.original.instance_count || 0;
        return <CellWithCopy content={String(totalCount)} cellId={`${props.row.id}-img-count`} />;
      },
    },
    {
      accessorKey: "description",
      header: "Description",
      enableSorting: false,
      size: 110,
      minSize: 30,
      cell: (info: any) => <CellWithCopy content={info.getValue() || '-'} cellId={`${info.row.id}-desc`} />,
    },
    {
      accessorKey: "modality",
      header: "Modality",
      enableSorting: false,
      size: 50,
      minSize: 20,
      cell: (info: any) => <CellWithCopy content={info.getValue() || '-'} cellId={`${info.row.id}-modality`} />,
    },
    {
      accessorKey: "case_type",
      header: "Case Type",
      enableSorting: false,
      size: 70,
      minSize: 20,
      cell: (info: any) => <CellWithCopy content={info.getValue() || '-'} cellId={`${info.row.id}-case-type`} />,
    },
    {
      accessorKey: "status",
      header: "Status",
      enableSorting: false,
      size: 80,
      minSize: 30,
      cell: ({ row }) => (
        <Badge variant={getStatusVariant(row.original.status)} className="text-xs px-2 py-0">
          {row.original.status}
        </Badge>
      ),
    },
    {
      id: "assigned_to",
      header: "Assigned To",
      enableSorting: false,
      size: 100,
      minSize: 30,
      cell: ({ row }) => (
        <span className="text-xs text-muted-foreground">
          {getAssignedToName(row.original.assigned_to)}
        </span>
      ),
    },
    {
      accessorFn: (row: Patient) => row.attached_report?.created_at ? new Date(row.attached_report.created_at).getTime() : Number.MAX_SAFE_INTEGER,
      id: "reporting_date_time",
      header: "Reporting Date & Time",
      enableSorting: true,
      size: 110,
      minSize: 30,
      cell: (props: any) => {
        const attachedReport = props.row.original.attached_report;
        if (!attachedReport?.created_at) return <span className="text-gray-400">-</span>;
        return <CellWithCopy content={formatIsoDate(attachedReport.created_at)} cellId={`${props.row.id}-report-dt`} />;
      },
    },
    {
      id: "reported",
      header: "Reported",
      enableSorting: false,
      size: 85,
      minSize: 30,
      cell: ({ row }) => {
        const report = row.original.attached_report;
        const reportingStatus = row.original.reporting_status;

        const handleReportClick = async (e: React.MouseEvent) => {
          e.stopPropagation();
          if (report && !report.is_draft) {
            try {
              const response = await apiService.downloadReport(report._id) as any;
              if (!response?.success || !response?.data?.report) {
                throw new Error('Failed to prepare PDF');
              }
              downloadReportPdf(response.data);
            } catch (error) {
              toast.error(error instanceof Error ? error.message : 'Failed to download PDF');
            }
            return;
          }
          openReportInSingleWindow(row.original._id);
        };

        if (reportingStatus === 'drafted' || (report && report.is_draft && !report.is_reviewed && !report.is_signed_off)) {
          return (
            <button
              type="button"
              onClick={handleReportClick}
              className="inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full bg-yellow-100 border-2 border-yellow-500 text-yellow-800 hover:bg-yellow-200"
            >
              Drafted
            </button>
          );
        }

        if (reportingStatus === 'signed_off' || (report && report.is_signed_off)) {
          return (
            <button
              type="button"
              onClick={handleReportClick}
              className="inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full bg-green-100 border-2 border-green-500 text-green-800 hover:bg-green-200"
            >
              Signed Off
            </button>
          );
        }

        return (
          <button
            type="button"
            onClick={handleReportClick}
            className="inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full bg-gray-100 text-gray-600 hover:bg-gray-200"
          >
            Unreported
          </button>
        );
      },
    },
  ], [shareLoadingCaseId]);
  
  return (
    <Card className="overflow-hidden">
      <div className="flex justify-between items-center p-4">
        <CardHeader className="p-0 flex flex-col gap-1">
          <CardTitle className="">
            <p className="text-xl font-bold">{title}</p>
            <p className="text-sm text-muted-foreground">{description}</p>
          </CardTitle>
        </CardHeader>

        <div className="flex items-center gap-2">
          <button
            onClick={() => setIsFilterCollapsed(!isFilterCollapsed)}
            className={`
              flex items-center gap-1.5 px-2.5 py-1.5 rounded-md text-xs font-medium transition-all duration-200
              ${!isFilterCollapsed
                ? 'bg-slate-700 text-white shadow-sm'
                : 'bg-white text-slate-600 hover:bg-slate-100 border border-slate-200'
              }
            `}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            <span>Filters</span>
            {isFilterCollapsed ? <ChevronDown className="w-3.5 h-3.5" /> : <ChevronUp className="w-3.5 h-3.5" />}
          </button>
          {showViewAllLink && (
            <Link to="/manage-cases" className="flex items-center gap-2 text-sm text-muted-foreground">
              <p className="text-sm text-muted-foreground">View All Cases</p>
              <ArrowRight className="h-4 w-4" />
            </Link>
          )}
        </div>
      </div>

      {/* Filter Panel */}
      {!isFilterCollapsed && (
        <FilterPanel
          onFilterChange={handleFilterChange}
          onFilterReset={handleFilterReset}
          initialFilters={filters}
          availableCenters={availableCenters}
          showCenters={true}
          showStudyStatus={true}
        />
      )}

      <CardContent className="px-3">
        <DataTable
          data={patients}
          columns={columns}
          isLoading={loading}
          error={error}
          rowSelection={rowSelection}
          onRowSelectionChange={setRowSelection}
          enableRowSelection={true}
          emptyMessage="No Cases found"
          loadingMessage="Loading Cases..."
          showBorder={true}
          containerClassName=""
          showColumnToggle={true}
          columnVisibility={columnVisibility}
          onColumnVisibilityChange={setColumnVisibility}
          isColumnModalOpen={isColumnModalOpen}
          onColumnModalOpenChange={setIsColumnModalOpen}
          enableColumnResizing={true}
          columnSizing={columnSizing}
          onColumnSizingChange={setColumnSizing}
          tableLayout="auto"
          showDoctorsOnSelect={true}
          onAssignComplete={fetchPatients}
          defaultPageSize={10}
          rowClassName={(row: Patient) =>
            row.case_type?.toLowerCase() === 'critical' ? 'bg-red-200! hover:bg-red-200!' : ''
          }
        />
      </CardContent>

      {/* Patient History Modal */}
      <PatientHistoryModal
        open={historyModalOpen}
        onOpenChange={setHistoryModalOpen}
        images={selectedPatientForHistory?.patient_history || []}
        patientName={selectedPatientForHistory?.name}
        patientDocId={selectedPatientForHistory?.patient_doc_id}
        hospitalId={selectedPatientForHistory?.hospital_id}
      />

      {/* Document Dialog */}
      <DocumentDialog
        open={documentDialogOpen}
        onOpenChange={setDocumentDialogOpen}
        patient={selectedPatientForDocs as any}
      />

      {/* Share Link Dialog — unauthenticated public viewer link */}
      <Dialog open={shareDialogOpen} onOpenChange={setShareDialogOpen}>
        <DialogContent className="sm:max-w-lg bg-white">
          <DialogHeader>
            <DialogTitle className="text-lg font-semibold">Shareable Viewer Link</DialogTitle>
            <DialogDescription className="text-xs">
              Anyone with this link can view {sharePatientName ? `${sharePatientName}'s study` : "this study"} without signing in.
              Downloads, report editing, and favourites are disabled on the shared view.
            </DialogDescription>
          </DialogHeader>
          <div className="flex items-center gap-2 mt-2">
            <Input
              readOnly
              value={shareUrl}
              onFocus={(e) => e.currentTarget.select()}
              className="text-xs font-mono"
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={handleCopyShareUrl}
              className="gap-1 whitespace-nowrap"
            >
              {shareCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
              {shareCopied ? "Copied" : "Copy"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  );
};

export default RecentPatientTable;
