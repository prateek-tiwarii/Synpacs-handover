import { useMemo } from 'react';
import { createColumnHelper, type ColumnDef } from '@tanstack/react-table';
import { CellWithCopy } from '@/components/common/DataTable';
import { Checkbox } from '@/components/ui/checkbox';
import type { Patient } from '@/components/patient/PacDetailsModal';
import { apiService } from '@/lib/api';
import { downloadReportPdf, type DownloadReportResponse } from '@/lib/reportPdf';
import toast from 'react-hot-toast';

/**
 * Calculate age from date of birth (YYYYMMDD format)
 */
export const calculateAge = (dob: string): string => {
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

/**
 * Format date from YYYYMMDD to DD-MM-YYYY
 */
export const formatDicomDate = (dateStr: string): string => {
  if (!dateStr || dateStr.length !== 8) return '-';
  const year = dateStr.substring(0, 4);
  const month = dateStr.substring(4, 6);
  const day = dateStr.substring(6, 8);
  return `${day}-${month}-${year}`;
};

/**
 * Format time from HHMMSS.milliseconds to HH:MM
 */
export const formatDicomTime = (timeStr: string): string => {
  if (!timeStr) return '';
  const timePart = timeStr.split('.')[0];
  if (timePart.length >= 4) {
    return `${timePart.substring(0, 2)}:${timePart.substring(2, 4)}`;
  }
  return '';
};

/**
 * Format ISO date to locale string (en-GB)
 */
export const formatIsoDate = (dateString: string | undefined): string => {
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

export interface UsePatientTableColumnsOptions {
  showSelectColumn?: boolean;
  showActionsColumn?: boolean;
  actionsCell?: (props: { row: { original: Patient } }) => React.ReactNode;
  onPatientNameClick?: (patient: Patient) => void;
  customColumns?: ColumnDef<Patient, any>[];
  columnOrder?: string[];
}

export const usePatientTableColumns = (options: UsePatientTableColumnsOptions = {}) => {
  const {
    showSelectColumn = false,
    showActionsColumn = true,
    actionsCell,
    onPatientNameClick,
    customColumns = [],
    columnOrder,
  } = options;

  const columnHelper = createColumnHelper<Patient>();

  const columns = useMemo<ColumnDef<Patient, any>[]>(() => {
    const baseColumns: ColumnDef<Patient, any>[] = [];

    // Select column
    if (showSelectColumn) {
      baseColumns.push({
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
      } as ColumnDef<Patient, any>);
    }

    // Actions column
    if (showActionsColumn && actionsCell) {
      baseColumns.push({
        id: 'actions',
        header: 'Action',
        enableHiding: false,
        enableSorting: false,
        size: 125,
        minSize: 80,
        cell: actionsCell,
      } as ColumnDef<Patient, any>);
    }

    // Patient Name column
    baseColumns.push(columnHelper.accessor('name', {
      header: 'Patient Name',
      enableSorting: true,
      size: 150,
      minSize: 30,
      cell: (info) => {
        const name = info.getValue() || '-';
        const patient = info.row.original;
        
        if (onPatientNameClick) {
          return (
            <button
              onClick={() => onPatientNameClick(patient)}
              className="text-blue-600 hover:text-blue-800 hover:underline cursor-pointer font-medium text-left"
            >
              {name}
            </button>
          );
        }

        const caseId = patient._id;
        return (
          <div className="flex items-center gap-2">
            <CellWithCopy content={name} cellId={`${info.row.id}-name`} />
            <button
              onClick={() => {
                window.open(`${window.location.origin}/case/${caseId}/viewer`, `viewer_${caseId}`, 'width=1200,height=800,resizable=yes,scrollbars=yes');
              }}
              className="text-blue-600 hover:text-blue-800 text-[10px] font-medium shrink-0"
              title="Open Viewer"
            >
              [View]
            </button>
          </div>
        );
      },
    }));

    // Case ID column
    baseColumns.push(columnHelper.display({
      id: 'case_id',
      header: 'Case ID',
      enableSorting: false,
      size: 85,
      minSize: 30,
      cell: (props) => {
        const patientId = props.row.original.pac_patinet_id || props.row.original.patient?.patient_id || '-';
        return <CellWithCopy content={patientId} cellId={`${props.row.id}-case-id`} />;
      },
    }));

    // Age column
    baseColumns.push(columnHelper.display({
      id: 'age',
      header: 'Age',
      enableSorting: false,
      size: 40,
      minSize: 20,
      cell: (props) => {
        const age = props.row.original.age || calculateAge(props.row.original.dob || '') || '-';
        return <CellWithCopy content={String(age)} cellId={`${props.row.id}-age`} />;
      },
    }));

    // Sex column
    baseColumns.push(columnHelper.display({
      id: 'sex',
      header: 'Sex',
      enableSorting: false,
      size: 40,
      minSize: 20,
      cell: (props) => {
        const sex = props.row.original.sex || props.row.original.patient?.sex || '-';
        return <CellWithCopy content={sex} cellId={`${props.row.id}-sex`} />;
      },
    }));

    // Study Date & Time column
    baseColumns.push(columnHelper.accessor(
      (row) => {
        const dateStr = row.case_date || '';
        const timeStr = row.case_time || '';
        return dateStr + (timeStr.split('.')[0] || '000000').padEnd(6, '0');
      },
      {
        id: 'study_date_time',
        header: 'Study Date & Time',
        enableSorting: true,
        size: 120,
        minSize: 30,
        cell: (props) => {
          const formattedDate = formatDicomDate(props.row.original.case_date || '');
          const formattedTime = formatDicomTime(props.row.original.case_time || '');
          return <CellWithCopy content={`${formattedDate} ${formattedTime}`.trim()} cellId={`${props.row.id}-study-dt`} />;
        },
      }
    ));

    // History Date & Time column
    baseColumns.push(columnHelper.accessor(
      (row) => row.updatedAt ? new Date(row.updatedAt).getTime() : Number.MAX_SAFE_INTEGER,
      {
        id: 'history_date_time',
        header: 'History Date & Time',
        enableSorting: true,
        size: 120,
        minSize: 30,
        cell: (props) => {
          const formatted = formatIsoDate(props.row.original.updatedAt);
          if (formatted === '-') return <span className="text-gray-400">-</span>;
          return <CellWithCopy content={formatted} cellId={`${props.row.id}-history-dt`} />;
        },
      }
    ));

    // Reporting Date & Time column
    baseColumns.push(columnHelper.accessor(
      (row) => (row as any).attached_report?.created_at 
        ? new Date((row as any).attached_report.created_at).getTime() 
        : Number.MAX_SAFE_INTEGER,
      {
        id: 'reporting_date_time',
        header: 'Reporting Date & Time',
        enableSorting: true,
        size: 120,
        minSize: 30,
        cell: (props) => {
          const attachedReport = (props.row.original as any).attached_report;
          if (!attachedReport?.created_at) return <span className="text-gray-400">-</span>;
          return <CellWithCopy content={formatIsoDate(attachedReport.created_at)} cellId={`${props.row.id}-report-dt`} />;
        },
      }
    ));

    // Accession Number column
    baseColumns.push(columnHelper.accessor('accession_number', {
      header: 'Accession Number',
      enableSorting: false,
      size: 105,
      minSize: 30,
      cell: (info) => <CellWithCopy content={info.getValue() || '-'} cellId={`${info.row.id}-accession`} />,
    }));

    // Center column
    baseColumns.push(columnHelper.display({
      id: 'center',
      header: 'Center',
      enableSorting: false,
      size: 90,
      minSize: 30,
      cell: (props) => {
        const centerName = props.row.original.hospital_name || '-';
        return <CellWithCopy content={centerName} cellId={`${props.row.id}-center`} />;
      },
    }));

    // Referring Doctor column
    baseColumns.push(columnHelper.display({
      id: 'referring_doctor',
      header: 'Referring Doctor',
      enableSorting: false,
      size: 105,
      minSize: 30,
      cell: (props) => {
        const referringDoctor = props.row.original.referring_doctor || 
          (props.row.original as any).referring_physician || '-';
        return <CellWithCopy content={referringDoctor} cellId={`${props.row.id}-ref-doc`} />;
      },
    }));

    // Image Count column
    baseColumns.push(columnHelper.display({
      id: 'image_count',
      header: 'Image Count',
      enableSorting: false,
      size: 60,
      minSize: 20,
      cell: (props) => {
        const instanceCount = props.row.original.instance_count || 0;
        return <CellWithCopy content={String(instanceCount)} cellId={`${props.row.id}-img-count`} />;
      },
    }));

    // Study Description column
    baseColumns.push(columnHelper.accessor('case_description', {
      header: 'Study Description',
      enableSorting: false,
      size: 130,
      minSize: 30,
      cell: (info) => <CellWithCopy content={info.getValue() || '-'} cellId={`${info.row.id}-desc`} />,
    }));

    // Modality column
    baseColumns.push(columnHelper.accessor('modality', {
      header: 'Modality',
      enableSorting: false,
      size: 55,
      minSize: 20,
      cell: (info) => <CellWithCopy content={info.getValue() || '-'} cellId={`${info.row.id}-modality`} />,
    }));

    // Case Type column
    baseColumns.push(columnHelper.display({
      id: 'case_type',
      header: 'Case Type',
      enableSorting: false,
      size: 70,
      minSize: 20,
      cell: (props) => {
        const caseType = props.row.original.treatment_type || '-';
        return <CellWithCopy content={caseType} cellId={`${props.row.id}-case-type`} />;
      },
    }));

    // Reported column
    baseColumns.push(columnHelper.display({
      id: 'reported',
      header: 'Reported',
      enableSorting: false,
      size: 75,
      minSize: 30,
      cell: (props) => {
        const attachedReport = (props.row.original as any).attached_report;
        const reportingStatus = (props.row.original as any).reporting_status;
        
        if (attachedReport || reportingStatus) {
          const isDraft = attachedReport?.is_draft;
          const status = reportingStatus || (isDraft ? 'drafted' : 'reported');
          
          const statusClasses: Record<string, string> = {
            drafted: 'bg-yellow-100 border-2 border-yellow-500 text-yellow-800 hover:bg-yellow-200',
            signed_off: 'bg-green-100 border-2 border-green-500 text-green-800 hover:bg-green-200',
            reported: 'bg-green-100 text-green-800 hover:bg-green-200',
            unreported: 'bg-gray-100 text-gray-600',
          };
          
          const statusLabels: Record<string, string> = {
            drafted: 'Drafted',
            signed_off: 'Signed Off',
            reported: 'Available',
            unreported: 'Unreported',
          };

          const handleReportClick = async (e: React.MouseEvent) => {
            e.stopPropagation();
            
            // For signed_off reports, open PDF directly
            if (status === 'signed_off' && attachedReport?._id) {
              try {
                const response = await apiService.downloadReport(attachedReport._id) as DownloadReportResponse;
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
            
            // For draft/reported reports, open the editor
            const openReportInSingleWindow = (caseId: string) => {
              window.open(`${window.location.origin}/case/${caseId}/report`, `report_${caseId}`, 'width=1200,height=800,resizable=yes,scrollbars=yes');
            };
            openReportInSingleWindow(props.row.original._id);
          };

          return (
            <button
              type="button"
              onClick={handleReportClick}
              className={`inline-flex items-center px-2 py-1 text-xs font-medium rounded-full transition-colors ${statusClasses[status] || statusClasses.unreported}`}
            >
              {statusLabels[status] || 'Available'}
            </button>
          );
        }
        return <span className="text-gray-400">-</span>;
      },
    }));

    // Add custom columns if provided
    if (customColumns.length > 0) {
      baseColumns.push(...customColumns);
    }

    // Reorder columns if specified
    if (columnOrder && columnOrder.length > 0) {
      const orderedColumns: ColumnDef<Patient, any>[] = [];
      const columnMap = new Map(baseColumns.map(col => [typeof col === 'object' && 'id' in col ? col.id : '', col]));
      
      columnOrder.forEach(id => {
        if (columnMap.has(id)) {
          orderedColumns.push(columnMap.get(id)!);
          columnMap.delete(id);
        }
      });
      
      // Add remaining columns not in the order
      columnMap.forEach(col => orderedColumns.push(col));
      
      return orderedColumns;
    }

    return baseColumns;
  }, [showSelectColumn, showActionsColumn, actionsCell, onPatientNameClick, customColumns, columnOrder, columnHelper]);

  return {
    columns,
    columnHelper,
  };
};

export default usePatientTableColumns;
