import { ChevronDown, ChevronUp, SlidersHorizontal, Settings } from "lucide-react";
import { useState, useMemo, useEffect, useCallback } from "react";
import type { VisibilityState, ColumnSizingState, ColumnDef } from '@tanstack/react-table';
import type { Patient } from "@/components/patient/PacDetailsModal";
import { apiService } from "@/lib/api";
import { DataTable, CellWithCopy } from "@/components/common/DataTable";
import { PatientActionsCell } from "@/components/common/PatientActionsCell";
import FilterPanel, { type FilterState } from "@/components/common/FilterPanel";
import MessageDialog from "@/components/dashboard/doctorDashboard/molecules/MessageDialog";
import DocumentDialog from "@/components/dashboard/doctorDashboard/molecules/DocumentDialog";
import BookmarkDialog from "@/components/dashboard/doctorDashboard/molecules/BookmarkDialog";
import DownloadModal from "@/components/common/DownloadModal";
import PatientHistoryModal from "@/components/dashboard/doctorDashboard/molecules/PatientHistoryModal";
import toast from "react-hot-toast";
import { openReportInSingleWindow } from "@/lib/reportWindow";
import { downloadReportPdf } from "@/lib/reportPdf";

// Default column visibility configuration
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

const STORAGE_KEY_PACS_LIST = 'pacs_list_table_columns';
const STORAGE_KEY_PACS_LIST_SIZING = 'pacs_list_table_column_sizing';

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

const PacsList = () => {
    const [patients, setPatients] = useState<Patient[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [isFilterCollapsed, setIsFilterCollapsed] = useState(true);
    const [currentPage, setCurrentPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);
    const [totalCases, setTotalCases] = useState(0);
    const [pageSize, setPageSize] = useState(20);
    const [isColumnModalOpen, setIsColumnModalOpen] = useState(false);
    const [activePeriod, setActivePeriod] = useState('1M');
    const [availableCenters, setAvailableCenters] = useState<{ id: string; name: string }[]>([]);

    // Dialog states
    const [messageDialogOpen, setMessageDialogOpen] = useState(false);
    const [documentDialogOpen, setDocumentDialogOpen] = useState(false);
    const [bookmarkDialogOpen, setBookmarkDialogOpen] = useState(false);
    const [downloadModalOpen, setDownloadModalOpen] = useState(false);
    const [historyModalOpen, setHistoryModalOpen] = useState(false);
    const [selectedPatient, setSelectedPatient] = useState<Patient | null>(null);
    const [selectedCaseForDownload, setSelectedCaseForDownload] = useState<{ id: string; name: string } | null>(null);

    // Initialize filters with default values
    const [filters, setFilters] = useState<FilterState>({
        patientName: '',
        patientId: '',
        bodyPart: '',
        startDate: '',
        endDate: '',
        status: 'all',
        gender: { M: false, F: false },
        hospital: '',
        centers: [],
        studyStatus: { reported: false, drafted: false, unreported: false, reviewed: false },
        reportStatus: { reported: false, drafted: false, unreported: false },
        modalities: {
            // @ts-ignore
            ALL: true, 
            // @ts-ignore
            DT: true, 
            // @ts-ignore
            SC: true, 
            // @ts-ignore
            AN: true,
            // @ts-ignore
            US: true, 
            // @ts-ignore
            ECHO: true, 
            // @ts-ignore
            CR: true, 
            // @ts-ignore
            XA: true,
            // @ts-ignore
            MR: true, 
            // @ts-ignore
            CTMR: true, 
            // @ts-ignore
            PX: true, 
            // @ts-ignore
            DX: true,
            // @ts-ignore
            MR2: true, 
            // @ts-ignore
            NM: true, 
            // @ts-ignore
            RF: true, 
            // @ts-ignore
            CT: true,
        },
    });

    // Initialize column visibility from localStorage or use default
    const [columnVisibility, setColumnVisibility] = useState<VisibilityState>(() => {
        try {
            const stored = localStorage.getItem(STORAGE_KEY_PACS_LIST);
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
            localStorage.setItem(STORAGE_KEY_PACS_LIST, JSON.stringify(columnVisibility));
        } catch (error) {
            console.error('Failed to save column visibility to localStorage:', error);
        }
    }, [columnVisibility]);

    // Initialize column sizing from localStorage or use empty (default sizes)
    const [columnSizing, setColumnSizing] = useState<ColumnSizingState>(() => {
        try {
            const stored = localStorage.getItem(STORAGE_KEY_PACS_LIST_SIZING);
            if (stored) return JSON.parse(stored);
        } catch (error) {
            console.error('Failed to load column sizing from localStorage:', error);
        }
        return {};
    });

    // Save column sizing to localStorage whenever it changes
    useEffect(() => {
        try {
            localStorage.setItem(STORAGE_KEY_PACS_LIST_SIZING, JSON.stringify(columnSizing));
        } catch (error) {
            console.error('Failed to save column sizing to localStorage:', error);
        }
    }, [columnSizing]);

    // Fetch available centers
    useEffect(() => {
        const fetchCenters = async () => {
            try {
                const response = await apiService.getAllManagedHospitals() as any;
                if (response.success && response.data) {
                    const centers = response.data.map((hospital: any) => ({
                        id: hospital._id,
                        name: hospital.hospital_name || hospital.name
                    }));
                    setAvailableCenters(centers);
                }
            } catch (error) {
                console.error('Failed to fetch centers:', error);
            }
        };
        fetchCenters();
    }, []);

    const fetchAllCases = useCallback(async () => {
        try {
            setIsLoading(true);
            setError(null);

            // Check if user is authenticated
            const token = apiService.getToken();
            if (!token) {
                setError('Please log in to view PACS List');
                setIsLoading(false);
                return;
            }

            // Get the active hospital/center ID from localStorage
            const activeHospital = localStorage.getItem('active_hospital');
            
            if (!activeHospital) {
                setError('No active center selected');
                setIsLoading(false);
                return;
            }

            const response = await apiService.getAllCasesWithFilters(currentPage, pageSize, {}) as any;

            if (response.success && response.data?.cases) {
                // Update pagination info
                if (response.pagination) {
                    setCurrentPage(response.pagination.currentPage);
                    setTotalPages(response.pagination.totalPages);
                    setTotalCases(response.pagination.totalCases || response.data.cases.length);
                } else {
                    setCurrentPage(1);
                    setTotalPages(1);
                    setTotalCases(response.data.cases.length);
                }

                // Apply client-side filtering
                let filteredData = [...response.data.cases];

                // Filter by report status
                if (filters.reportStatus.reported || filters.reportStatus.drafted || filters.reportStatus.unreported) {
                    filteredData = filteredData.filter((caseItem: any) => {
                        const hasReport = caseItem.attached_report;
                        const isDraft = hasReport?.is_draft;
                        
                        if (filters.reportStatus.reported && hasReport && !isDraft) return true;
                        if (filters.reportStatus.drafted && hasReport && isDraft) return true;
                        if (filters.reportStatus.unreported && !hasReport) return true;
                        
                        return false;
                    });
                }

                // Filter by study description (searches in description and report content)
                if (filters.bodyPart && filters.bodyPart.trim() !== '') {
                    const searchTerm = filters.bodyPart.toLowerCase().trim();
                    filteredData = filteredData.filter((caseItem: any) => {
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

                // Filter by modality
                const selectedModalities = Object.entries(filters.modalities)
                    .filter(([_, isSelected]) => isSelected)
                    .map(([modality]) => modality);
                
                // Check if all modalities are selected (excluding ALL)
                const allModalityKeys = Object.keys(filters.modalities).filter(k => k !== "ALL");
                const allModalitiesSelected = allModalityKeys.every(key => filters.modalities[key as keyof typeof filters.modalities]);
                
                // Only filter if not all modalities are selected
                if (selectedModalities.length > 0 && !allModalitiesSelected && !selectedModalities.includes('ALL')) {
                    filteredData = filteredData.filter((caseItem: any) => 
                        selectedModalities.includes(caseItem.modality)
                    );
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
                    referring_doctor: caseItem.referring_physician || '',
                    accession_number: caseItem.accession_number || '',
                    status: caseItem.status || '',
                    case_type: caseItem.case_type || '',
                    assigned_to: caseItem.assigned_to || null,
                    hospital_name: caseItem.hospital_name || '',
                    modality: caseItem.modality || '',
                    series_count: caseItem.series_count || 0,
                    instance_count: caseItem.instance_count || 0,
                    pac_images_count: caseItem.instance_count || 0,
                    updatedAt: caseItem.updatedAt || '',
                    attached_report: caseItem.attached_report || null,
                    patient: caseItem.patient,
                    notes: caseItem.notes || [],
                    isBookmarked: caseItem.isBookmarked || false,
                    patient_history: caseItem.patient_history || [],
                } as Patient));
                setPatients(mappedPatients);
            } else {
                setError(response.message || 'Failed to fetch patients');
            }
        } catch (err) {
            console.error('Error fetching all cases:', err);
            const errorMessage = err instanceof Error ? err.message : 'Failed to fetch cases';
            
            // Check if it's an authentication error
            if (errorMessage.includes('Unauthorized') || errorMessage.includes('Authorization') || errorMessage.includes('token')) {
                setError('Your session has expired. Please log in again.');
            } else {
                setError(errorMessage);
            }
        } finally {
            setIsLoading(false);
        }
    }, [filters, currentPage, pageSize]);

    useEffect(() => {
        fetchAllCases();
    }, [fetchAllCases, currentPage]);

    const handleFilterChange = (newFilters: FilterState) => {
        setFilters(newFilters);
    };

    const handleFilterReset = () => {
        setFilters({
            patientName: '',
            patientId: '',
            bodyPart: '',
            startDate: '',
            endDate: '',
            status: 'all',
            gender: { M: false, F: false },
            hospital: '',
            centers: [],
            studyStatus: { reported: false, drafted: false, unreported: false, reviewed: false },
            reportStatus: { reported: false, drafted: false, unreported: false },
            modalities: {
                // @ts-ignore
                ALL: true, 
                // @ts-ignore
                DT: true, 
                // @ts-ignore
                SC: true, 
                // @ts-ignore
                AN: true,
                // @ts-ignore
                US: true, 
                // @ts-ignore
                ECHO: true, 
                // @ts-ignore
                CR: true, 
                // @ts-ignore
                XA: true,
                // @ts-ignore
                MR: true, 
                // @ts-ignore
                CTMR: true, 
                // @ts-ignore
                PX: true, 
                // @ts-ignore
                DX: true,
                // @ts-ignore
                MR2: true, 
                // @ts-ignore
                NM: true, 
                // @ts-ignore
                RF: true, 
                // @ts-ignore
                CT: true,
            },
        });
    };

    // Action handlers
    const handleMessageClick = (patient: Patient) => {
        setSelectedPatient(patient);
        setMessageDialogOpen(true);
    };

    const handleDocumentClick = (patient: Patient) => {
        setSelectedPatient(patient);
        setDocumentDialogOpen(true);
    };

    const handleHistoryClick = (patient: Patient) => {
        setSelectedPatient(patient);
        setHistoryModalOpen(true);
    };

    const handleZipDownload = (caseId: string, patientName?: string) => {
        setSelectedCaseForDownload({
            id: caseId,
            name: patientName || 'Study Files'
        });
        setDownloadModalOpen(true);
    };

    const handleSaveBookmark = (patient: Patient) => {
        setSelectedPatient(patient);
        setBookmarkDialogOpen(true);
    };

    const handleBookmarkSuccess = () => {
        if (selectedPatient) {
            setPatients(prevPatients =>
                prevPatients.map(p =>
                    p._id === selectedPatient._id ? { ...p, isBookmarked: true } : p
                )
            );
            toast.success('Case bookmarked successfully');
        }
    };

    const handleDeleteBookmark = async (patient: Patient) => {
        try {
            await apiService.deleteBookmark(patient._id);
            setPatients(prevPatients =>
                prevPatients.map(p =>
                    p._id === patient._id ? { ...p, isBookmarked: false } : p
                )
            );
            toast.success('Bookmark removed successfully');
        } catch (error) {
            console.error('Failed to remove bookmark:', error);
            toast.error('Failed to remove bookmark');
        }
    };

    const handleNoteSuccess = () => {
        toast.success('Note added successfully');
    };

    // Column definitions using shared components
    const columns = useMemo<ColumnDef<Patient, any>[]>(() => {
        return [
            {
                id: 'actions',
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
                enableHiding: false,
                size: 125,
                minSize: 80,
                cell: (props: any) => (
                    <PatientActionsCell
                        patient={props.row.original}
                        onHistoryClick={handleHistoryClick}
                        onDocumentClick={handleDocumentClick}
                        onMessageClick={handleMessageClick}
                        onDownloadClick={(patient) => handleZipDownload(patient._id, patient.name)}
                        onBookmarkClick={(patient) => patient.isBookmarked ? handleDeleteBookmark(patient) : handleSaveBookmark(patient)}
                        isBookmarked={props.row.original.isBookmarked}
                    />
                ),
            },
            {
                accessorKey: 'name',
                header: 'Patient Name',
                enableSorting: true,
                size: 150,
                minSize: 30,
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
                size: 85,
                minSize: 30,
                cell: (props: any) => {
                    const patientId = props.row.original.pac_patinet_id || props.row.original.patient?.patient_id || '-';
                    return <CellWithCopy content={patientId} cellId={`${props.row.id}-case-id`} />;
                },
            },
            {
                id: 'age',
                header: 'Age',
                enableSorting: false,
                size: 40,
                minSize: 20,
                cell: (props: any) => {
                    const age = props.row.original.age || calculateAge(props.row.original.dob || '') || '-';
                    return <CellWithCopy content={String(age)} cellId={`${props.row.id}-age`} />;
                },
            },
            {
                id: 'sex',
                header: 'Sex',
                enableSorting: false,
                size: 40,
                minSize: 20,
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
                size: 120,
                minSize: 30,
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
                size: 120,
                minSize: 30,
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
                size: 120,
                minSize: 30,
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
                size: 105,
                minSize: 30,
                cell: (info: any) => <CellWithCopy content={info.getValue() || '-'} cellId={`${info.row.id}-accession`} />,
            },
            {
                id: 'center',
                header: 'Center',
                enableSorting: false,
                size: 90,
                minSize: 30,
                cell: (props: any) => {
                    const centerName = props.row.original.hospital_name || '-';
                    return <CellWithCopy content={centerName} cellId={`${props.row.id}-center`} />;
                },
            },
            {
                id: 'referring_doctor',
                header: 'Referring Doctor',
                enableSorting: false,
                size: 105,
                minSize: 30,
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
                    const totalCount = props.row.original.instance_count || 0;
                    return <CellWithCopy content={String(totalCount)} cellId={`${props.row.id}-img-count`} />;
                },
            },
            {
                accessorKey: 'case_description',
                header: 'Study Description',
                enableSorting: false,
                size: 130,
                minSize: 30,
                cell: (info: any) => <CellWithCopy content={info.getValue() || '-'} cellId={`${info.row.id}-desc`} />,
            },
            {
                accessorKey: 'modality',
                header: 'Modality',
                enableSorting: false,
                size: 55,
                minSize: 20,
                cell: (info: any) => <CellWithCopy content={info.getValue() || '-'} cellId={`${info.row.id}-modality`} />,
            },
            {
                id: 'case_type',
                header: 'Case Type',
                enableSorting: false,
                size: 70,
                minSize: 20,
                cell: (props: any) => {
                    const caseType = props.row.original.treatment_type || '-';
                    return <CellWithCopy content={caseType} cellId={`${props.row.id}-case-type`} />;
                },
            },
            {
                id: 'reported',
                header: 'Reported',
                enableSorting: false,
                size: 75,
                minSize: 30,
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
        <div className="min-h-screen flex flex-col gap-2">
            {/* Filter Toggle */}
            <div className="mx-4 mt-2 flex justify-end">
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
            </div>

            {/* Filter Panel */}
            {!isFilterCollapsed && (
                <div className="border border-slate-200 bg-white rounded-xl shadow-sm overflow-hidden mx-4">
                    <FilterPanel
                        onFilterChange={handleFilterChange}
                        onFilterReset={handleFilterReset}
                        initialFilters={filters}
                        activePeriod={activePeriod}
                        setActivePeriod={setActivePeriod}
                        availableCenters={availableCenters}
                        showCenters={true}
                        showStudyStatus={true}
                    />
                </div>
            )}

            {/* Data Table */}
            <div className="flex flex-col gap-2 px-4 py-2 rounded-2xl bg-white">
                <DataTable
                data={patients}
                columns={columns}
                isLoading={isLoading}
                error={error}
                emptyMessage="No cases found"
                loadingMessage="Loading cases..."
                showBorder={true}
                showColumnToggle={true}
                columnVisibility={columnVisibility}
                onColumnVisibilityChange={setColumnVisibility}
                isColumnModalOpen={isColumnModalOpen}
                onColumnModalOpenChange={setIsColumnModalOpen}
                enableColumnResizing={true}
                columnSizing={columnSizing}
                onColumnSizingChange={setColumnSizing}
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
            </div>

            {/* Dialogs */}
            <MessageDialog
                open={messageDialogOpen}
                onOpenChange={setMessageDialogOpen}
                patient={selectedPatient}
                onSuccess={handleNoteSuccess}
            />

            <DocumentDialog
                open={documentDialogOpen}
                onOpenChange={setDocumentDialogOpen}
                patient={selectedPatient}
            />

            <BookmarkDialog
                open={bookmarkDialogOpen}
                onOpenChange={setBookmarkDialogOpen}
                patient={selectedPatient}
                onSuccess={handleBookmarkSuccess}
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

            <PatientHistoryModal
                open={historyModalOpen}
                onOpenChange={setHistoryModalOpen}
                images={selectedPatient?.patient_history || []}
                patientName={selectedPatient?.name}
            />
        </div>
    );
};

export default PacsList;
