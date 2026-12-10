import React, { useState, useEffect, useMemo } from 'react';
import { FileOutput, X, Settings } from 'lucide-react';
import { Button } from "@/components/ui/button";
import { apiService } from '@/lib/api';
import { DataTable, CellWithCopy } from '@/components/common/DataTable';
import { PatientActionsCell } from '@/components/common/PatientActionsCell';
import type { VisibilityState, ColumnDef } from '@tanstack/react-table';
import type { Patient } from '@/components/patient/PacDetailsModal';
import { openReportInSingleWindow } from '@/lib/reportWindow';
import { downloadReportPdf } from '@/lib/reportPdf';
import PatientHistoryModal from '@/components/dashboard/doctorDashboard/molecules/PatientHistoryModal';
import MessageDialog from '@/components/dashboard/doctorDashboard/molecules/MessageDialog';
import DocumentDialog from '@/components/dashboard/doctorDashboard/molecules/DocumentDialog';
import DownloadModal from '@/components/common/DownloadModal';
import toast from 'react-hot-toast';

interface SearchFilters {
  minAge: string;
  maxAge: string;
  startDate: string;
  endDate: string;
  modality: string;
  sex: 'all' | 'M' | 'F';
  centerId: string;
  keyword: string;
}

interface SearchResultsProps {
  filters: SearchFilters;
  onExport: () => void;
  onClose?: () => void;
}

const STORAGE_KEY_RESEARCH = 'research_table_columns';

const DEFAULT_COLUMN_VISIBILITY: VisibilityState = {
  actions: true,
  name: true,
  case_id: true,
  age: true,
  sex: true,
  study_date_time: true,
  history_date_time: false,
  reporting_date_time: false,
  accession_number: true,
  center: true,
  referring_doctor: true,
  image_count: true,
  description: true,
  modality: true,
  case_type: true,
  reported: true,
};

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

const formatDicomDate = (dateStr: string): string => {
  if (!dateStr || dateStr.length !== 8) return '-';
  const year = dateStr.substring(0, 4);
  const month = dateStr.substring(4, 6);
  const day = dateStr.substring(6, 8);
  return `${day}-${month}-${year}`;
};

const formatDicomTime = (timeStr: string): string => {
  if (!timeStr) return '';
  const timePart = timeStr.split('.')[0];
  if (timePart.length >= 4) {
    return `${timePart.substring(0, 2)}:${timePart.substring(2, 4)}`;
  }
  return '';
};

const formatIsoDate = (dateString: string | undefined): string => {
  if (!dateString) return '-';
  try {
    const date = new Date(dateString);
    return date.toLocaleString('en-GB', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
  } catch {
    return dateString;
  }
};

export const SearchResults: React.FC<SearchResultsProps> = ({ filters, onExport, onClose }) => {
  const [patients, setPatients] = useState<Patient[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isColumnModalOpen, setIsColumnModalOpen] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [totalCases, setTotalCases] = useState(0);
  const [totalPages, setTotalPages] = useState(1);
  const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
  const [historyModalOpen, setHistoryModalOpen] = useState(false);
  const [messageDialogOpen, setMessageDialogOpen] = useState(false);
  const [documentDialogOpen, setDocumentDialogOpen] = useState(false);
  const [downloadModalOpen, setDownloadModalOpen] = useState(false);
  const [selectedCaseForDownload, setSelectedCaseForDownload] = useState<{ id: string; name: string } | null>(null);

  // Initialize column visibility from localStorage or use default
  const [columnVisibility, setColumnVisibility] = useState<VisibilityState>(() => {
    try {
      const stored = localStorage.getItem(STORAGE_KEY_RESEARCH);
      if (stored) {
        const parsed = JSON.parse(stored);
        return { ...parsed, actions: true };
      }
    } catch (error) {
      console.error('Failed to load column visibility from localStorage:', error);
    }
    return DEFAULT_COLUMN_VISIBILITY;
  });

  // Save column visibility to localStorage whenever it changes
  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_KEY_RESEARCH, JSON.stringify(columnVisibility));
    } catch (error) {
      console.error('Failed to save column visibility to localStorage:', error);
    }
  }, [columnVisibility]);

  // Fetch patients whenever filters or pagination change
  useEffect(() => {
    let cancelled = false;

    const fetchPatients = async () => {
      try {
        setLoading(true);
        setError(null);

        const apiFilters: any = {};
        if (filters.startDate) apiFilters.start_date = filters.startDate;
        if (filters.endDate) apiFilters.end_date = filters.endDate;
        if (filters.sex === 'M') apiFilters.gender = 'M';
        if (filters.sex === 'F') apiFilters.gender = 'F';
        if (filters.modality) apiFilters.modality = filters.modality.toUpperCase();

        const response = await apiService.getAllCasesWithFilters(currentPage, pageSize, apiFilters) as any;
        if (cancelled) return;

        if (response.success && response.data?.cases) {
          if (response.pagination) {
            setTotalCases(response.pagination.totalCases || 0);
            setTotalPages(response.pagination.totalPages || 1);
          }

          let filteredData = [...response.data.cases];

          // Center filter (client-side)
          if (filters.centerId && filters.centerId !== 'all') {
            filteredData = filteredData.filter((caseItem: any) => caseItem.hospital_id === filters.centerId);
          }

          // Age range filter (client-side)
          const minAge = filters.minAge ? Number(filters.minAge) : undefined;
          const maxAge = filters.maxAge ? Number(filters.maxAge) : undefined;
          if (minAge !== undefined || maxAge !== undefined) {
            filteredData = filteredData.filter((caseItem: any) => {
              const age = Number(calculateAge(caseItem.patient?.dob || ''));
              if (Number.isNaN(age)) return false;
              if (minAge !== undefined && age < minAge) return false;
              if (maxAge !== undefined && age > maxAge) return false;
              return true;
            });
          }

          // Keyword filter (client-side) with AND/OR logic
          // Comma-separated = OR, Space-separated = AND
          if (filters.keyword && filters.keyword.trim()) {
            const keywordString = filters.keyword.trim().toLowerCase();
            
            // Split by comma for OR groups, then by space for AND within each group
            const orGroups = keywordString.split(',').map(group => group.trim()).filter(Boolean);
            
            filteredData = filteredData.filter((caseItem: any) => {
              const name = (caseItem.patient?.name || '').toLowerCase();
              const accession = (caseItem.accession_number || '').toLowerCase();
              const description = (caseItem.description || '').toLowerCase();
              const caseUid = (caseItem.case_uid || '').toLowerCase();
              const patientId = (caseItem.patient?.patient_id || '').toLowerCase();
              
              // Search in report content as well
              const reportContent = (
                caseItem.attached_report?.content_plain_text || 
                caseItem.attached_report?.content_html || 
                ''
              ).toLowerCase();
              
              // Helper function to check if a single text matches all keywords in an AND group
              const matchesAndGroup = (text: string, andKeywords: string[]): boolean => {
                return andKeywords.every(kw => text.includes(kw));
              };
              
              // Helper function to check if any field matches an AND group
              const anyFieldMatchesAndGroup = (andKeywords: string[]): boolean => {
                const fields = [name, accession, description, caseUid, patientId, reportContent];
                return fields.some(field => matchesAndGroup(field, andKeywords));
              };
              
              // OR logic: at least one OR group must match
              return orGroups.some(orGroup => {
                const andKeywords = orGroup.split(/\s+/).map(kw => kw.trim()).filter(Boolean);
                if (andKeywords.length === 0) return false;
                return anyFieldMatchesAndGroup(andKeywords);
              });
            });
          }

          const mappedPatients: Patient[] = filteredData.map((caseItem: any) => ({
            _id: caseItem._id,
            name: caseItem.patient?.name || 'N/A',
            pac_patinet_id: caseItem.patient?.patient_id || '',
            dob: caseItem.patient?.dob || '',
            hospital_id: caseItem.hospital_id || '',
            age: calculateAge(caseItem.patient?.dob || ''),
            sex: caseItem.patient?.sex || '',
            case_description: caseItem.description || '',
            case: { case_uid: caseItem.case_uid || '', body_part: caseItem.body_part || '' },
            treatment_type: caseItem.case_type || '',
            case_date: caseItem.case_date || '',
            case_time: caseItem.case_time || '',
            accession_number: caseItem.accession_number || '',
            status: caseItem.status || '',
            case_type: caseItem.case_type || '',
            assigned_to: caseItem.assigned_to || null,
            hospital_name: caseItem.hospital_name || '',
            referring_doctor: caseItem.referring_physician || '',
            modality: caseItem.modality || '',
            series_count: caseItem.series_count || 0,
            instance_count: caseItem.instance_count || 0,
            pac_images_count: caseItem.instance_count || 0,
            updatedAt: caseItem.updatedAt || '',
            attached_report: caseItem.attached_report || null,
            patient: caseItem.patient,
          } as Patient));
          setPatients(mappedPatients);
        } else {
          setError(response.message || 'Failed to fetch patients');
        }
      } catch (err: any) {
        if (!cancelled) {
          console.error('Error fetching patients:', err);
          setError(err.message || 'Failed to fetch patients');
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchPatients();
    return () => { cancelled = true; };
  }, [filters, currentPage, pageSize]);

  // Reset to page 1 whenever filters change
  useEffect(() => {
    setCurrentPage(1);
  }, [filters]);

  // Column definitions
  const columns = useMemo<ColumnDef<Patient, any>[]>(() => {
    return [
      {
        id: 'actions',
        header: () => (
          <div className="flex items-center gap-1">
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
            <span>Action</span>
          </div>
        ),
        enableHiding: false,
        enableSorting: false,
        cell: (props: any) => (
          <PatientActionsCell
            patient={props.row.original}
            onHistoryClick={(patient) => {
              setSelectedPatient(patient);
              setHistoryModalOpen(true);
            }}
            onDocumentClick={(patient) => {
              setSelectedPatient(patient);
              setDocumentDialogOpen(true);
            }}
            onMessageClick={(patient) => {
              setSelectedPatient(patient);
              setMessageDialogOpen(true);
            }}
            onDownloadClick={(patient) => {
              setSelectedCaseForDownload({ id: patient._id, name: patient.name });
              setDownloadModalOpen(true);
            }}
            onBookmarkClick={(patient) => {
              setSelectedPatient(patient);
              // Handle bookmark toggle
              console.log('Bookmark clicked for', patient._id);
            }}
            isBookmarked={props.row.original.isBookmarked}
          />
        ),
      },
      {
        accessorKey: 'name',
        header: 'Patient Name',
        enableSorting: true,
        cell: (info: any) => {
          const name = info.getValue();
          const caseId = info.row.original._id;
          return (
            <button
              onClick={() => {
                window.open(`${window.location.origin}/case/${caseId}/viewer`, `viewer_${caseId}`, 'width=1200,height=800,resizable=yes,scrollbars=yes');
              }}
              className="text-blue-600 hover:text-blue-800 hover:underline cursor-pointer font-medium text-left"
            >
              {name || '-'}
            </button>
          );
        },
      },
      {
        id: 'case_id',
        header: 'Case ID',
        enableSorting: false,
        cell: (props: any) => {
          const patientId = props.row.original.pac_patinet_id || props.row.original.patient?.patient_id || '-';
          return <CellWithCopy content={patientId} cellId={`${props.row.id}-case-id`} />;
        },
      },
      {
        id: 'age',
        header: 'Age',
        enableSorting: false,
        cell: (props: any) => {
          const age = props.row.original.age || props.row.original.patient?.age || '-';
          return <CellWithCopy content={String(age)} cellId={`${props.row.id}-age`} />;
        },
      },
      {
        id: 'sex',
        header: 'Sex',
        enableSorting: false,
        cell: (props: any) => {
          const sex = props.row.original.sex || props.row.original.patient?.sex || '-';
          return <CellWithCopy content={sex} cellId={`${props.row.id}-sex`} />;
        },
      },
      {
        accessorFn: (row: any) => {
          const dateStr = row.case_date || '';
          const timeStr = row.case_time || '';
          return dateStr + (timeStr.split('.')[0] || '000000').padEnd(6, '0');
        },
        id: 'study_date_time',
        header: 'Study Date & Time',
        enableSorting: true,
        cell: (props: any) => {
          const formattedDate = formatDicomDate(props.row.original.case_date || '');
          const formattedTime = formatDicomTime(props.row.original.case_time || '');
          return <CellWithCopy content={`${formattedDate} ${formattedTime}`.trim()} cellId={`${props.row.id}-study-dt`} />;
        },
      },
      {
        accessorFn: (row: any) => row.updatedAt ? new Date(row.updatedAt).getTime() : Number.MAX_SAFE_INTEGER,
        id: 'history_date_time',
        header: 'History Date & Time',
        enableSorting: true,
        cell: (props: any) => {
          const formatted = formatIsoDate(props.row.original.updatedAt);
          if (formatted === '-') return <span className="text-gray-400">-</span>;
          return <CellWithCopy content={formatted} cellId={`${props.row.id}-history-dt`} />;
        },
      },
      {
        accessorFn: (row: any) => row.attached_report?.created_at ? new Date(row.attached_report.created_at).getTime() : Number.MAX_SAFE_INTEGER,
        id: 'reporting_date_time',
        header: 'Reporting Date & Time',
        enableSorting: true,
        cell: (props: any) => {
          const attachedReport = props.row.original.attached_report;
          if (!attachedReport?.created_at) return <span className="text-gray-400">-</span>;
          return <CellWithCopy content={formatIsoDate(attachedReport.created_at)} cellId={`${props.row.id}-report-dt`} />;
        },
      },
      {
        accessorKey: 'accession_number',
        header: 'Accession Number',
        enableSorting: false,
        cell: (info: any) => <CellWithCopy content={info.getValue() || '-'} cellId={`${info.row.id}-accession`} />,
      },
      {
        id: 'center',
        header: 'Center',
        enableSorting: false,
        cell: (props: any) => {
          const centerName = props.row.original.hospital_name || '-';
          return <CellWithCopy content={centerName} cellId={`${props.row.id}-center`} />;
        },
      },
      {
        id: 'referring_doctor',
        header: 'Referring Doctor',
        enableSorting: false,
        cell: (props: any) => {
          const referringDoctor = props.row.original.referring_doctor || '-';
          return <CellWithCopy content={referringDoctor} cellId={`${props.row.id}-ref-doc`} />;
        },
      },
      {
        id: 'image_count',
        header: 'Image Count',
        enableSorting: false,
        size: 80,
        minSize: 30,
        cell: (props: any) => {
          const uploadedCount = props.row.original.pac_images_count || 0;
          const totalCount = props.row.original.instance_count || 0;
          return <CellWithCopy content={`${uploadedCount}/${totalCount}`} cellId={`${props.row.id}-img-count`} />;
        },
      },
      {
        accessorKey: 'case_description',
        header: 'Study Description',
        enableSorting: false,
        cell: (info: any) => <CellWithCopy content={info.getValue() || '-'} cellId={`${info.row.id}-desc`} />,
      },
      {
        accessorKey: 'modality',
        header: 'Modality',
        enableSorting: false,
        cell: (info: any) => <CellWithCopy content={info.getValue() || '-'} cellId={`${info.row.id}-modality`} />,
      },
      {
        id: 'case_type',
        header: 'Case Type',
        enableSorting: false,
        cell: (props: any) => {
          const caseType = props.row.original.treatment_type || '-';
          return <CellWithCopy content={caseType} cellId={`${props.row.id}-case-type`} />;
        },
      },
      {
        id: 'reported',
        header: 'Reported',
        enableSorting: false,
        cell: (props: any) => {
          const attachedReport = props.row.original.attached_report;
          if (attachedReport) {
            const handleReportClick = async (e: React.MouseEvent) => {
              e.stopPropagation();

              // For signed_off reports, open PDF directly
              if (!attachedReport.is_draft) {
                try {
                  const response = await apiService.downloadReport(attachedReport._id) as any;
                  if (!response?.success || !response?.data?.report) {
                    throw new Error('Failed to prepare PDF');
                  }
                  downloadReportPdf(response.data);
                } catch (error) {
                  const message = error instanceof Error ? error.message : 'Failed to download PDF';
                  toast.error(message);
                }
                return;
              }

              // For draft reports, open the editor
              openReportInSingleWindow(props.row.original._id);
            };

            return (
              <button
                type="button"
                onClick={handleReportClick}
                className="inline-flex items-center px-2 py-1 text-xs font-medium rounded-full bg-green-100 text-green-800 hover:bg-green-200 transition-colors"
              >
                {attachedReport.is_draft ? 'Draft' : 'Available'}
              </button>
            );
          }
          return <span className="text-gray-400">-</span>;
        },
      },
    ];
  }, []);

  return (
    <div className="flex flex-col gap-2 px-4 py-2 rounded-2xl bg-white">
      <div className="flex items-center justify-between px-4 py-2 border-b border-slate-100">
        <div className="flex items-center gap-3">
          <span className="text-sm font-semibold text-slate-700">Patient Results</span>
          <span className="text-xs text-slate-500">{patients.length} results</span>
        </div>
        <div className="flex items-center gap-2">
          {onClose && (
            <Button variant="outline" size="sm" onClick={onClose} className="h-7 text-xs gap-1.5">
              <X className="w-3.5 h-3.5" />
              Close
            </Button>
          )}
          <Button onClick={onExport} size="sm" className="h-7 text-xs gap-1.5">
            <FileOutput className="w-3.5 h-3.5" />
            Export
          </Button>
        </div>
      </div>

      <DataTable
        data={patients}
        columns={columns}
        isLoading={loading}
        error={error}
        emptyMessage="No cases found"
        loadingMessage="Loading cases..."
        columnVisibility={columnVisibility}
        onColumnVisibilityChange={setColumnVisibility}
        showColumnToggle={true}
        showBorder={true}
        isColumnModalOpen={isColumnModalOpen}
        onColumnModalOpenChange={setIsColumnModalOpen}
        manualPagination={true}
        manualPageIndex={Math.max(currentPage - 1, 0)}
        manualPageSize={pageSize}
        manualTotalRows={totalCases || patients.length}
        manualTotalPages={Math.max(totalPages, 1)}
        manualHasPreviousPage={currentPage > 1}
        manualHasNextPage={currentPage < Math.max(totalPages, 1)}
        onManualPageChange={(nextPageIndex) => {
          setCurrentPage(nextPageIndex + 1);
        }}
        onManualPageSizeChange={(nextPageSize) => {
          setPageSize(nextPageSize);
          setCurrentPage(1);
        }}
      />

      {/* Dialogs */}
      <PatientHistoryModal
        open={historyModalOpen}
        onOpenChange={setHistoryModalOpen}
        images={selectedPatient?.patient_history || []}
        patientName={selectedPatient?.name}
      />

      <MessageDialog
        open={messageDialogOpen}
        onOpenChange={setMessageDialogOpen}
        patient={selectedPatient}
        onSuccess={() => {
          toast.success('Note added successfully');
        }}
      />

      <DocumentDialog
        open={documentDialogOpen}
        onOpenChange={setDocumentDialogOpen}
        patient={selectedPatient}
      />

      <DownloadModal
        open={downloadModalOpen}
        onClose={() => {
          setDownloadModalOpen(false);
          setSelectedCaseForDownload(null);
        }}
        caseId={selectedCaseForDownload?.id || ''}
        caseName={selectedCaseForDownload?.name}
      />
    </div>
  );
};

export default SearchResults;
