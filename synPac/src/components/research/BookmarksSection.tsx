import { useState, useMemo, useEffect } from "react";
import type { VisibilityState, RowSelectionState, ColumnDef } from '@tanstack/react-table';
import { Bookmark as BookmarkIcon, ChevronDown, ChevronUp, Download, Settings, Pencil, Search, X } from "lucide-react";

import { DataTable, CellWithCopy } from "@/components/common/DataTable";
import { PatientActionsCell } from "@/components/common/PatientActionsCell";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { HoverCard, HoverCardContent, HoverCardTrigger } from "@/components/ui/hover-card";
import DownloadModal from "@/components/common/DownloadModal";
import PatientHistoryModal from "@/components/dashboard/doctorDashboard/molecules/PatientHistoryModal";
import MessageDialog from "@/components/dashboard/doctorDashboard/molecules/MessageDialog";
import DocumentDialog from "@/components/dashboard/doctorDashboard/molecules/DocumentDialog";
import BookmarkDialog from "@/components/dashboard/doctorDashboard/molecules/BookmarkDialog";
import { apiService } from "@/lib/api";
import toast from "react-hot-toast";
import type { Patient, Note } from "@/components/patient/PacDetailsModal";
import { openReportInSingleWindow } from "@/lib/reportWindow";
import { downloadReportPdf } from "@/lib/reportPdf";
import { Input } from "@/components/ui/input";

type BookmarkedCase = Patient & {
    notes?: Note[];
    bookmark_notes?: Note[];
    patient_history?: any[];
};

const COLUMN_VISIBILITY_KEY = 'research_bookmarks_columns';

const DEFAULT_COLUMN_VISIBILITY: VisibilityState = {
    select: true,
    actions: true,
    bookmark_notes: true,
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

interface BookmarksSectionProps {
    onExportBookmarks: (selectedCases: BookmarkedCase[]) => void;
}

export const BookmarksSection: React.FC<BookmarksSectionProps> = ({ onExportBookmarks }) => {
    const [bookmarks, setBookmarks] = useState<BookmarkedCase[]>([]);
    const [filteredBookmarks, setFilteredBookmarks] = useState<BookmarkedCase[]>([]);
    const [searchQuery, setSearchQuery] = useState('');
    const [isLoading, setIsLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);
    const [isCollapsed, setIsCollapsed] = useState(true);
    const [rowSelection, setRowSelection] = useState<RowSelectionState>({});
    const [isColumnModalOpen, setIsColumnModalOpen] = useState(false);
    const [downloadModalOpen, setDownloadModalOpen] = useState(false);
    const [selectedCaseForDownload, setSelectedCaseForDownload] = useState<{ id: string; name: string } | null>(null);

    // Dialog states for actions aligned with PACS List
    const [historyModalOpen, setHistoryModalOpen] = useState(false);
    const [messageDialogOpen, setMessageDialogOpen] = useState(false);
    const [documentDialogOpen, setDocumentDialogOpen] = useState(false);
    const [bookmarkNoteDialogOpen, setBookmarkNoteDialogOpen] = useState(false);
    const [selectedPatient, setSelectedPatient] = useState<BookmarkedCase | null>(null);
    const [editingBookmarkNote, setEditingBookmarkNote] = useState<Note | null>(null);

    const [columnVisibility, setColumnVisibility] = useState<VisibilityState>(() => {
        try {
            const stored = localStorage.getItem(COLUMN_VISIBILITY_KEY);
            if (stored) {
                const parsed = JSON.parse(stored);
                return { ...parsed, actions: true, select: true };
            }
        } catch (error) {
            console.error('Failed to load column visibility:', error);
        }
        return DEFAULT_COLUMN_VISIBILITY;
    });

    useEffect(() => {
        try {
            localStorage.setItem(COLUMN_VISIBILITY_KEY, JSON.stringify(columnVisibility));
        } catch (error) {
            console.error('Failed to save column visibility:', error);
        }
    }, [columnVisibility]);

    useEffect(() => {
        if (!isCollapsed) {
            fetchBookmarks();
        }
    }, [isCollapsed]);

    const fetchBookmarks = async () => {
        try {
            setIsLoading(true);
            setError(null);
            const response = await apiService.getBookmarkedCases() as any;

            if (response.success && response.data?.cases) {
                const mappedBookmarks: BookmarkedCase[] = response.data.cases.map((caseItem: any) => {
                    const dob = caseItem.patient?.dob || caseItem.patient?.birth_date || caseItem.patient?.date_of_birth || '';

                    return {
                        _id: caseItem._id,
                        name: caseItem.patient?.name || '-',
                        pac_patinet_id: caseItem.pac_patinet_id || caseItem.patient?.patient_id || '',
                        dob,
                        hospital_id: caseItem.hospital_id || '',
                        hospital_name: caseItem.hospital_name || '',
                        sex: caseItem.patient?.sex || '-',
                        age: calculateAge(dob),
                        case_description: caseItem.description || '-',
                        case: { case_uid: caseItem.case_uid || '', body_part: caseItem.body_part || '' },
                        treatment_type: caseItem.case_type || '-',
                        case_date: caseItem.case_date || '',
                        case_time: caseItem.case_time || '',
                        referring_doctor: caseItem.referring_physician || '-',
                        accession_number: caseItem.accession_number || '-',
                        status: caseItem.status || '',
                        case_type: caseItem.case_type || '',
                        assigned_to: caseItem.assigned_to || null,
                        modality: caseItem.modality || '-',
                        series_count: caseItem.series_count || 0,
                        instance_count: caseItem.instance_count || 0,
                        pac_images_count: caseItem.instance_count || 0,
                        updatedAt: caseItem.updatedAt || '',
                        attached_report: caseItem.attached_report || null,
                        notes: (caseItem.notes || []).filter((n: any) => n.flag_type !== 'bookmark_note'),
                        bookmark_notes: (caseItem.notes || []).filter((n: any) => n.flag_type === 'bookmark_note'),
                        patient: caseItem.patient,
                        patient_history: caseItem.patient_history || [],
                    } as Patient;
                });
                setBookmarks(mappedBookmarks);
                setFilteredBookmarks(mappedBookmarks);
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Failed to fetch bookmarks');
            console.error('Error fetching bookmarks:', err);
        } finally {
            setIsLoading(false);
        }
    };

    // Filter bookmarks based on search query
    useEffect(() => {
        if (!searchQuery.trim()) {
            setFilteredBookmarks(bookmarks);
            return;
        }

        const query = searchQuery.toLowerCase().trim();
        const filtered = bookmarks.filter((bookmark) => {
            // Search in patient info
            const name = (bookmark.name || '').toLowerCase();
            const patientId = (bookmark.pac_patinet_id || '').toLowerCase();
            const accession = (bookmark.accession_number || '').toLowerCase();
            const description = (bookmark.case_description || '').toLowerCase();
            
            // Search in bookmark notes content
            const noteContent = (bookmark.bookmark_notes || [])
                .map((n) => (n.note || '').toLowerCase())
                .join(' ');

            return (
                name.includes(query) ||
                patientId.includes(query) ||
                accession.includes(query) ||
                description.includes(query) ||
                noteContent.includes(query)
            );
        });

        setFilteredBookmarks(filtered);
    }, [searchQuery, bookmarks]);

    const handleRemoveBookmark = async (caseId: string) => {
        try {
            await apiService.deleteBookmark(caseId);
            toast.success('Bookmark removed');
            fetchBookmarks();
        } catch (err) {
            toast.error('Failed to remove bookmark');
            console.error('Error removing bookmark:', err);
        }
    };

    const handleDownloadClick = (caseId: string, name: string) => {
        setSelectedCaseForDownload({ id: caseId, name });
        setDownloadModalOpen(true);
    };

    const handleExportSelected = () => {
        const selectedRows = Object.keys(rowSelection).filter(key => rowSelection[key]);
        const selectedCases = selectedRows.map(index => bookmarks[parseInt(index)]).filter(Boolean);
        
        if (selectedCases.length === 0) {
            toast.error('Please select at least one case to export');
            return;
        }
        
        onExportBookmarks(selectedCases);
    };

    // Column definitions
    const columns = useMemo<ColumnDef<BookmarkedCase, any>[]>(() => {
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
                size: 40,
                minSize: 32,
            },
            {
                id: 'actions',
                header: () => (
                    <div className="flex items-center gap-1">
                        <span>Actions</span>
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
                size: 140,
                minSize: 90,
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
                        onDownloadClick={(patient) => handleDownloadClick(patient._id, patient.name)}
                        onBookmarkClick={(patient) => handleRemoveBookmark(patient._id)}
                        isBookmarked={true}
                        showViewReport={true}
                        showBookmarkNote={false}
                    />
                ),
            },
            {
                id: 'bookmark_notes',
                header: 'Bookmark Note',
                enableSorting: false,
                size: 100,
                minSize: 60,
                cell: (props: any) => {
                    const bookmarkNotes = props.row.original.bookmark_notes;
                    if (!bookmarkNotes || bookmarkNotes.length === 0) {
                        return <span className="text-gray-400 text-xs">-</span>;
                    }

                    return (
                        <HoverCard openDelay={200} closeDelay={100}>
                            <HoverCardTrigger asChild>
                                <button
                                    onClick={() => {
                                        setSelectedPatient(props.row.original);
                                        setBookmarkNoteDialogOpen(true);
                                    }}
                                    className="flex items-center gap-1 text-blue-600 hover:text-blue-800 text-xs hover:underline cursor-pointer"
                                >
                                    <span className="w-3 h-3 inline-block bg-blue-500 rounded-full" />
                                    {bookmarkNotes.length} note{bookmarkNotes.length > 1 ? 's' : ''}
                                </button>
                            </HoverCardTrigger>
                            <HoverCardContent className="w-72 max-h-48 overflow-y-auto p-3" align="start">
                                <div className="space-y-2">
                                    <h4 className="text-xs font-semibold text-gray-900 uppercase tracking-wide">Bookmark Notes ({bookmarkNotes.length})</h4>
                                    <div className="space-y-1.5">
                                        {bookmarkNotes.map((note: Note) => (
                                            <div key={note._id} className="p-2 bg-gray-50 rounded border border-gray-200">
                                                <div className="flex items-start justify-between gap-1.5">
                                                    <p className="text-xs text-gray-700 leading-relaxed flex-1 line-clamp-3">{note.note}</p>
                                                    <button
                                                        onClick={() => {
                                                            setSelectedPatient(props.row.original);
                                                            setEditingBookmarkNote(note);
                                                            setBookmarkNoteDialogOpen(true);
                                                        }}
                                                        className="text-blue-600 hover:text-blue-800 shrink-0 p-0.5"
                                                        title="Edit this note"
                                                    >
                                                        <Pencil className="w-3 h-3" />
                                                    </button>
                                                </div>
                                                <div className="flex items-center justify-between text-[10px] text-gray-500 pt-1.5 mt-1.5 border-t border-gray-200">
                                                    <span className="truncate max-w-[100px]">
                                                        {note.created_by?.full_name ||
                                                            (typeof note.user_id === 'object' ? note.user_id.full_name : 'Unknown')}
                                                    </span>
                                                    <span className="whitespace-nowrap">
                                                        {note.created_at
                                                            ? new Date(note.created_at).toLocaleDateString('en-GB', {
                                                                day: '2-digit',
                                                                month: 'short'
                                                            }) + ', ' + new Date(note.created_at).toLocaleTimeString('en-GB', {
                                                                hour: '2-digit',
                                                                minute: '2-digit'
                                                            })
                                                            : 'No date'}
                                                    </span>
                                                </div>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            </HoverCardContent>
                        </HoverCard>
                    );
                },
            },
            {
                accessorKey: 'name',
                id: 'name',
                header: 'Patient Name',
                enableSorting: true,
                size: 180,
                minSize: 100,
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
                            {name}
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
                    const age = props.row.original.age || '-';
                    return <CellWithCopy content={String(age)} cellId={`${props.row.id}-age`} />;
                },
            },
            {
                id: 'sex',
                header: 'Sex',
                enableSorting: false,
                cell: (props: any) => {
                    const sex = props.row.original.sex || '-';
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
                    const reportingDateTime = attachedReport?.created_at || props.row.original.reporting_date_time;
                    if (!reportingDateTime) return <span className="text-gray-400">-</span>;
                    return <CellWithCopy content={formatIsoDate(reportingDateTime)} cellId={`${props.row.id}-report-dt`} />;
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
        <>
            <div className="flex flex-col gap-2 px-4 py-2 rounded-2xl bg-white">
                <div className="flex items-center justify-between px-4 py-2 border-b border-slate-100">
                    <div className="flex items-center gap-2">
                        <BookmarkIcon className="w-4 h-4 text-slate-600" />
                        <h3 className="text-sm font-semibold text-slate-800">Bookmarked Cases</h3>
                        {!isCollapsed && (
                            <span className="text-xs text-slate-500">({filteredBookmarks.length}{searchQuery ? ` of ${bookmarks.length}` : ''})</span>
                        )}
                    </div>
                    <div className="flex items-center gap-2">
                        {!isCollapsed && bookmarks.length > 0 && (
                            <Button
                                onClick={handleExportSelected}
                                size="sm"
                                variant="outline"
                                className="gap-1.5 h-7 text-xs"
                                disabled={Object.keys(rowSelection).filter(k => rowSelection[k]).length === 0}
                            >
                                <Download size={12} />
                                Export
                            </Button>
                        )}
                        <button
                            onClick={() => setIsCollapsed(!isCollapsed)}
                            className="flex items-center gap-1 px-2 py-1 rounded text-xs font-medium transition-all border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                        >
                            {isCollapsed ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
                            {isCollapsed ? 'Show' : 'Hide'}
                        </button>
                    </div>
                </div>

                {!isCollapsed && (
                    <>
                        {/* Search Bar */}
                        {bookmarks.length > 0 && (
                            <div className="px-4 py-2">
                                <div className="relative max-w-md">
                                    <Search className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-slate-400" />
                                    <Input
                                        type="text"
                                        placeholder="Search by patient, case ID, notes..."
                                        value={searchQuery}
                                        onChange={(e) => setSearchQuery(e.target.value)}
                                        className="pl-9 pr-8 h-8 text-sm bg-white border-slate-200"
                                    />
                                    {searchQuery && (
                                        <button
                                            onClick={() => setSearchQuery('')}
                                            className="absolute right-2 top-1/2 transform -translate-y-1/2 text-slate-400 hover:text-slate-600"
                                        >
                                            <X className="w-4 h-4" />
                                        </button>
                                    )}
                                </div>
                            </div>
                        )}

                        {isLoading ? (
                            <div className="py-8 text-center text-muted-foreground">
                                Loading bookmarks...
                            </div>
                        ) : error ? (
                            <div className="py-8 text-center text-red-500">
                                Error: {error}
                            </div>
                        ) : bookmarks.length === 0 ? (
                            <div className="py-8 text-center text-muted-foreground">
                                No bookmarked cases found
                            </div>
                        ) : filteredBookmarks.length === 0 ? (
                            <div className="py-8 text-center text-muted-foreground">
                                No bookmarks match your search
                            </div>
                        ) : (
                            <DataTable
                                data={filteredBookmarks}
                                columns={columns}
                                isLoading={isLoading}
                                error={error}
                                rowSelection={rowSelection}
                                onRowSelectionChange={setRowSelection}
                                enableRowSelection={true}
                                emptyMessage="No bookmarked cases found"
                                loadingMessage="Loading bookmarks..."
                                showBorder={true}
                                showColumnToggle={true}
                                columnVisibility={columnVisibility}
                                onColumnVisibilityChange={setColumnVisibility}
                                isColumnModalOpen={isColumnModalOpen}
                                onColumnModalOpenChange={setIsColumnModalOpen}
                                defaultPageSize={20}
                            />
                        )}
                    </>
                )}
            </div>

            {downloadModalOpen && selectedCaseForDownload && (
                <DownloadModal
                    caseId={selectedCaseForDownload.id}
                    caseName={selectedCaseForDownload.name}
                    open={downloadModalOpen}
                    onClose={() => {
                        setDownloadModalOpen(false);
                        setSelectedCaseForDownload(null);
                    }}
                />
            )}

            <PatientHistoryModal
                open={historyModalOpen}
                onOpenChange={setHistoryModalOpen}
                images={selectedPatient?.patient_history || []}
                patientName={selectedPatient?.name}
            />

            <MessageDialog
                open={messageDialogOpen}
                onOpenChange={setMessageDialogOpen}
                patient={selectedPatient as Patient | null}
                onSuccess={() => {
                    toast.success('Note added successfully');
                    fetchBookmarks();
                }}
            />

            <DocumentDialog
                open={documentDialogOpen}
                onOpenChange={setDocumentDialogOpen}
                patient={selectedPatient as Patient | null}
            />

            <BookmarkDialog
                open={bookmarkNoteDialogOpen}
                onOpenChange={(open) => {
                    setBookmarkNoteDialogOpen(open);
                    if (!open) {
                        setEditingBookmarkNote(null);
                    }
                }}
                patient={selectedPatient as Patient | null}
                editingNote={editingBookmarkNote}
                onSuccess={() => {
                    toast.success(editingBookmarkNote ? 'Bookmark note updated successfully' : 'Bookmark note added successfully');
                    setEditingBookmarkNote(null);
                    fetchBookmarks();
                }}
            />
        </>
    );
};

export default BookmarksSection;
