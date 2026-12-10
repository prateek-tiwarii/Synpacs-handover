import { Outlet, useNavigate, useParams } from 'react-router-dom';
import { createContext, useContext, useState, useEffect, useRef } from 'react';
import { apiService } from '@/lib/api';
import { Loader2 } from 'lucide-react';
import {
    emitReportWindowNavigateCommand,
    forceClaimReportWindowLeadership,
    getOrCreateReportWindowSessionId,
    getReportWindowLeaderState,
    heartbeatReportWindowLeadership,
    parseReportWindowNavigateStorageValue,
    releaseReportWindowLeadership,
    REPORT_WINDOW_NAVIGATE_STORAGE_KEY,
    tryClaimReportWindowLeadership,
    upsertOpenedReportCase,
} from '@/lib/reportWindow';

interface Series {
    _id: string;
    series_uid: string;
    description: string;
    modality: string;
    series_number: number;
    case_id: string;
    image_count: number;
}

interface Patient {
    _id: string;
    patient_id: string;
    date_of_birth?: string;
    dob?: string; // DICOM format: YYYYMMDD
    name: string;
    sex: string;
}

interface AssignedTo {
    _id: string;
    email: string;
    full_name: string;
    role: string;
}

interface CaseData {
    _id: string;
    case_uid: string;
    accession_number: string;
    body_part: string;
    description: string;
    hospital_id: string;
    modality: string;
    patient_id: string;
    case_date: string;
    case_time: string;
    assigned_to: AssignedTo;
    case_type: string;
    status: string;
    updatedAt: string;
    isBookmarked: boolean;
    patient: Patient;
    series: Series[];
    series_count: number;
    instance_count: number;
}

interface ReportData {
    _id: string;
    case_id: CaseData;
    patient_id: Patient;
    assigned_to: AssignedTo;
    hospital_id: string;
    content: Record<string, any>;
    content_html: string;
    content_plain_text: string;
    title: string;
    template_id?: string;
    impression?: string;
    is_draft: boolean;
    is_reviewed: boolean;
    is_signed_off: boolean;
    createdAt: string;
    updatedAt: string;
}

interface ReportContextType {
    reportData: ReportData | null;
    caseData: CaseData | null;
    loading: boolean;
    error: string | null;
}

const ReportContext = createContext<ReportContextType | undefined>(undefined);

export const useReportContext = () => {
    const context = useContext(ReportContext);
    if (!context) {
        throw new Error('useReportContext must be used within ReportLayout');
    }
    return context;
};

export function ReportLayout() {
    const { id } = useParams();
    const navigate = useNavigate();
    const [reportData, setReportData] = useState<ReportData | null>(null);
    const [caseData, setCaseData] = useState<CaseData | null>(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);
    const currentCaseIdRef = useRef<string | undefined>(id);
    const windowIdRef = useRef<string>('');
    const isLeaderRef = useRef(false);
    const latestNavigateIssuedAtRef = useRef(0);

    useEffect(() => {
        currentCaseIdRef.current = id;
    }, [id]);

    useEffect(() => {
        const windowId = getOrCreateReportWindowSessionId();
        windowIdRef.current = windowId;
        isLeaderRef.current = tryClaimReportWindowLeadership(windowId);

        if (!isLeaderRef.current && currentCaseIdRef.current) {
            // Another window holds leadership. Ask it to surface our case,
            // but DON'T close until we've confirmed that leader is actually
            // alive. A report window closed by script within the staleness
            // window leaves a leader record behind whose heartbeat never
            // advances; closing here would make this freshly-opened window
            // "open then immediately close" with nothing shown.
            emitReportWindowNavigateCommand(currentCaseIdRef.current, windowId);
            const leaderHeartbeatAtClaim =
                getReportWindowLeaderState()?.heartbeatAt ?? 0;

            window.setTimeout(() => {
                const selfId = windowIdRef.current;
                if (!selfId) return;

                // Leader expired/gone -> we are the real window, stay open.
                if (tryClaimReportWindowLeadership(selfId)) {
                    isLeaderRef.current = true;
                    return;
                }

                const leaderNow = getReportWindowLeaderState();
                const leaderAlive =
                    leaderNow != null &&
                    leaderNow.heartbeatAt > leaderHeartbeatAtClaim;

                if (leaderAlive) {
                    // A live leader exists and has handled the navigation;
                    // this is a genuine duplicate, so close it.
                    releaseReportWindowLeadership(selfId);
                    window.close();
                    return;
                }

                // Leader looks dead but its record hasn't expired yet —
                // take over instead of closing so the user sees the report.
                forceClaimReportWindowLeadership(selfId);
                isLeaderRef.current = true;
            }, 1900);
        }

        const heartbeatInterval = window.setInterval(() => {
            if (!windowIdRef.current) return;

            if (isLeaderRef.current) {
                const stillLeader = heartbeatReportWindowLeadership(windowIdRef.current);
                if (!stillLeader) {
                    isLeaderRef.current = tryClaimReportWindowLeadership(windowIdRef.current);
                }
                return;
            }

            isLeaderRef.current = tryClaimReportWindowLeadership(windowIdRef.current);
        }, 1500);

        const handleStorage = (event: StorageEvent) => {
            if (event.key !== REPORT_WINDOW_NAVIGATE_STORAGE_KEY) return;
            if (!isLeaderRef.current) return;

            const command = parseReportWindowNavigateStorageValue(event.newValue);
            if (!command) return;
            if (command.issuedAt <= latestNavigateIssuedAtRef.current) return;
            latestNavigateIssuedAtRef.current = command.issuedAt;

            if (command.caseId === currentCaseIdRef.current) return;
            navigate(`/case/${command.caseId}/report`);
            window.focus();
        };

        const handleBeforeUnload = () => {
            if (!windowIdRef.current) return;
            releaseReportWindowLeadership(windowIdRef.current);
        };

        window.addEventListener('storage', handleStorage);
        window.addEventListener('beforeunload', handleBeforeUnload);

        return () => {
            window.clearInterval(heartbeatInterval);
            window.removeEventListener('storage', handleStorage);
            window.removeEventListener('beforeunload', handleBeforeUnload);
            if (windowIdRef.current) {
                releaseReportWindowLeadership(windowIdRef.current);
            }
        };
    }, [navigate]);

    useEffect(() => {
        const fetchData = async () => {
            if (!id) return;

            try {
                setLoading(true);
                setError(null);

                // Try to fetch report first
                const response = await apiService.getReportByCase(id) as { success: boolean; data: ReportData };
                if (response.success && response.data) {
                    setReportData(response.data);
                    const reportCase = response.data.case_id;
                    // Backend often returns case_id unpopulated (just id), so we need full case for Patient Details sidebar
                    const hasFullCase = reportCase && typeof reportCase === 'object' && (reportCase as CaseData).patient != null;
                    if (hasFullCase) {
                        setCaseData(reportCase as CaseData);
                    } else {
                        const caseResponse = await apiService.getCaseById(id) as { success?: boolean; data?: CaseData };
                        if (caseResponse.success && caseResponse.data) {
                            setCaseData(caseResponse.data);
                        } else {
                            setCaseData(reportCase as CaseData || null);
                        }
                    }
                }
            } catch (err: any) {
                // If report not found (404), fetch case data instead to allow creating a new report
                const isNotFound = err?.response?.status === 404 ||
                    err?.message?.includes('404') ||
                    err?.message?.includes('not found');

                if (isNotFound) {
                    try {
                        // Fetch case data so we can still show the report editor
                        const caseResponse = await apiService.getCaseById(id) as { success: boolean; data: CaseData };
                        if (caseResponse.success && caseResponse.data) {
                            setCaseData(caseResponse.data);
                            setReportData(null); // No existing report
                        } else {
                            setError('Case not found');
                        }
                    } catch (caseErr) {
                        setError(caseErr instanceof Error ? caseErr.message : 'Failed to fetch case data');
                    }
                } else {
                    setError(err instanceof Error ? err.message : 'Failed to fetch report data');
                }
            } finally {
                setLoading(false);
            }
        };

        fetchData();
    }, [id]);

    useEffect(() => {
        if (!id) return;

        const sourceCase = caseData || reportData?.case_id;
        if (!sourceCase) return;

        // IMPORTANT: Only update if the case ID matches the current route ID
        // This prevents overwriting other cases' data when switching tabs
        if (sourceCase._id !== id) {
            return;
        }

        const patientName = sourceCase.patient?.name || reportData?.patient_id?.name;
        const patientId = sourceCase.patient?.patient_id || reportData?.patient_id?.patient_id;
        const patientSex = sourceCase.patient?.sex || reportData?.patient_id?.sex;

        upsertOpenedReportCase({
            caseId: id,
            caseUid: sourceCase.case_uid,
            patientName,
            patientId,
            patientSex,
            accessionNumber: sourceCase.accession_number,
            description: sourceCase.description || sourceCase.body_part,
            modality: sourceCase.modality,
        });
    }, [id, caseData, reportData]);

    const contextValue: ReportContextType = {
        reportData,
        caseData,
        loading,
        error,
    };

    if (loading) {
        return (
            <div className="min-h-screen w-full bg-gray-50 flex items-center justify-center">
                <div className="flex flex-col items-center gap-4">
                    <Loader2 className="w-8 h-8 text-blue-500 animate-spin" />
                    <p className="text-gray-500">Loading report...</p>
                </div>
            </div>
        );
    }

    if (error) {
        return (
            <div className="min-h-screen w-full bg-gray-50 flex items-center justify-center">
                <div className="text-center">
                    <p className="text-red-600 mb-2">Error loading report</p>
                    <p className="text-gray-500 text-sm">{error}</p>
                </div>
            </div>
        );
    }

    return (
        <ReportContext.Provider value={contextValue}>
            <div className="min-h-screen w-full bg-gray-50 text-gray-900 flex flex-col h-screen overflow-hidden">
                <Outlet />
            </div>
        </ReportContext.Provider>
    );
}
