import { useState, useEffect, useRef } from 'react';
import { Download, FileText, FileImage, File, Trash2, Loader2, Plus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
} from '@/components/ui/dialog';
import { apiService } from '@/lib/api';
import { useAppSelector } from '@/store/hooks';
import { userHasPermission, PERMISSIONS } from '@/defaults/permissions';
import type { Patient } from '@/components/patient/PacDetailsModal';
import toast from 'react-hot-toast';

interface UploadedBy {
    _id: string;
    full_name?: string;
    email?: string;
    role?: string;
}

interface PatientDocument {
    _id: string;
    title: string;
    createdAt: string;
    signed_url?: string;
    file_url?: string;
    uploaded_by?: UploadedBy | string | null;
}

interface DocumentDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    patient: Patient | null;
}

const ACCEPTED_MIME = '.pdf,application/pdf,image/*';
const MAX_BYTES = 10 * 1024 * 1024;

const getFileIcon = (title: string) => {
    const ext = title.split('.').pop()?.toLowerCase();
    if (['jpg', 'jpeg', 'png', 'gif', 'webp', 'bmp'].includes(ext || '')) {
        return <FileImage className="w-5 h-5 text-green-500" />;
    }
    if (ext === 'pdf') {
        return <FileText className="w-5 h-5 text-red-500" />;
    }
    return <File className="w-5 h-5 text-blue-500" />;
};

const formatDate = (dateString: string) => {
    if (!dateString) return '';
    return new Date(dateString).toLocaleDateString('en-US', {
        year: 'numeric',
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
    });
};

const uploaderId = (uploaded_by: PatientDocument['uploaded_by']): string | null => {
    if (!uploaded_by) return null;
    if (typeof uploaded_by === 'string') return uploaded_by;
    return uploaded_by._id || null;
};

const uploaderName = (uploaded_by: PatientDocument['uploaded_by']): string => {
    if (!uploaded_by || typeof uploaded_by === 'string') return 'Unknown';
    return uploaded_by.full_name || uploaded_by.email || 'Unknown';
};

const DocumentDialog = ({ open, onOpenChange, patient }: DocumentDialogProps) => {
    const currentUser = useAppSelector((state) => state.auth.user);
    const canUpload = userHasPermission(currentUser, PERMISSIONS.ADD_HISTORY_UPLOAD_DOCS);

    const [documents, setDocuments] = useState<PatientDocument[]>([]);
    const [loading, setLoading] = useState(false);
    const [uploading, setUploading] = useState(false);
    const [deletingId, setDeletingId] = useState<string | null>(null);
    const fileInputRef = useRef<HTMLInputElement>(null);

    const caseId = patient?._id;

    const refresh = async () => {
        if (!caseId) return;
        setLoading(true);
        try {
            const res: any = await apiService.getCaseDocuments(caseId);
            setDocuments(res?.data || []);
        } catch (err: any) {
            console.error('Failed to load documents:', err);
            toast.error(err?.message || 'Failed to load documents');
        } finally {
            setLoading(false);
        }
    };

    useEffect(() => {
        if (open && caseId) {
            setDocuments([]);
            refresh();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, caseId]);

    const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f || !caseId) return;

        const isPdf = f.type === 'application/pdf';
        const isImage = f.type.startsWith('image/');
        if (!isPdf && !isImage) {
            toast.error('Only PDF or image files are allowed');
            return;
        }
        if (f.size > MAX_BYTES) {
            toast.error('File must be under 10MB');
            return;
        }

        setUploading(true);
        try {
            await apiService.uploadCaseDocument(caseId, f);
            toast.success('Document uploaded');
            await refresh();
        } catch (err: any) {
            toast.error(err?.message || 'Upload failed');
        } finally {
            setUploading(false);
        }
    };

    const handleDelete = async (doc: PatientDocument) => {
        if (!caseId) return;
        if (!window.confirm(`Delete "${doc.title}"?`)) return;
        setDeletingId(doc._id);
        try {
            await apiService.deleteCaseDocument(caseId, doc._id);
            toast.success('Document deleted');
            await refresh();
        } catch (err: any) {
            toast.error(err?.message || 'Delete failed');
        } finally {
            setDeletingId(null);
        }
    };

    const openUrl = (doc: PatientDocument) => {
        const url = doc.signed_url || doc.file_url;
        if (url) window.open(url, '_blank');
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-140 bg-white">
                <DialogHeader>
                    <div className="flex items-center justify-between gap-3">
                        <div className="min-w-0">
                            <DialogTitle className="text-lg font-semibold">Patient Documents</DialogTitle>
                            {patient && (
                                <DialogDescription className="truncate">
                                    {patient.name}
                                    {patient.pac_patinet_id ? ` · ${patient.pac_patinet_id}` : ''}
                                </DialogDescription>
                            )}
                        </div>
                        {canUpload && (
                            <>
                                <input
                                    ref={fileInputRef}
                                    type="file"
                                    accept={ACCEPTED_MIME}
                                    onChange={handleFileChange}
                                    className="hidden"
                                />
                                <Button
                                    size="sm"
                                    onClick={() => fileInputRef.current?.click()}
                                    disabled={uploading}
                                >
                                    {uploading ? (
                                        <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                                    ) : (
                                        <Plus className="w-4 h-4 mr-1" />
                                    )}
                                    Upload
                                </Button>
                            </>
                        )}
                    </div>
                </DialogHeader>

                <div className="py-1 max-h-96 overflow-y-auto">
                    {loading && documents.length === 0 ? (
                        <div className="flex items-center justify-center py-8 text-gray-500">
                            <Loader2 className="w-5 h-5 animate-spin" />
                        </div>
                    ) : documents.length === 0 ? (
                        <div className="flex flex-col items-center justify-center py-8 text-gray-500">
                            <FileText className="w-10 h-10 mb-2 text-gray-300" />
                            <p className="text-sm font-medium">No documents yet</p>
                            {canUpload && (
                                <p className="text-xs text-gray-400 mt-1">
                                    Click Upload to add a PDF or image
                                </p>
                            )}
                        </div>
                    ) : (
                        <div className="space-y-2">
                            {documents.map((doc) => {
                                const ownerId = uploaderId(doc.uploaded_by);
                                const isOwner = !!currentUser && ownerId === currentUser._id;
                                return (
                                    <div
                                        key={doc._id}
                                        className="flex items-center justify-between p-2.5 border border-gray-200 rounded-md hover:bg-gray-50 transition-colors"
                                    >
                                        <button
                                            onClick={() => openUrl(doc)}
                                            className="flex items-center gap-3 flex-1 min-w-0 text-left"
                                        >
                                            {getFileIcon(doc.title)}
                                            <div className="flex flex-col min-w-0">
                                                <span className="font-medium text-sm text-gray-900 truncate hover:text-blue-600">
                                                    {doc.title}
                                                </span>
                                                <span className="text-xs text-gray-400 mt-0.5 truncate">
                                                    {uploaderName(doc.uploaded_by)}
                                                    {doc.createdAt && ` · ${formatDate(doc.createdAt)}`}
                                                </span>
                                            </div>
                                        </button>
                                        <div className="flex items-center gap-1 ml-2 shrink-0">
                                            <Button
                                                variant="ghost"
                                                size="sm"
                                                onClick={() => openUrl(doc)}
                                                title="Download"
                                            >
                                                <Download className="w-4 h-4 text-gray-600" />
                                            </Button>
                                            {isOwner && (
                                                <Button
                                                    variant="ghost"
                                                    size="sm"
                                                    onClick={() => handleDelete(doc)}
                                                    disabled={deletingId === doc._id}
                                                    title="Delete (uploader only)"
                                                >
                                                    {deletingId === doc._id ? (
                                                        <Loader2 className="w-4 h-4 animate-spin text-red-500" />
                                                    ) : (
                                                        <Trash2 className="w-4 h-4 text-red-500" />
                                                    )}
                                                </Button>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
};

export default DocumentDialog;
