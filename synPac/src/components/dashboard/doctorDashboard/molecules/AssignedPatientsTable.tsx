import { ClipboardCheck, Eye, X, Settings } from "lucide-react";
import { useState, useMemo, useEffect, useCallback } from "react";
import { Button } from "@/components/ui/button";
import type { VisibilityState, RowSelectionState, ColumnSizingState, ColumnDef } from '@tanstack/react-table';
import { Badge } from "@/components/ui/badge";
import type { Patient } from "@/components/patient/PacDetailsModal";
import { apiService } from "@/lib/api";
import { DataTable, CellWithCopy } from "@/components/common/DataTable";
import { PatientActionsCell } from "@/components/common/PatientActionsCell";
import { Checkbox } from "@/components/ui/checkbox";
import BookmarkDialog from "./BookmarkDialog";
import DownloadModal from "@/components/common/DownloadModal";
import PatientHistoryModal from "./PatientHistoryModal";
import type { FilterState } from "@/components/common/FilterPanel";
import toast from "react-hot-toast";
import { openReportInSingleWindow } from "@/lib/reportWindow";

// Default column visibility configuration for AssignedPatientsTable
const DEFAULT_COLUMN_VISIBILITY: VisibilityState = {
    select: true,
    actions: true,
    name: true,
    case_id: true,
    age: true,
    sex: true,
    study_date_time: true,
    history_date_time: true,
    reporting_date_time: true,
    accession_number: true,
    center: true,
    referring_doctor: true,
    image_count: true,
    description: true,
    modality: true,
    case_type: true,
    reported: true,
};

const STORAGE_KEY_ASSIGNED_PATIENTS = 'assigned_patients_table_columns';
const STORAGE_KEY_COLUMN_SIZING = 'assigned_patients_table_column_sizing';

type TabType = 'Unreported' | 'Drafted' | 'Reported' | 'Review' | 'All Cases';

// Map tab names to backend reporitng_status values
const TAB_TO_REPORTING_STATUS_MAP: Record<TabType, string> = {
    'Unreported': 'unreported',
    'Drafted': 'drafted',
    'Reported': 'reported',
    'Review': 'reviewed',
    'All Cases': 'all',
};

interface AssignedPatientsTableProps {
    setSelectedPatient: (patient: Patient | null) => void;
    setMessageDialogOpen: (open: boolean) => void;
    setDocumentDialogOpen: (open: boolean) => void;
    filters?: FilterState;
    activeTab?: TabType;
}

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

const AssignedPatientsTable = ({
    setSelectedPatient,
    setMessageDialogOpen,
    setDocumentDialogOpen,
    filters,
    activeTab = 'All Cases',
}: AssignedPatientsTableProps) => {
    const [patients, setPatients] = useState<Patient[]>([]);
    const [isLoading, setIsLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const [bookmarkDialogOpen, setBookmarkDialogOpen] = useState(false);
    const [selectedPatientForBookmark, setSelectedPatientForBookmark] = useState<Patient | null>(null);
    const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
    const [downloadModalOpen, setDownloadModalOpen] = useState(false);
    const [selectedCaseForDownload, setSelectedCaseForDownload] = useState<{ id: string; name: string } | null>(null);
    const [historyModalOpen, setHistoryModalOpen] = useState(false);
    const [selectedPatientForHistory, setSelectedPatientForHistory] = useState<Patient | null>(null);
    const [isColumnModalOpen, setIsColumnModalOpen] = useState(false);

    // Initialize column visibility from localStorage or use default
    const [columnVisibility, setColumnVisibility] = useState<VisibilityState>(() => {
        try {
            const stored = localStorage.getItem(STORAGE_KEY_ASSIGNED_PATIENTS);
            if (stored) {
                const parsed = JSON.parse(stored);
                return { ...parsed, select: true, actions: true };
            }
        } catch (error) {
            console.error('Failed to load column visibility from localStorage:', error);
        }
        return DEFAULT_COLUMN_VISIBILITY;
    });

    // Save column visibility to localStorage whenever it changes
    useEffect(() => {
        try {
            localStorage.setItem(STORAGE_KEY_ASSIGNED_PATIENTS, JSON.stringify(columnVisibility));
        } catch (error) {
            console.error('Failed to save column visibility to localStorage:', error);
        }
    }, [columnVisibility]);

    // Initialize column sizing from localStorage or use empty (default sizes)
    const [columnSizing, setColumnSizing] = useState<ColumnSizingState>(() => {
        try {
            const stored = localStorage.getItem(STORAGE_KEY_COLUMN_SIZING);
            if (stored) return JSON.parse(stored);
        } catch (error) {
            console.error('Failed to load column sizing from localStorage:', error);
        }
        return {};
    });

    // Save column sizing to localStorage whenever it changes
    useEffect(() => {
        try {
            localStorage.setItem(STORAGE_KEY_COLUMN_SIZING, JSON.stringify(columnSizing));
        } catch (error) {
            console.error('Failed to save column sizing to localStorage:', error);
        }
    }, [columnSizing]);

    const fetchAssignedPatients = useCallback(async () => {
        try {
            setIsLoading(true);
            setError(null);

            // Build API filters from FilterState
            const reporting_status = TAB_TO_REPORTING_STATUS_MAP[activeTab] || 'all';

            const apiFilters: any = {
                start_date: filters?.startDate || '',
                end_date: filters?.endDate || '',
                patient_name: filters?.patientName || '',
                patient_id: filters?.patientId || '',
                reporting_status: reporting_status,
                gender: '',
                modality: '',
            };

            if (filters) {
                // Handle gender
                if (filters.gender?.M && !filters.gender?.F) {
                    apiFilters.gender = 'M';
                } else if (filters.gender?.F && !filters.gender?.M) {
                    apiFilters.gender = 'F';
                } else if (filters.gender?.M && filters.gender?.F) {
                    apiFilters.gender = 'MF';
                }

                // Handle modality
                if (filters.modalities) {
                    const selectedModalities = Object.entries(filters.modalities)
                        .filter(([key, isSelected]) => isSelected && key !== 'ALL')
                        .map(([key]) => key);
                    
                    const allModalityKeys = Object.keys(filters.modalities).filter(k => k !== 'ALL');
                    const allModalitiesSelected = allModalityKeys.every(key => filters.modalities[key as keyof typeof filters.modalities]);
                    
                    if (selectedModalities.length > 0 && !allModalitiesSelected) {
                        apiFilters.modality = selectedModalities[0];
                    }
                }
            }

            const response = await apiService.getAssignedCases(apiFilters) as any;
            
            if (response.success && response.data) {
                let casesData = response.data;
                
                // Apply client-side filtering for study description search in report content
                if (filters?.bodyPart && filters.bodyPart.trim() !== '') {
                    const searchTerm = filters.bodyPart.toLowerCase().trim();
                    casesData = casesData.filter((caseItem: any) => {
                        const descriptionMatch = (caseItem.description || '').toLowerCase().includes(searchTerm);
                        const reportContentMatch = caseItem.attached_report?.content_plain_text
                            ? caseItem.attached_report.content_plain_text.toLowerCase().includes(searchTerm)
                            : false;
                        return descriptionMatch || reportContentMatch;
                    });
                }

                // Apply client-side filtering for selected centers (backend has no center filter on this endpoint)
                if (filters?.centers && filters.centers.length > 0) {
                    const selectedCenterIds = new Set(filters.centers.map(String));
                    casesData = casesData.filter((caseItem: any) => {
                        const centerId = (caseItem.center_id ?? caseItem.hospital_id ?? '').toString();
                        return selectedCenterIds.has(centerId);
                    });
                }
                
                const mappedPatients: Patient[] = casesData.map((caseItem: any) => {
                    const getAge = (): string => {
                        if (caseItem.patient?.age !== undefined && caseItem.patient?.age !== null) {
                            return caseItem.patient.age.toString();
                        }
                        const dob = caseItem.patient?.dob || caseItem.patient?.date_of_birth;
                        return calculateAge(dob || '');
                    };

                    return {
                        _id: caseItem._id,
                        name: caseItem.patient?.name || '',
                        sex: caseItem.patient?.sex || '',
                        pac_patinet_id: caseItem.patient?.patient_id || '',
                        date_of_birth: caseItem.patient?.dob || caseItem.patient?.date_of_birth || '',
                        age: getAge(),
                        hospital_id: caseItem.center_id || caseItem.hospital_id || '',
                        hospital_name: caseItem.center_name || caseItem.hospital_name || '',
                        status: caseItem.status || '',
                        case_description: caseItem.description || '',
                        description: caseItem.description || '',
                        body_part: caseItem.body_part || '',
                        accession_number: caseItem.accession_number || '',
                        case_uid: caseItem.case_uid || '',
                        modality: caseItem.modality || '',
                        case_date: caseItem.case_date || '',
                        case_time: caseItem.case_time || '',
                        date_of_capture: caseItem.case_date || '',
                        case_type: caseItem.case_type || '',
                        assigned_to: caseItem.assigned_to || '',
                        referring_physician: caseItem.referring_physician || '',
                        patient: caseItem.patient,
                        series_count: caseItem.series_count || 0,
                        instance_count: caseItem.instance_count || 0,
                        pac_images_count: 0,
                        updatedAt: caseItem.updatedAt || '',
                        isBookmarked: caseItem.isBookmarked || false,
                        notes: caseItem.notes || [],
                        attached_report: caseItem.attached_report || null,
                        reporting_status: caseItem.reporting_status || '',
                        patient_history: caseItem.patient_history || [],
                    } as Patient;
                });
                setPatients(mappedPatients);
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to fetch assigned patients');
            console.error('Error fetching assigned patients:', err);
        } finally {
            setIsLoading(false);
        }
    }, [filters, activeTab]);

    useEffect(() => {
        fetchAssignedPatients();
    }, [fetchAssignedPatients]);

    const handleZipDownload = (case_id: string, patient_name?: string) => {
        setSelectedCaseForDownload({
            id: case_id,
            name: patient_name || 'Study Files'
        });
        setDownloadModalOpen(true);
    };

    const handleSaveBookmark = (patient: Patient) => {
        setSelectedPatientForBookmark(patient);
        setBookmarkDialogOpen(true);
    };

    const handleBookmarkSuccess = () => {
        if (selectedPatientForBookmark) {
            setPatients(prevPatients =>
                prevPatients.map(p =>
                    p._id === selectedPatientForBookmark._id ? { ...p, isBookmarked: true } : p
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

    const handleMessageClick = (patient: Patient) => {
        setSelectedPatient(patient);
        setMessageDialogOpen(true);
    };

    const handleDocumentClick = (patient: Patient) => {
        setSelectedPatient(patient);
        setDocumentDialogOpen(true);
    };

    // Column definitions
    const columns = useMemo<ColumnDef<Patient, any>[]>(() => {
        return [
            {
                id: 'select',
                header: ({ table }: any) => (
                    <Checkbox
                        checked={table.getIsAllPageRowsSelected()}
                        onCheckedChange={(value) => table.toggleAllPageRowsSelected(!!value)}
                        aria-label="Select all"
                    />
                ),
                cell: ({ row }: any) => (
                    <Checkbox
                        checked={row.getIsSelected()}
                        onCheckedChange={(value) => row.toggleSelected(!!value)}
                        aria-label="Select row"
                        onClick={(e) => e.stopPropagation()}
                    />
                ),
                enableHiding: false,
                enableSorting: false,
                enableResizing: false,
                size: 36,
                minSize: 36,
                maxSize: 36,
            },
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
                enableSorting: false,
                size: 125,
                minSize: 80,
                cell: (props: any) => (
                    <PatientActionsCell
                        patient={props.row.original}
                        onHistoryClick={(patient) => {
                            setSelectedPatientForHistory(patient);
                            setHistoryModalOpen(true);
                        }}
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
                    const age = props.row.original.age || calculateAge(props.row.original.date_of_birth || '') || '-';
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
                id: 'referring_doctor',
                header: 'Referring Doctor',
                enableSorting: false,
                size: 105,
                minSize: 30,
                cell: (props: any) => {
                    const referringPhysician = props.row.original.referring_physician || '-';
                    return <CellWithCopy content={referringPhysician} cellId={`${props.row.id}-ref-doc`} />;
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
                accessorKey: 'description',
                header: 'Description',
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
                accessorKey: 'case_type',
                header: 'Case Type',
                enableSorting: false,
                size: 70,
                minSize: 20,
                cell: (info: any) => <CellWithCopy content={info.getValue() || '-'} cellId={`${info.row.id}-case-type`} />,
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
                id: 'reported',
                header: 'Reported',
                enableSorting: false,
                size: 75,
                minSize: 30,
                cell: (props: any) => {
                    const reportingStatus = props.row.original.reporting_status;

                    if (reportingStatus === 'drafted') {
                        return (
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    openReportInSingleWindow(props.row.original._id);
                                }}
                                className="inline-flex items-center px-2 py-1 text-xs font-medium rounded-full transition-colors bg-yellow-100 border-2 border-yellow-500 text-yellow-800 hover:bg-yellow-200"
                            >
                                Drafted
                            </button>
                        );
                    }

                    if (reportingStatus === 'signed_off') {
                        return (
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    openReportInSingleWindow(props.row.original._id);
                                }}
                                className="inline-flex items-center px-2 py-0.5 text-xs font-medium rounded-full bg-green-100 border-2 border-green-500 text-green-800 hover:bg-green-200 transition-colors"
                            >
                                Signed Off
                            </button>
                        );
                    }

                    if (reportingStatus === 'unreported') {
                        return (
                            <button
                                type="button"
                                onClick={(e) => {
                                    e.stopPropagation();
                                    openReportInSingleWindow(props.row.original._id);
                                }}
                                className="flex justify-center"
                            >
                                -
                            </button>
                        );
                    }

                    return <span className="inline-flex items-center px-2 py-1 text-xs font-medium rounded-full bg-gray-100 text-gray-600">Unreported</span>;
                },
            },
        ];
    }, []);

    // Get selected patients from row selection
    const selectedPatients = useMemo(() => {
        return Object.keys(rowSelection)
            .filter(key => rowSelection[key])
            .map(key => patients[parseInt(key)])
            .filter(Boolean);
    }, [rowSelection, patients]);

    // Handle bulk viewer action
    const handleBulkViewStudies = () => {
        selectedPatients.forEach((patient, index) => {
            if (patient?._id) {
                setTimeout(() => {
                    window.open(`/case/${patient._id}/viewer`, `viewer_${patient._id}`, 'width=1200,height=800,resizable=yes,scrollbars=yes');
                }, index * 100);
            }
        });
    };

    // Handle bulk report action
    const handleBulkViewReports = () => {
        selectedPatients.forEach((patient, index) => {
            if (patient?._id) {
                setTimeout(() => {
                    openReportInSingleWindow(patient._id);
                }, index * 100);
            }
        });
    };

    // Clear selection
    const handleClearSelection = () => {
        setRowSelection({});
    };

    return (
        <>
            {selectedPatients.length > 0 && (
                <div className="bg-blue-50 border border-blue-200 rounded-lg p-3 mb-3">
                    <div className="flex items-center justify-between">
                        <div className="flex items-center gap-3">
                            <span className="text-sm font-medium text-blue-900">
                                {selectedPatients.length} case{selectedPatients.length > 1 ? 's' : ''} selected
                            </span>
                            <div className="flex gap-2">
                                <Button
                                    size="sm"
                                    onClick={handleBulkViewStudies}
                                    className="h-8 text-xs bg-blue-600 hover:bg-blue-700"
                                >
                                    <Eye className="w-3.5 h-3.5 mr-1.5" />
                                    Open All Studies
                                </Button>
                                <Button
                                    size="sm"
                                    variant="outline"
                                    onClick={handleBulkViewReports}
                                    className="h-8 text-xs border-blue-300 text-blue-700 hover:bg-blue-100"
                                >
                                    <ClipboardCheck className="w-3.5 h-3.5 mr-1.5" />
                                    Open All Reports
                                </Button>
                            </div>
                        </div>
                        <Button
                            size="sm"
                            variant="ghost"
                            onClick={handleClearSelection}
                            className="h-8 text-xs text-gray-600 hover:text-gray-900"
                        >
                            <X className="w-3.5 h-3.5 mr-1" />
                            Clear
                        </Button>
                    </div>
                </div>
            )}
            <DataTable
                data={patients}
                columns={columns}
                isLoading={isLoading}
                error={error}
                emptyMessage="No patients assigned to you yet."
                loadingMessage="Loading assigned patients..."
                columnVisibility={columnVisibility}
                onColumnVisibilityChange={setColumnVisibility}
                showColumnToggle={true}
                enableRowSelection={true}
                rowSelection={rowSelection}
                onRowSelectionChange={setRowSelection}
                isColumnModalOpen={isColumnModalOpen}
                onColumnModalOpenChange={setIsColumnModalOpen}
                enableColumnResizing={true}
                columnSizing={columnSizing}
                onColumnSizingChange={setColumnSizing}
                defaultPageSize={20}
            />
            <BookmarkDialog
                open={bookmarkDialogOpen}
                onOpenChange={setBookmarkDialogOpen}
                patient={selectedPatientForBookmark}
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
                images={selectedPatientForHistory?.patient_history || []}
                patientName={selectedPatientForHistory?.name}
            />
        </>
    );
};

export default AssignedPatientsTable;
