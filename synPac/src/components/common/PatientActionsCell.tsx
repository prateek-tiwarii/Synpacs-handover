import { Bookmark, ClipboardCheck, Download, FileText, FolderOpen, MessageSquare, Settings, Pencil } from 'lucide-react';
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import { HoverCard, HoverCardContent, HoverCardTrigger } from '@/components/ui/hover-card';
import type { Patient, Note } from '@/components/patient/PacDetailsModal';

export interface PatientActionsCellProps {
  patient: Patient;
  onHistoryClick?: (patient: Patient) => void;
  onDocumentClick?: (patient: Patient) => void;
  onMessageClick?: (patient: Patient) => void;
  onDownloadClick?: (patient: Patient) => void;
  onViewReport?: (patient: Patient) => void;
  onBookmarkClick?: (patient: Patient) => void;
  onBookmarkNoteClick?: (patient: Patient) => void;
  showHistory?: boolean;
  showDocuments?: boolean;
  showMessages?: boolean;
  showDownload?: boolean;
  showViewReport?: boolean;
  showBookmark?: boolean;
  showBookmarkNote?: boolean;
  isBookmarked?: boolean;
  customActions?: React.ReactNode;
}

export const PatientActionsCell = ({
  patient,
  onHistoryClick,
  onDocumentClick,
  onMessageClick,
  onDownloadClick,
  onViewReport,
  onBookmarkClick,
  onBookmarkNoteClick,
  showHistory = true,
  showDocuments = true,
  showMessages = true,
  showDownload = true,
  showViewReport = false,
  showBookmark = true,
  showBookmarkNote = false,
  isBookmarked = false,
  customActions,
}: PatientActionsCellProps) => {
  const handleViewReport = () => {
    if (onViewReport) {
      onViewReport(patient);
    } else {
      const openReportInSingleWindow = (caseId: string) => {
        window.open(`${window.location.origin}/case/${caseId}/report`, `report_${caseId}`, 'width=1200,height=800,resizable=yes,scrollbars=yes');
      };
      openReportInSingleWindow(patient._id);
    }
  };

  return (
    <TooltipProvider>
      <div className="flex gap-0.5" onClick={(e) => e.stopPropagation()}>
        {showHistory && onHistoryClick && (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                className="p-0.5 hover:bg-blue-50 rounded cursor-pointer"
                onClick={() => onHistoryClick(patient)}
              >
                <ClipboardCheck className="w-3.5 h-3.5 text-blue-500" />
              </button>
            </TooltipTrigger>
            <TooltipContent>
              <p>Patient History</p>
            </TooltipContent>
          </Tooltip>
        )}

        {showDocuments && onDocumentClick && (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                className="p-0.5 hover:bg-yellow-50 rounded cursor-pointer"
                onClick={() => onDocumentClick(patient)}
              >
                <FolderOpen className="w-3.5 h-3.5 text-yellow-500" />
              </button>
            </TooltipTrigger>
            <TooltipContent>
              <p>Attached Documents</p>
            </TooltipContent>
          </Tooltip>
        )}

        {showMessages && onMessageClick && (
          <HoverCard openDelay={200} closeDelay={100}>
            <HoverCardTrigger asChild>
              <button
                className="p-0.5 hover:bg-blue-50 rounded cursor-pointer relative"
                onClick={() => onMessageClick(patient)}
              >
                <MessageSquare className="w-3.5 h-3.5 text-blue-500" />
                {patient.notes && patient.notes.length >= 1 && (
                  <span className="absolute bottom-0 right-0 w-2 h-2 bg-red-500 rounded-full border border-white" />
                )}
              </button>
            </HoverCardTrigger>
            {patient.notes && patient.notes.length >= 1 && (
              <HoverCardContent className="w-80 max-h-60 overflow-y-auto" align="start">
                <div className="space-y-3">
                  <h4 className="text-sm font-semibold text-gray-900">Notes ({patient.notes.length})</h4>
                  <div className="space-y-2">
                    {patient.notes.map((note: Note) => (
                      <div key={note._id} className="p-2.5 bg-white rounded-md border border-gray-200 shadow-sm">
                        <div className="flex items-center justify-between mb-2">
                          <span className={`px-2 py-0.5 rounded text-[10px] font-medium ${
                            note.flag_type === 'urgent' ? 'bg-red-100 text-red-700' :
                            note.flag_type === 'routine' ? 'bg-gray-100 text-gray-700' :
                            note.flag_type === 'info' ? 'bg-blue-100 text-blue-700' :
                            note.flag_type === 'warning' ? 'bg-yellow-100 text-yellow-700' :
                            note.flag_type === 'error' ? 'bg-red-100 text-red-700' :
                            'bg-gray-100 text-gray-700'
                          }`}>
                            {(note.flag_type || 'routine').toUpperCase()}
                          </span>
                        </div>
                        <p className="text-sm text-gray-700 mb-2 leading-relaxed">{note.note}</p>
                        <div className="flex items-center justify-between text-xs text-gray-500 pt-2 border-t border-gray-100">
                          <span className="font-medium">
                            {note.created_by?.full_name ||
                              (typeof note.user_id === 'object' ? note.user_id.full_name : 'Unknown User')}
                          </span>
                          <span>
                            {note.created_at
                              ? new Date(note.created_at).toLocaleDateString('en-US', {
                                month: 'short',
                                day: 'numeric',
                                year: 'numeric'
                              }) + ' at ' + new Date(note.created_at).toLocaleTimeString('en-US', {
                                hour: '2-digit',
                                minute: '2-digit'
                              })
                              : 'No Date'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </HoverCardContent>
            )}
          </HoverCard>
        )}

        {showDownload && onDownloadClick && (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                className="p-0.5 hover:bg-yellow-50 rounded cursor-pointer"
                onClick={() => onDownloadClick(patient)}
              >
                <Download className="w-3.5 h-3.5 text-yellow-500" />
              </button>
            </TooltipTrigger>
            <TooltipContent>
              <p>Download</p>
            </TooltipContent>
          </Tooltip>
        )}

        {showViewReport && (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                className="p-0.5 hover:bg-blue-50 rounded cursor-pointer"
                onClick={handleViewReport}
              >
                <FileText className="w-3.5 h-3.5 text-blue-500" />
              </button>
            </TooltipTrigger>
            <TooltipContent>
              <p>View Report</p>
            </TooltipContent>
          </Tooltip>
        )}

        {showBookmarkNote && onBookmarkNoteClick && (
          <HoverCard openDelay={200} closeDelay={100}>
            <HoverCardTrigger asChild>
              <button
                className="p-0.5 hover:bg-indigo-50 rounded cursor-pointer relative"
                onClick={() => onBookmarkNoteClick(patient)}
              >
                <Settings className="w-3.5 h-3.5 text-indigo-500" />
                {patient.bookmark_notes && patient.bookmark_notes.length >= 1 && (
                  <span className="absolute bottom-0 right-0 w-2 h-2 bg-red-500 rounded-full border border-white" />
                )}
              </button>
            </HoverCardTrigger>
            {patient.bookmark_notes && patient.bookmark_notes.length >= 1 && (
              <HoverCardContent className="w-80 max-h-60 overflow-y-auto" align="start">
                <div className="space-y-3">
                  <h4 className="text-sm font-semibold text-gray-900">Bookmark Notes ({patient.bookmark_notes.length})</h4>
                  <div className="space-y-2">
                    {patient.bookmark_notes.map((note: Note) => (
                      <div key={note._id} className="p-2.5 bg-white rounded-md border border-gray-200 shadow-sm">
                        <div className="flex items-start justify-between gap-2">
                          <p className="text-sm text-gray-700 leading-relaxed flex-1">{note.note}</p>
                          <button
                            onClick={() => onBookmarkNoteClick(patient)}
                            className="flex items-center gap-1 text-xs text-blue-600 hover:text-blue-800 hover:underline shrink-0"
                            title="Edit this note"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                        </div>
                        <div className="flex items-center justify-between text-xs text-gray-500 pt-2 border-t border-gray-100 mt-2">
                          <span className="font-medium">
                            {note.created_by?.full_name ||
                              (typeof note.user_id === 'object' ? note.user_id.full_name : 'Unknown User')}
                          </span>
                          <span>
                            {note.created_at
                               ? new Date(note.created_at).toLocaleDateString('en-US', {
                                month: 'short',
                                day: 'numeric',
                                year: 'numeric'
                              }) + ' at ' + new Date(note.created_at).toLocaleTimeString('en-US', {
                                hour: '2-digit',
                                minute: '2-digit'
                              })
                              : 'No Date'}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </HoverCardContent>
            )}
          </HoverCard>
        )}

        {showBookmark && onBookmarkClick && (
          <Tooltip>
            <TooltipTrigger asChild>
              <button
                className="p-0.5 hover:bg-yellow-50 rounded cursor-pointer"
                onClick={() => onBookmarkClick(patient)}
              >
                {isBookmarked ? (
                  <Bookmark className="w-3.5 h-3.5 text-yellow-500 fill-yellow-500" />
                ) : (
                  <Bookmark className="w-3.5 h-3.5 text-yellow-500" />
                )}
              </button>
            </TooltipTrigger>
            <TooltipContent>
              <p>{isBookmarked ? 'Remove Bookmark' : 'Save to Bookmarks'}</p>
            </TooltipContent>
          </Tooltip>
        )}

        {customActions}
      </div>
    </TooltipProvider>
  );
};

export default PatientActionsCell;
