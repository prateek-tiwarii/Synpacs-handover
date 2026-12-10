import React, { useEffect, useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Loader2 } from "lucide-react";

// Shared export columns configuration - used across all export locations
// These columns match the standard patient data columns displayed in tables
// Column order matches the table: Patient Name, Case ID, Age, Sex, Study Date & Time,
// History Date & Time, Reporting Date & Time, Accession Number, Center, Referring Doctor,
// Image Count, Study Description, Modality, Case Type
export const EXPORT_COLUMNS = [
  { id: 'patientName', label: 'Patient Name', defaultChecked: true },
  { id: 'caseId', label: 'Case ID', defaultChecked: true },
  { id: 'age', label: 'Age', defaultChecked: true },
  { id: 'sex', label: 'Sex', defaultChecked: true },
  { id: 'studyDate', label: 'Study Date', defaultChecked: true },
  { id: 'studyTime', label: 'Study Time', defaultChecked: false },
  { id: 'historyDate', label: 'History Date & Time', defaultChecked: false },
  { id: 'reportingDate', label: 'Reporting Date & Time', defaultChecked: false },
  { id: 'accessionNumber', label: 'Accession Number', defaultChecked: false },
  { id: 'center', label: 'Center', defaultChecked: true },
  { id: 'referringDoctor', label: 'Referring Doctor', defaultChecked: false },
  { id: 'imageCount', label: 'Image Count', defaultChecked: true },
  { id: 'description', label: 'Study Description', defaultChecked: true },
  { id: 'modality', label: 'Modality', defaultChecked: true },
  { id: 'caseType', label: 'Case Type', defaultChecked: true },
  { id: 'dob', label: 'Date of Birth', defaultChecked: false },
  { id: 'status', label: 'Status', defaultChecked: false },
] as const;

// Helper to get default selected columns
export const getDefaultExportColumns = (): Record<string, boolean> => {
  return EXPORT_COLUMNS.reduce((acc, col) => {
    acc[col.id] = col.defaultChecked;
    return acc;
  }, {} as Record<string, boolean>);
};

interface ExportModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  exportType?: 'search' | 'bookmarks' | 'audit';
  bookmarkedCases?: any[];

  auditParams?: {
    startDateIso: string;
    endDateIso: string;
    modalities: string[];
  };

  onDownload?: (payload: {
    exportType: 'search' | 'bookmarks' | 'audit';
    fileFormat: string;
    selectedColumns: Record<string, boolean>;
    includeBookmarkNotes: boolean;
    bookmarkedCases?: any[];
    auditParams?: {
      startDateIso: string;
      endDateIso: string;
      modalities: string[];
    };
  }) => void | Promise<void>;
}

export const ExportModal: React.FC<ExportModalProps> = ({
  open,
  onOpenChange,
  exportType = 'search',
  bookmarkedCases = [],
  auditParams,
  onDownload,
}) => {
  const [fileFormat, setFileFormat] = useState('excel');
  const [selectedColumns, setSelectedColumns] = useState<Record<string, boolean>>(getDefaultExportColumns);
  const [includeBookmarkNotes, setIncludeBookmarkNotes] = useState(true);
  const [isExporting, setIsExporting] = useState(false);

  useEffect(() => {
    if (!open) return;

    setFileFormat('excel');
    setIncludeBookmarkNotes(true);
    setSelectedColumns(getDefaultExportColumns());
  }, [open, exportType]);

  const handleColumnToggle = (column: string) => {
    setSelectedColumns(prev => ({ ...prev, [column]: !prev[column] }));
  };

  const exportTitle =
    exportType === 'bookmarks'
      ? 'Bookmarked Cases'
      : exportType === 'audit'
        ? 'Audit'
        : 'Patient Results';

  const exportCount =
    exportType === 'bookmarks'
      ? bookmarkedCases.length
      : exportType === 'audit'
        ? 'audit filtered'
        : 'all filtered';

  const isDownloadDisabled = isExporting;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-150 max-h-[80vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            Export - {exportTitle}
          </DialogTitle>
        </DialogHeader>

        <Tabs defaultValue="format" className="w-full">
          <TabsList className="grid w-full grid-cols-2">
            <TabsTrigger value="format" className="flex-1">Format</TabsTrigger>
            <TabsTrigger value="columns" className="flex-1">Columns</TabsTrigger>
          </TabsList>

          {/* File Format Tab */}
          <TabsContent value="format" className="space-y-4 py-4">
            <div className="space-y-3">
              <h3 className="text-sm font-medium">File Format</h3>
              <RadioGroup value={fileFormat} onValueChange={setFileFormat}>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="excel" id="excel" />
                  <Label htmlFor="excel" className="cursor-pointer">.xlsx (Excel)</Label>
                </div>
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="csv" id="csv" />
                  <Label htmlFor="csv" className="cursor-pointer">.csv (CSV)</Label>
                </div>
              </RadioGroup>
            </div>
          </TabsContent>

          {/* Columns Tab */}
          <TabsContent value="columns" className="space-y-4 py-4">
            <div className="space-y-3">
              <h3 className="text-sm font-medium">Select Columns to Include</h3>
              <div className="grid grid-cols-2 gap-3 max-h-80 overflow-y-auto pr-2">
                {EXPORT_COLUMNS.map((column) => (
                  <div key={column.id} className="flex items-center space-x-2">
                    <Checkbox
                      id={column.id}
                      checked={selectedColumns[column.id] ?? false}
                      onCheckedChange={() => handleColumnToggle(column.id)}
                    />
                    <Label htmlFor={column.id} className="cursor-pointer text-sm">{column.label}</Label>
                  </div>
                ))}
              </div>
            </div>
          </TabsContent>

        </Tabs>

        <DialogFooter className="flex items-center justify-between sm:justify-between">
          <span className="text-sm text-muted-foreground">
            Exporting {exportCount} row(s)
          </span>
          <div className="flex gap-2">
            <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isExporting}>
              Cancel
            </Button>
            <Button
              disabled={isDownloadDisabled}
              onClick={async () => {
                const payload = {
                  exportType,
                  fileFormat,
                  selectedColumns,
                  includeBookmarkNotes: exportType === 'bookmarks' ? includeBookmarkNotes : false,
                  bookmarkedCases: exportType === 'bookmarks' ? bookmarkedCases : [],
                  auditParams: exportType === 'audit' ? auditParams : undefined,
                };

                if (onDownload) {
                  setIsExporting(true);
                  try {
                    await onDownload(payload);
                    onOpenChange(false);
                  } catch {
                    // Error is handled in the onDownload callback
                  } finally {
                    setIsExporting(false);
                  }
                } else {
                  console.log('Exporting...', payload);
                  onOpenChange(false);
                }
              }}
            >
              {isExporting ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                  Exporting...
                </>
              ) : (
                'Download'
              )}
            </Button>
          </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
