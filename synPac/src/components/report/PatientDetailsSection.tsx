import { useState, useEffect } from 'react';
import { Button } from '@/components/ui/button';
import { FileText, Download, Loader2 } from 'lucide-react';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { apiService } from '@/lib/api';
import { downloadReportPdf, type DownloadReportResponse } from '@/lib/reportPdf';

interface PatientDetailsProps {
    patientName: string;
    patientId: string;
    patientLookupId?: string;
    currentCaseId?: string;
    age: string;
    sex: string;
    referredBy: string;
    studyDate: string;
    studyDescription: string;
    modality: string;
}

interface PreviousStudy {
    _id: string;
    case_id?: string | null;
    study_date: string;
    study_time?: string;
    modality: string;
    study_name: string;
    accession_number?: string;
    content?: Record<string, unknown>;
    content_html?: string;
    content_plain_text?: string;
    is_signed_off?: boolean;
    created_at: string;
    signed_off_at?: string;
}

interface ReportsByPatientResponse {
    success: boolean;
    data?: PreviousStudy[];
}

interface LoadReportModalProps {
    isOpen: boolean;
    onClose: () => void;
    onReplace: () => void;
    onAppend: () => void;
    studyName: string;
}

const formatStudyDate = (value?: string): string => {
    if (!value) return 'N/A';
    if (/^\d{8}$/.test(value)) {
        return `${value.slice(6, 8)}-${value.slice(4, 6)}-${value.slice(0, 4)}`;
    }

    const parsed = new Date(value);
    if (Number.isNaN(parsed.getTime())) return value;
    return parsed.toLocaleDateString('en-GB');
};

const formatStudyTime = (value?: string): string => {
    if (!value) return 'N/A';
    if (/^\d{6}/.test(value)) {
        return `${value.slice(0, 2)}:${value.slice(2, 4)}`;
    }
    if (/^\d{4}$/.test(value)) {
        return `${value.slice(0, 2)}:${value.slice(2, 4)}`;
    }
    return value;
};

function LoadReportModal({ isOpen, onClose, onReplace, onAppend, studyName }: LoadReportModalProps) {
    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogContent className="sm:max-w-md bg-white border-gray-200 text-gray-900">
                <DialogHeader>
                    <DialogTitle className="text-gray-900">Load Previous Report</DialogTitle>
                    <DialogDescription className="text-gray-500">
                        How would you like to load "{studyName}"?
                    </DialogDescription>
                </DialogHeader>
                <div className="flex flex-col gap-3 py-4">
                    <Button
                        onClick={onReplace}
                        className="w-full justify-start bg-red-600 hover:bg-red-700 text-white"
                    >
                        <span className="font-semibold">Replace Current Content</span>
                        <span className="ml-2 text-xs opacity-75">⚠️ This will overwrite all existing text</span>
                    </Button>
                    <Button
                        onClick={onAppend}
                        className="w-full justify-start bg-blue-600 hover:bg-blue-700 text-white"
                    >
                        <span className="font-semibold">Append to Current Report</span>
                        <span className="ml-2 text-xs opacity-75">✓ Keeps existing text</span>
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}

export function PatientDetailsSection({ 
    patientName, 
    patientId, 
    patientLookupId,
    currentCaseId,
    age,
    sex,
    studyDate,
    studyDescription, 
    onLoadReport,
}: PatientDetailsProps & { onLoadReport?: (content: string, mode: 'replace' | 'append') => void }) {
    const [previousStudies, setPreviousStudies] = useState<PreviousStudy[]>([]);
    const [loading, setLoading] = useState(false);
    const [selectedStudy, setSelectedStudy] = useState<PreviousStudy | null>(null);
    const [showLoadModal, setShowLoadModal] = useState(false);

    useEffect(() => {
        const fetchPreviousStudies = async () => {
            const lookupId = patientLookupId || patientId;
            if (!lookupId || lookupId === 'N/A') return;
            
            try {
                setLoading(true);
                const response = await apiService.request<ReportsByPatientResponse>(`/api/v1/reports/patient/${lookupId}`, {
                    method: 'GET',
                });
                
                if (response.success && response.data) {
                    // Sort by date, latest first
                    const sorted = response.data
                        .filter((study: PreviousStudy) => !currentCaseId || study.case_id !== currentCaseId)
                        .sort((a, b) => 
                            new Date(b.study_date).getTime() - new Date(a.study_date).getTime()
                        );
                    setPreviousStudies(sorted);
                }
            } catch (error) {
                console.error('Failed to fetch previous studies:', error);
            } finally {
                setLoading(false);
            }
        };

        fetchPreviousStudies();
    }, [patientId, patientLookupId, currentCaseId]);

    const handleOpenPdf = async (reportId: string) => {
        try {
            const response = await apiService.downloadReport(reportId) as DownloadReportResponse;
            if (!response?.success || !response?.data?.report || response?.data?.report?.reporting_status !== 'signed_off') {
                throw new Error('PDF is only available after sign off');
            }
            downloadReportPdf(response.data);
        } catch (error) {
            console.error('Failed to open PDF:', error);
        }
    };

    const handleLoadReport = (study: PreviousStudy) => {
        setSelectedStudy(study);
        setShowLoadModal(true);
    };

    const handleReplace = () => {
        if (selectedStudy && onLoadReport) {
            const content = selectedStudy.content_html || selectedStudy.content_plain_text || '';
            onLoadReport(content, 'replace');
        }
        setShowLoadModal(false);
        setSelectedStudy(null);
    };

    const handleAppend = () => {
        if (selectedStudy && onLoadReport) {
            const content = selectedStudy.content_html || selectedStudy.content_plain_text || '';
            onLoadReport(content, 'append');
        }
        setShowLoadModal(false);
        setSelectedStudy(null);
    };

    return (
        <div className="border border-gray-300 rounded-lg overflow-hidden bg-white mb-4 shadow-sm">
            {/* Patient Details Section */}
            <div className="bg-gray-100 px-4 py-2 border-b border-gray-300">
                <h3 className="text-sm font-semibold text-gray-900">Patient Details</h3>
            </div>
            <div className="p-4">
                <p className="text-sm leading-relaxed text-gray-800">
                    <span className="font-semibold text-gray-900">{patientName}</span>
                    {' · '}{patientId}
                    {' · '}{age} / {sex}
                </p>
                <p className="text-sm leading-relaxed text-gray-800">
                    {studyDate}
                    {' · '}{studyDescription}
                </p>
            </div>

            {/* Previous Reports Section */}
            <div className="bg-gray-100 px-4 py-2 border-t border-gray-300">
                <h3 className="text-sm font-semibold text-gray-900">Previous Reports</h3>
            </div>
            <div className="p-4">
                {loading ? (
                    <div className="flex items-center justify-center py-8">
                        <Loader2 className="w-5 h-5 animate-spin text-blue-500" />
                        <span className="ml-2 text-sm text-gray-500">Loading previous reports...</span>
                    </div>
                ) : previousStudies.length === 0 ? (
                    <p className="text-sm text-gray-500 text-center py-4">No previous reports found for this patient</p>
                ) : (
                    <div className="space-y-2">
                        {previousStudies.map((study) => (
                            <div
                                key={study._id}
                                className="flex items-center justify-between gap-2 rounded-md border border-gray-200 bg-white px-3 py-2 transition-colors hover:bg-gray-50"
                            >
                                <p className="flex-1 text-xs text-gray-700 leading-relaxed">
                                    <span className="font-semibold text-gray-900">{study.study_name || 'Unnamed Study'}</span>
                                    {' · '}{formatStudyDate(study.study_date)}
                                    {' · '}{formatStudyTime(study.study_time)}
                                </p>
                                <div className="flex shrink-0 gap-1.5">
                                    {study.is_signed_off && (
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={() => handleOpenPdf(study._id)}
                                            className="h-6 px-2 text-[11px] border-gray-300 text-gray-700 hover:bg-gray-100 hover:text-gray-900"
                                        >
                                            <Download size={11} className="mr-1" />
                                            PDF
                                        </Button>
                                    )}
                                    <Button
                                        size="sm"
                                        variant="outline"
                                        onClick={() => handleLoadReport(study)}
                                        className="h-6 px-2 text-[11px] border-gray-300 text-gray-700 hover:bg-blue-600 hover:text-white hover:border-blue-600"
                                    >
                                        <FileText size={11} className="mr-1" />
                                        Load
                                    </Button>
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>

            {/* Load Report Modal */}
            {selectedStudy && (
                <LoadReportModal
                    isOpen={showLoadModal}
                    onClose={() => {
                        setShowLoadModal(false);
                        setSelectedStudy(null);
                    }}
                    onReplace={handleReplace}
                    onAppend={handleAppend}
                    studyName={selectedStudy.study_name}
                />
            )}
        </div>
    );
}
