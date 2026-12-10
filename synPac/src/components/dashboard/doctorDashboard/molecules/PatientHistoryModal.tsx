import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { FileText, Plus, Pencil, AlertTriangle, AlertCircle, Info, X, Check, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useState, useEffect } from "react";
import { apiService } from "@/lib/api";
import { useUser } from "@/hooks/useUser";
import { userHasPermission, PERMISSIONS } from "@/defaults/permissions";
import { cn } from "@/lib/utils";
import toast from "react-hot-toast";

interface PatientNote {
    _id: string;
    note: string;
    flag_type: 'warning' | 'error' | 'info';
    created_by?: {
        _id: string;
        full_name: string;
        email: string;
        role?: string;
    };
    createdAt: string;
    updatedAt: string;
}

interface PatientHistoryModalProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    images: string[];
    patientName?: string;
    patientDocId?: string;
    hospitalId?: string;
}

const FLAG_OPTIONS: { value: PatientNote['flag_type']; label: string; icon: typeof Info; color: string; bg: string }[] = [
    { value: 'info', label: 'Info', icon: Info, color: 'text-blue-500', bg: 'bg-blue-50 border-blue-200' },
    { value: 'warning', label: 'Warning', icon: AlertTriangle, color: 'text-amber-500', bg: 'bg-amber-50 border-amber-200' },
    { value: 'error', label: 'Critical', icon: AlertCircle, color: 'text-red-500', bg: 'bg-red-50 border-red-200' },
];

const getFlagConfig = (type: string) => FLAG_OPTIONS.find(f => f.value === type) || FLAG_OPTIONS[0];

const formatDate = (dateStr: string) => {
    try {
        const d = new Date(dateStr);
        return d.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
    } catch {
        return dateStr;
    }
};

const PatientHistoryModal = ({ open, onOpenChange, images, patientName, patientDocId, hospitalId }: PatientHistoryModalProps) => {
    const { user } = useUser();
    // "Add History" capability — gated by the ADD_HISTORY_UPLOAD_DOCS permission.
    const canAddHistory = userHasPermission(user, PERMISSIONS.ADD_HISTORY_UPLOAD_DOCS);

    const [notes, setNotes] = useState<PatientNote[]>([]);
    const [loadingNotes, setLoadingNotes] = useState(false);

    // Add form
    const [showAddForm, setShowAddForm] = useState(false);
    const [newNote, setNewNote] = useState('');
    const [newFlagType, setNewFlagType] = useState<PatientNote['flag_type']>('info');
    const [submitting, setSubmitting] = useState(false);

    // Edit state
    const [editingNoteId, setEditingNoteId] = useState<string | null>(null);
    const [editText, setEditText] = useState('');
    const [editFlagType, setEditFlagType] = useState<PatientNote['flag_type']>('info');
    const [editSubmitting, setEditSubmitting] = useState(false);

    useEffect(() => {
        if (open && patientDocId) {
            fetchNotes();
        }
        if (!open) {
            setShowAddForm(false);
            setEditingNoteId(null);
            setNewNote('');
            setNewFlagType('info');
        }
    }, [open, patientDocId]);

    const fetchNotes = async () => {
        if (!patientDocId) return;
        try {
            setLoadingNotes(true);
            const res = await apiService.getPatientNotes(patientDocId) as any;
            if (res.success && res.data) {
                setNotes(res.data);
            }
        } catch (err) {
            console.error('Failed to fetch notes:', err);
        } finally {
            setLoadingNotes(false);
        }
    };

    const handleAddNote = async () => {
        if (!patientDocId || !newNote.trim()) return;
        try {
            setSubmitting(true);
            const res = await apiService.addPatientNote(patientDocId, { note: newNote.trim(), flag_type: newFlagType, hospital_id: hospitalId }) as any;
            if (res.success && res.data) {
                setNotes(prev => [...prev, res.data]);
                setNewNote('');
                setNewFlagType('info');
                setShowAddForm(false);
                toast.success('Note added');
            }
        } catch (err) {
            toast.error('Failed to add note');
        } finally {
            setSubmitting(false);
        }
    };

    const startEdit = (note: PatientNote) => {
        setEditingNoteId(note._id);
        setEditText(note.note);
        setEditFlagType(note.flag_type);
    };

    const cancelEdit = () => {
        setEditingNoteId(null);
        setEditText('');
    };

    const handleUpdateNote = async () => {
        if (!patientDocId || !editingNoteId || !editText.trim()) return;
        try {
            setEditSubmitting(true);
            const res = await apiService.updatePatientNote(patientDocId, editingNoteId, { note: editText.trim(), flag_type: editFlagType }) as any;
            if (res.success && res.data) {
                setNotes(prev => prev.map(n => n._id === editingNoteId ? res.data : n));
                setEditingNoteId(null);
                toast.success('Note updated');
            }
        } catch (err) {
            toast.error('Failed to update note');
        } finally {
            setEditSubmitting(false);
        }
    };

    const isOwnNote = (note: PatientNote) => note.created_by?._id === user?._id;

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="max-w-md max-h-[70vh] overflow-hidden flex flex-col p-3 bg-white">
                <DialogHeader className="pb-1">
                    <DialogTitle className="text-sm font-bold flex items-center gap-1.5">
                        <FileText className="w-4 h-4 text-blue-500" />
                        Patient History & Notes
                    </DialogTitle>
                    {patientName && (
                        <DialogDescription className="text-xs">
                            Records for <span className="font-semibold text-gray-900">{patientName}</span>
                        </DialogDescription>
                    )}
                </DialogHeader>

                <div className="flex-1 overflow-y-auto pr-1 space-y-3">
                    {/* DICOM History (read-only) */}
                    {images && images.length > 0 && (
                        <div>
                            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider mb-1">History</p>
                            <div className="space-y-1">
                                {images.map((entry, index) => (
                                    <div
                                        key={index}
                                        className="rounded-md border border-gray-200 bg-gray-50 px-2.5 py-1.5 text-[11px] text-gray-700"
                                    >
                                        {entry}
                                    </div>
                                ))}
                            </div>
                        </div>
                    )}

                    {/* Notes Section */}
                    <div>
                        <div className="flex items-center justify-between mb-1">
                            <p className="text-[10px] font-semibold text-slate-400 uppercase tracking-wider">Notes</p>
                            {canAddHistory && !showAddForm && (
                                <button
                                    onClick={() => setShowAddForm(true)}
                                    className="flex items-center gap-1 text-[10px] font-medium text-blue-600 hover:text-blue-700"
                                >
                                    <Plus className="w-3 h-3" />
                                    Add Note
                                </button>
                            )}
                        </div>

                        {/* Add Note Form */}
                        {showAddForm && (
                            <div className="border border-blue-200 rounded-md p-2 mb-2 bg-blue-50/30">
                                <Textarea
                                    value={newNote}
                                    onChange={(e) => setNewNote(e.target.value)}
                                    placeholder="Write a note..."
                                    className="text-xs min-h-[50px] bg-white resize-none"
                                />
                                <div className="flex items-center justify-between mt-1.5">
                                    <div className="flex items-center gap-1">
                                        {FLAG_OPTIONS.map(opt => (
                                            <button
                                                key={opt.value}
                                                onClick={() => setNewFlagType(opt.value)}
                                                className={cn(
                                                    'flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border transition-all',
                                                    newFlagType === opt.value ? opt.bg + ' ' + opt.color : 'border-slate-200 text-slate-400 bg-white'
                                                )}
                                            >
                                                <opt.icon className="w-2.5 h-2.5" />
                                                {opt.label}
                                            </button>
                                        ))}
                                    </div>
                                    <div className="flex items-center gap-1">
                                        <button onClick={() => { setShowAddForm(false); setNewNote(''); }} className="p-1 hover:bg-slate-100 rounded">
                                            <X className="w-3 h-3 text-slate-400" />
                                        </button>
                                        <Button
                                            size="sm"
                                            onClick={handleAddNote}
                                            disabled={!newNote.trim() || submitting}
                                            className="h-6 px-2 text-[10px]"
                                        >
                                            {submitting ? <Loader2 className="w-3 h-3 animate-spin" /> : 'Save'}
                                        </Button>
                                    </div>
                                </div>
                            </div>
                        )}

                        {/* Notes List */}
                        {loadingNotes ? (
                            <div className="flex items-center justify-center py-4">
                                <Loader2 className="w-4 h-4 animate-spin text-slate-400" />
                            </div>
                        ) : notes.length > 0 ? (
                            <div className="space-y-1.5">
                                {notes.map((note) => {
                                    const flagConfig = getFlagConfig(note.flag_type);
                                    const FlagIcon = flagConfig.icon;
                                    const canEdit = canAddHistory && isOwnNote(note);
                                    const isEditing = editingNoteId === note._id;

                                    return (
                                        <div
                                            key={note._id}
                                            className={cn('rounded-md border px-2.5 py-2', flagConfig.bg)}
                                        >
                                            {isEditing ? (
                                                <div>
                                                    <Textarea
                                                        value={editText}
                                                        onChange={(e) => setEditText(e.target.value)}
                                                        className="text-xs min-h-[40px] bg-white resize-none"
                                                    />
                                                    <div className="flex items-center justify-between mt-1.5">
                                                        <div className="flex items-center gap-1">
                                                            {FLAG_OPTIONS.map(opt => (
                                                                <button
                                                                    key={opt.value}
                                                                    onClick={() => setEditFlagType(opt.value)}
                                                                    className={cn(
                                                                        'flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-medium border transition-all',
                                                                        editFlagType === opt.value ? opt.bg + ' ' + opt.color : 'border-slate-200 text-slate-400 bg-white'
                                                                    )}
                                                                >
                                                                    <opt.icon className="w-2.5 h-2.5" />
                                                                    {opt.label}
                                                                </button>
                                                            ))}
                                                        </div>
                                                        <div className="flex items-center gap-1">
                                                            <button onClick={cancelEdit} className="p-1 hover:bg-slate-100 rounded">
                                                                <X className="w-3 h-3 text-slate-400" />
                                                            </button>
                                                            <button
                                                                onClick={handleUpdateNote}
                                                                disabled={!editText.trim() || editSubmitting}
                                                                className="p-1 hover:bg-green-100 rounded"
                                                            >
                                                                {editSubmitting ? <Loader2 className="w-3 h-3 animate-spin" /> : <Check className="w-3 h-3 text-green-600" />}
                                                            </button>
                                                        </div>
                                                    </div>
                                                </div>
                                            ) : (
                                                <div>
                                                    <div className="flex items-start gap-1.5">
                                                        <FlagIcon className={cn('w-3 h-3 mt-0.5 shrink-0', flagConfig.color)} />
                                                        <p className="text-[11px] text-gray-800 flex-1 leading-relaxed">{note.note}</p>
                                                        {canEdit && (
                                                            <button
                                                                onClick={() => startEdit(note)}
                                                                className="p-0.5 hover:bg-white/60 rounded shrink-0"
                                                            >
                                                                <Pencil className="w-2.5 h-2.5 text-slate-400" />
                                                            </button>
                                                        )}
                                                    </div>
                                                    <div className="flex items-center gap-2 mt-1 ml-4.5">
                                                        <span className="text-[9px] text-slate-500">
                                                            Added by <span className="font-medium text-slate-700">{note.created_by?.full_name || 'Unknown'}</span>
                                                        </span>
                                                        <span className="text-[9px] text-slate-400">
                                                            {formatDate(note.createdAt)}
                                                        </span>
                                                    </div>
                                                </div>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        ) : (
                            <div className="rounded-md border border-gray-200 bg-gray-50 px-2 py-2 text-center text-[11px] text-gray-500">
                                No notes yet{canAddHistory ? ' — click "Add Note" to create one' : ''}
                            </div>
                        )}
                    </div>
                </div>

                <div className="flex justify-end pt-2">
                    <Button variant="outline" onClick={() => onOpenChange(false)} className="px-3 h-7 text-xs">
                        Close
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
};

export default PatientHistoryModal;
