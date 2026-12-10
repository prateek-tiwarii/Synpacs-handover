import { useCallback, useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import {
  FileText,
  CheckCircle2,
  AlertCircle,
  FileEdit,
  Eye,
  Building2,
  ChevronDown,
  ChevronUp,
  Users,
  Activity,
  FileSpreadsheet,
  Calendar as CalendarIcon,
} from 'lucide-react';
import { createColumnHelper } from '@tanstack/react-table';

import { DataTable } from '@/components/common/DataTable';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { DatePicker } from '@/components/common/DatePicker';
import { Calendar } from '@/components/ui/calendar';
import { apiService } from '@/lib/api';
import { cn } from '@/lib/utils';
import toast from 'react-hot-toast';
import { ExportModal } from '@/components/research/ExportModal';
import { subWeeks, subMonths } from 'date-fns';

type GroupBy = 'doctor' | 'center';

interface Hospital {
  _id: string;
  name: string;
}

interface DoctorOption {
  _id: string;
  full_name: string;
  doctor_details?: { speciality?: string } | null;
}

interface PerformanceRow {
  id: string;
  name: string;
  assigned: number;
  reported: number;
  unreported: number;
  drafted: number;
  reviewed: number;
  avg_tat_minutes: number | null;
  login_ms: number;
}

interface PerformanceResponse {
  success: boolean;
  data: PerformanceRow[];
  totals: {
    assigned: number;
    reported: number;
    unreported: number;
    drafted: number;
    reviewed: number;
  };
}

const PERIOD_SHORTCUTS = [
  { label: '1D', days: 1 },
  { label: '1W', days: 7 },
  { label: '2W', days: 14 },
  { label: '1M', days: 30 },
] as const;

const formatDateStr = (date: Date) => format(date, 'yyyy-MM-dd');

const getDateRangeFromDays = (days: number) => {
  const end = new Date();
  const start = new Date();
  start.setDate(start.getDate() - days);
  return { start: formatDateStr(start), end: formatDateStr(end) };
};

const formatDuration = (ms: number): string => {
  if (!ms || ms <= 0) return '—';
  const totalMinutes = Math.floor(ms / 60_000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours === 0) return `${minutes}m`;
  return `${hours}h ${minutes.toString().padStart(2, '0')}m`;
};

const columnHelper = createColumnHelper<PerformanceRow>();

const Performance = () => {
  const [groupBy, setGroupBy] = useState<GroupBy>('doctor');

  const defaultRange = getDateRangeFromDays(7);
  const [dateRange, setDateRange] = useState({ from: defaultRange.start, to: defaultRange.end });
  const [activePeriod, setActivePeriod] = useState<string>('1W');


  // Hospital scope (multi-select, mirrors CoordinatorDashboard behaviour)
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [hospitalOpen, setHospitalOpen] = useState(false);
  const [selectedHospitals, setSelectedHospitals] = useState<string[]>([]);
  const isAllHospitalsSelected =
    hospitals.length > 0 && selectedHospitals.length === hospitals.length;

  // Doctor filter
  const [doctorOptions, setDoctorOptions] = useState<DoctorOption[]>([]);
  const [selectedDoctors, setSelectedDoctors] = useState<string[]>([]);
  const [doctorPopoverOpen, setDoctorPopoverOpen] = useState(false);

  const [rows, setRows] = useState<PerformanceRow[]>([]);
  const [totals, setTotals] = useState<PerformanceResponse['totals']>({
    assigned: 0,
    reported: 0,
    unreported: 0,
    drafted: 0,
    reviewed: 0,
  });
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Audit export state
  const [auditExportType, setAuditExportType] = useState<'doctor' | 'center'>('doctor');
  const [auditStartDate, setAuditStartDate] = useState<Date>();
  const [auditEndDate, setAuditEndDate] = useState<Date>();
  const [selectedAuditModalities, setSelectedAuditModalities] = useState<string[]>([]);
  const [modalityDropdownOpen, setModalityDropdownOpen] = useState(false);
  const [selectedAuditDoctors, setSelectedAuditDoctors] = useState<string[]>([]);
  const [auditDoctorPopoverOpen, setAuditDoctorPopoverOpen] = useState(false);
  const [isAuditCollapsed, setIsAuditCollapsed] = useState(true);
  const [isExportModalOpen, setIsExportModalOpen] = useState(false);
  const [auditExportParams, setAuditExportParams] = useState<{
    startDateIso: string;
    endDateIso: string;
    modalities: string[];
    doctorIds?: string[];
  } | null>(null);

  const AUDIT_MODALITY_OPTIONS = [
    { value: 'CT', label: 'CT' },
    { value: 'MRI', label: 'MRI' },
    { value: 'CR', label: 'CR' },
    { value: 'USG', label: 'USG' },
    { value: 'DX', label: 'DX' },
    { value: 'NM', label: 'NM' },
    { value: 'ECHO', label: 'Echo' },
  ];

  // Fetch hospitals in scope
  useEffect(() => {
    const run = async () => {
      try {
        const resp = (await apiService.getAllManagedHospitals()) as any;
        if (resp?.success && Array.isArray(resp.data)) {
          const managed: Hospital[] = resp.data.map((h: any) => ({
            _id: h._id,
            name: h.hospital_name || h.name,
          }));
          setHospitals(managed);
          const stored = localStorage.getItem('active_hospital');
          if (stored && managed.some((h) => h._id === stored)) {
            setSelectedHospitals([stored]);
          } else if (managed.length > 0) {
            setSelectedHospitals([managed[0]._id]);
          }
        }
      } catch (err) {
        console.error('Failed to load hospitals:', err);
      }
    };
    run();
  }, []);

  // Fetch doctor list for the filter (scoped to the currently-active hospital)
  useEffect(() => {
    const run = async () => {
      try {
        const resp = (await apiService.getAvailableDoctors()) as any;
        if (resp?.success && Array.isArray(resp.data)) {
          setDoctorOptions(
            resp.data.map((d: any) => ({
              _id: d._id,
              full_name: d.full_name,
              doctor_details: d.doctor_details ?? null,
            })),
          );
        }
      } catch (err) {
        console.error('Failed to load doctors:', err);
      }
    };
    if (selectedHospitals.length > 0) run();
  }, [selectedHospitals]);

  const fetchPerformance = useCallback(async () => {
    if (selectedHospitals.length === 0 || !dateRange.from || !dateRange.to) return;
    try {
      setLoading(true);
      setError(null);
      const resp = (await apiService.getPerformance({
        group_by: groupBy,
        start_date: dateRange.from,
        end_date: dateRange.to,
        active_hospitals: selectedHospitals,
        doctor_ids: groupBy === 'doctor' && selectedDoctors.length > 0 ? selectedDoctors : undefined,
      })) as PerformanceResponse;
      if (resp?.success) {
        setRows(resp.data || []);
        setTotals(resp.totals);
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to fetch performance data');
    } finally {
      setLoading(false);
    }
  }, [groupBy, dateRange.from, dateRange.to, selectedHospitals, selectedDoctors]);

  useEffect(() => {
    fetchPerformance();
  }, [fetchPerformance]);

  const handlePeriodClick = (label: string, days: number) => {
    setActivePeriod(label);
    const range = getDateRangeFromDays(days);
    setDateRange({ from: range.start, to: range.end });
  };

  const handleFromDateChange = (value: string) => {
    setActivePeriod('');
    setDateRange((prev) => ({ ...prev, from: value }));
  };

  const handleToDateChange = (value: string) => {
    setActivePeriod('');
    setDateRange((prev) => ({ ...prev, to: value }));
  };

  const toggleHospital = (id: string) => {
    setSelectedHospitals((prev) =>
      prev.includes(id) ? prev.filter((h) => h !== id) : [...prev, id],
    );
  };

  const toggleAllHospitals = () => {
    if (isAllHospitalsSelected) setSelectedHospitals([]);
    else setSelectedHospitals(hospitals.map((h) => h._id));
  };

  const toggleDoctor = (id: string) => {
    setSelectedDoctors((prev) =>
      prev.includes(id) ? prev.filter((d) => d !== id) : [...prev, id],
    );
  };

  const clearDoctors = () => setSelectedDoctors([]);

  // Audit export handlers
  const handleAuditModalityToggle = (value: string) => {
    if (value === 'all') {
      setSelectedAuditModalities(prev =>
        prev.length === AUDIT_MODALITY_OPTIONS.length ? [] : AUDIT_MODALITY_OPTIONS.map(o => o.value)
      );
      return;
    }
    setSelectedAuditModalities(prev =>
      prev.includes(value)
        ? prev.filter(m => m !== value)
        : [...prev, value]
    );
  };

  const toggleAuditDoctor = (id: string) => {
    setSelectedAuditDoctors(prev =>
      prev.includes(id) ? prev.filter(d => d !== id) : [...prev, id]
    );
  };

  const clearAuditDoctors = () => setSelectedAuditDoctors([]);

  const getAuditDoctorLabel = () => {
    if (selectedAuditDoctors.length === 0) return 'Select doctors';
    if (selectedAuditDoctors.length === 1) {
      return doctorOptions.find(d => d._id === selectedAuditDoctors[0])?.full_name || '1 selected';
    }
    return `${selectedAuditDoctors.length} doctors`;
  };

  const handleAuditExport = () => {
    if (!auditStartDate || !auditEndDate) {
      toast.error('Please select both start and end dates');
      return;
    }
    if (auditExportType === 'doctor' && selectedAuditDoctors.length === 0) {
      toast.error('Please select at least one doctor');
      return;
    }

    setAuditExportParams({
      startDateIso: auditStartDate.toISOString(),
      endDateIso: auditEndDate.toISOString(),
      modalities: selectedAuditModalities,
      doctorIds: auditExportType === 'doctor' ? selectedAuditDoctors : undefined,
    });
    setIsExportModalOpen(true);
  };

  const clearAuditFilters = () => {
    setAuditStartDate(undefined);
    setAuditEndDate(undefined);
    setSelectedAuditModalities([]);
    setSelectedAuditDoctors([]);
  };

  const getHospitalLabel = () => {
    if (selectedHospitals.length === 0) return 'Select hospitals...';
    if (isAllHospitalsSelected) return 'All Hospitals';
    if (selectedHospitals.length === 1) {
      return hospitals.find((h) => h._id === selectedHospitals[0])?.name || '1 selected';
    }
    return `${selectedHospitals.length} hospitals`;
  };

  const getDoctorLabel = () => {
    if (selectedDoctors.length === 0) return 'All doctors';
    if (selectedDoctors.length === 1) {
      return doctorOptions.find((d) => d._id === selectedDoctors[0])?.full_name || '1 selected';
    }
    return `${selectedDoctors.length} doctors`;
  };

  const statCards = [
    {
      title: 'Assigned',
      value: totals.assigned,
      icon: FileText,
      color: 'text-blue-600',
      bg: 'bg-blue-50',
      border: 'border-blue-200',
    },
    {
      title: 'Reported',
      value: totals.reported,
      icon: CheckCircle2,
      color: 'text-emerald-600',
      bg: 'bg-emerald-50',
      border: 'border-emerald-200',
    },
    {
      title: 'Unreported',
      value: totals.unreported,
      icon: AlertCircle,
      color: 'text-amber-600',
      bg: 'bg-amber-50',
      border: 'border-amber-200',
    },
    {
      title: 'Drafted',
      value: totals.drafted,
      icon: FileEdit,
      color: 'text-violet-600',
      bg: 'bg-violet-50',
      border: 'border-violet-200',
    },
    {
      title: 'Reviewed',
      value: totals.reviewed,
      icon: Eye,
      color: 'text-slate-700',
      bg: 'bg-slate-100',
      border: 'border-slate-200',
    },
  ];

  const columns = useMemo(
    () => [
      columnHelper.accessor('name', {
        header: groupBy === 'doctor' ? 'Doctor' : 'Center',
        enableSorting: true,
        cell: (info) => (
          <span className="text-xs font-medium text-slate-800">{info.getValue()}</span>
        ),
      }),
      columnHelper.accessor('login_ms', {
        header: 'Login Time',
        enableSorting: true,
        cell: (info) => (
          <span className="text-xs text-slate-600 tabular-nums">
            {formatDuration(info.getValue())}
          </span>
        ),
      }),
      columnHelper.accessor('assigned', {
        header: 'Assigned',
        enableSorting: true,
        cell: (info) => <span className="text-xs tabular-nums">{info.getValue()}</span>,
      }),
      columnHelper.accessor('reported', {
        header: 'Reported',
        enableSorting: true,
        cell: (info) => (
          <span className="text-xs tabular-nums text-emerald-700">{info.getValue()}</span>
        ),
      }),
      columnHelper.accessor('unreported', {
        header: 'Unreported',
        enableSorting: true,
        cell: (info) => (
          <span className="text-xs tabular-nums text-amber-700">{info.getValue()}</span>
        ),
      }),
      columnHelper.accessor('drafted', {
        header: 'Drafted',
        enableSorting: true,
        cell: (info) => (
          <span className="text-xs tabular-nums text-violet-700">{info.getValue()}</span>
        ),
      }),
      columnHelper.accessor('reviewed', {
        header: 'Reviewed',
        enableSorting: true,
        cell: (info) => <span className="text-xs tabular-nums">{info.getValue()}</span>,
      }),
      columnHelper.accessor('avg_tat_minutes', {
        header: 'Avg TAT',
        enableSorting: true,
        cell: (info) => {
          const v = info.getValue();
          return (
            <span className="text-xs tabular-nums text-slate-600">
              {v == null ? '—' : `${v}m`}
            </span>
          );
        },
      }),
    ],
    [groupBy],
  );

  return (
    <div className="flex flex-col gap-2 h-full min-h-0 overflow-hidden p-2">
      {/* Header row */}
      <div className="flex flex-wrap items-center gap-2 justify-end">
        {/* Group-by toggle */}
        <div className="inline-flex items-center rounded-md border border-slate-200 bg-white p-0.5">
          <button
            onClick={() => setGroupBy('doctor')}
            className={cn(
              'px-2.5 py-1 rounded text-[11px] font-semibold transition-colors',
              groupBy === 'doctor'
                ? 'bg-slate-800 text-white'
                : 'text-slate-500 hover:bg-slate-100',
            )}
          >
            Doctor
          </button>
          <button
            onClick={() => setGroupBy('center')}
            className={cn(
              'px-2.5 py-1 rounded text-[11px] font-semibold transition-colors',
              groupBy === 'center'
                ? 'bg-slate-800 text-white'
                : 'text-slate-500 hover:bg-slate-100',
            )}
          >
            Center
          </button>
        </div>

        {/* Hospital multi-select */}
        <Popover open={hospitalOpen} onOpenChange={setHospitalOpen}>
          <PopoverTrigger asChild>
            <Button
              variant="outline"
              className="w-[220px] justify-between h-8 bg-white border-slate-200 text-xs font-medium hover:bg-slate-50 shrink-0"
            >
              <div className="flex items-center gap-2 truncate">
                <Building2 className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                <span className="truncate">{getHospitalLabel()}</span>
              </div>
              <ChevronDown className="h-3 w-3 opacity-50 shrink-0" />
            </Button>
          </PopoverTrigger>
          <PopoverContent className="w-[220px] p-0" align="end">
            <div className="max-h-[240px] overflow-y-auto p-1.5">
              <label className="flex items-center gap-2 py-1.5 px-2 hover:bg-slate-50 rounded cursor-pointer">
                <Checkbox
                  checked={isAllHospitalsSelected}
                  onCheckedChange={toggleAllHospitals}
                  className="h-3.5 w-3.5"
                />
                <span className="text-xs font-medium text-slate-900">All Hospitals</span>
              </label>
              <div className="h-px bg-slate-100 my-1" />
              {hospitals.map((h) => (
                <label
                  key={h._id}
                  className="flex items-center gap-2 py-1.5 px-2 hover:bg-slate-50 rounded cursor-pointer"
                >
                  <Checkbox
                    checked={selectedHospitals.includes(h._id)}
                    onCheckedChange={() => toggleHospital(h._id)}
                    className="h-3.5 w-3.5"
                  />
                  <span className="text-xs text-slate-700">{h.name}</span>
                </label>
              ))}
            </div>
          </PopoverContent>
        </Popover>

        {/* Doctor multi-select (only when grouping by doctor) */}
        {groupBy === 'doctor' && (
          <Popover open={doctorPopoverOpen} onOpenChange={setDoctorPopoverOpen}>
            <PopoverTrigger asChild>
              <Button
                variant="outline"
                className="w-[200px] justify-between h-8 bg-white border-slate-200 text-xs font-medium hover:bg-slate-50 shrink-0"
              >
                <div className="flex items-center gap-2 truncate">
                  <Users className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                  <span className="truncate">{getDoctorLabel()}</span>
                </div>
                <ChevronDown className="h-3 w-3 opacity-50 shrink-0" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-[240px] p-0" align="end">
              <div className="flex items-center justify-between px-2 py-1.5 border-b border-slate-100">
                <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                  Filter doctors
                </span>
                {selectedDoctors.length > 0 && (
                  <button
                    onClick={clearDoctors}
                    className="text-[10px] text-slate-500 hover:text-slate-800"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="max-h-[260px] overflow-y-auto p-1.5">
                {doctorOptions.length === 0 ? (
                  <p className="text-[11px] text-slate-400 px-2 py-2">No doctors in scope</p>
                ) : (
                  doctorOptions.map((d) => (
                    <label
                      key={d._id}
                      className="flex items-start gap-2 py-1.5 px-2 hover:bg-slate-50 rounded cursor-pointer"
                    >
                      <Checkbox
                        checked={selectedDoctors.includes(d._id)}
                        onCheckedChange={() => toggleDoctor(d._id)}
                        className="mt-0.5 h-3.5 w-3.5"
                      />
                      <div className="min-w-0">
                        <p className="text-xs text-slate-800 truncate">{d.full_name}</p>
                        {d.doctor_details?.speciality && (
                          <p className="text-[10px] text-slate-400 truncate">
                            {d.doctor_details.speciality}
                          </p>
                        )}
                      </div>
                    </label>
                  ))
                )}
              </div>
            </PopoverContent>
          </Popover>
        )}

        <div className="h-5 w-px bg-slate-200" />

        {/* Date range */}
        <div className="flex items-center gap-2">
          <DatePicker
            value={dateRange.from}
            onChange={handleFromDateChange}
            className="w-[130px]"
            buttonClassName="h-8 text-xs rounded-md"
            align="end"
          />
          <span className="text-[10px] text-slate-400 font-medium">to</span>
          <DatePicker
            value={dateRange.to}
            onChange={handleToDateChange}
            className="w-[130px]"
            buttonClassName="h-8 text-xs rounded-md"
            align="end"
          />
        </div>

        {/* Period shortcuts */}
        <div className="flex items-center gap-1">
          {PERIOD_SHORTCUTS.map(({ label, days }) => (
            <button
              key={label}
              onClick={() => handlePeriodClick(label, days)}
              className={cn(
                'px-2 py-1 rounded-md text-[11px] font-semibold transition-all duration-150',
                activePeriod === label
                  ? 'bg-slate-800 text-white shadow-sm'
                  : 'bg-white text-slate-500 hover:bg-slate-100 border border-slate-200',
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-2 rounded-lg text-xs">
          {error}
        </div>
      )}

      {/* Stat cards */}
      <div className="grid grid-cols-5 gap-2">
        {statCards.map((stat) => (
          <Card
            key={stat.title}
            className={cn(
              'border shadow-sm hover:shadow-md transition-all duration-200',
              stat.border,
            )}
          >
            <CardContent className="px-3 py-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className={cn('p-1.5 rounded-md', stat.bg)}>
                    <stat.icon className={cn('h-3.5 w-3.5', stat.color)} />
                  </div>
                  <p className="text-xs font-medium text-slate-500">{stat.title}</p>
                </div>
              </div>
              <div className="flex items-baseline gap-1.5 mt-1.5">
                {loading ? (
                  <Skeleton className="h-7 w-12 rounded" />
                ) : (
                  <p className="text-2xl font-bold text-slate-900 tracking-tight">
                    {stat.value.toLocaleString()}
                  </p>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Performance table */}
      <div className="flex-1 min-h-0 overflow-hidden bg-white border border-slate-200 rounded-xl shadow-sm">
        <div className="flex items-center justify-between px-3 py-2.5 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Activity className="h-3.5 w-3.5 text-slate-500" />
            <span className="text-xs font-semibold text-slate-700">
              {groupBy === 'doctor' ? 'Doctor performance' : 'Center performance'}
            </span>
            <span className="text-[10px] text-slate-400">{rows.length} records</span>
          </div>
        </div>
        <div className="px-3 py-2 h-[calc(100%-42px)] overflow-y-auto">
          {loading ? (
            <div className="space-y-1.5 py-2">
              {Array.from({ length: 5 }).map((_, i) => (
                <Skeleton key={i} className="h-9 w-full rounded" />
              ))}
            </div>
          ) : (
            <DataTable
              data={rows}
              columns={columns}
              tableDescription={`${rows.length} ${groupBy === 'doctor' ? 'doctors' : 'centers'}`}
              rowClassName=""
              showBorder={false}
              containerClassName="flex flex-col gap-0"
              defaultPageSize={10}
              pageSizeOptions={[5, 10, 20, 50]}
            />
          )}
        </div>
      </div>

      {/* Audit Export Section */}
      <div className="flex flex-col gap-2 px-4 py-2 rounded-2xl bg-white border border-slate-200">
        <div className="flex items-center justify-between px-4 py-2 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="w-4 h-4 text-slate-600" />
            <h3 className="text-sm font-semibold text-slate-800">Audit Export</h3>
          </div>
          <button
            onClick={() => setIsAuditCollapsed(!isAuditCollapsed)}
            className="flex items-center gap-1 px-2 py-1 rounded text-xs font-medium transition-all border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
          >
            {isAuditCollapsed ? <ChevronDown className="w-3 h-3" /> : <ChevronUp className="w-3 h-3" />}
            {isAuditCollapsed ? 'Show' : 'Hide'}
          </button>
        </div>

        {!isAuditCollapsed && (
          <div className="pt-2">
            <div className="flex items-end gap-4 flex-wrap">
              {/* Audit Type Toggle */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-medium text-slate-700">Audit By</label>
                <div className="inline-flex items-center rounded-md border border-slate-200 bg-white p-0.5">
                  <button
                    onClick={() => setAuditExportType('doctor')}
                    className={cn(
                      'px-2.5 py-1.5 rounded text-xs font-semibold transition-colors',
                      auditExportType === 'doctor'
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-500 hover:bg-slate-100',
                    )}
                  >
                    Doctor
                  </button>
                  <button
                    onClick={() => setAuditExportType('center')}
                    className={cn(
                      'px-2.5 py-1.5 rounded text-xs font-semibold transition-colors',
                      auditExportType === 'center'
                        ? 'bg-slate-800 text-white'
                        : 'text-slate-500 hover:bg-slate-100',
                    )}
                  >
                    Center
                  </button>
                </div>
              </div>

              {/* Doctor Select (only when audit by doctor) */}
              {auditExportType === 'doctor' && (
                <div className="flex flex-col gap-2">
                  <label className="text-xs font-medium text-slate-700">Doctors</label>
                  <Popover open={auditDoctorPopoverOpen} onOpenChange={setAuditDoctorPopoverOpen}>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        className="w-[200px] justify-start text-left font-normal h-9 text-xs"
                      >
                        <div className="flex items-center gap-2 truncate">
                          <Users className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                          <span className="truncate">{getAuditDoctorLabel()}</span>
                        </div>
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="w-[240px] p-0" align="start">
                      <div className="flex items-center justify-between px-2 py-1.5 border-b border-slate-100">
                        <span className="text-[11px] font-semibold text-slate-500 uppercase tracking-wider">
                          Select doctors
                        </span>
                        {selectedAuditDoctors.length > 0 && (
                          <button
                            onClick={clearAuditDoctors}
                            className="text-[10px] text-slate-500 hover:text-slate-800"
                          >
                            Clear
                          </button>
                        )}
                      </div>
                      <div className="max-h-[260px] overflow-y-auto p-1.5">
                        {doctorOptions.length === 0 ? (
                          <p className="text-[11px] text-slate-400 px-2 py-2">No doctors in scope</p>
                        ) : (
                          doctorOptions.map((d) => (
                            <label
                              key={d._id}
                              className="flex items-start gap-2 py-1.5 px-2 hover:bg-slate-50 rounded cursor-pointer"
                            >
                              <Checkbox
                                checked={selectedAuditDoctors.includes(d._id)}
                                onCheckedChange={() => toggleAuditDoctor(d._id)}
                                className="mt-0.5 h-3.5 w-3.5"
                              />
                              <div className="min-w-0">
                                <p className="text-xs text-slate-800 truncate">{d.full_name}</p>
                                {d.doctor_details?.speciality && (
                                  <p className="text-[10px] text-slate-400 truncate">
                                    {d.doctor_details.speciality}
                                  </p>
                                )}
                              </div>
                            </label>
                          ))
                        )}
                      </div>
                    </PopoverContent>
                  </Popover>
                </div>
              )}

              {/* Start Date */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-medium text-slate-700">Start Date</label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      className="w-[180px] justify-start text-left font-normal h-9 text-xs"
                    >
                      <CalendarIcon className="mr-2 h-3.5 w-3.5" />
                      {auditStartDate ? format(auditStartDate, "dd MMM yyyy") : "Pick a date"}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      mode="single"
                      captionLayout="dropdown"
                      selected={auditStartDate}
                      defaultMonth={auditStartDate ?? new Date()}
                      onSelect={(value) => setAuditStartDate(value)}
                    />
                  </PopoverContent>
                </Popover>
              </div>

              {/* End Date */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-medium text-slate-700">End Date</label>
                <Popover>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      className="w-[180px] justify-start text-left font-normal h-9 text-xs"
                    >
                      <CalendarIcon className="mr-2 h-3.5 w-3.5" />
                      {auditEndDate ? format(auditEndDate, "dd MMM yyyy") : "Pick a date"}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                    <Calendar
                      mode="single"
                      captionLayout="dropdown"
                      selected={auditEndDate}
                      defaultMonth={auditEndDate ?? new Date()}
                      onSelect={(value) => setAuditEndDate(value)}
                    />
                  </PopoverContent>
                </Popover>
              </div>

              {/* Date Shortcuts */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-medium text-slate-700">Quick Select</label>
                <div className="flex gap-1">
                  {[
                    { label: '1W', weeks: 1 },
                    { label: '2W', weeks: 2 },
                    { label: '1M', months: 1 },
                    { label: '2M', months: 2 },
                  ].map((shortcut) => (
                    <button
                      key={shortcut.label}
                      onClick={() => {
                        const end = new Date();
                        let start: Date;
                        if (shortcut.weeks) {
                          start = subWeeks(end, shortcut.weeks);
                        } else if (shortcut.months) {
                          start = subMonths(end, shortcut.months);
                        } else {
                          start = new Date();
                        }
                        setAuditStartDate(start);
                        setAuditEndDate(end);
                      }}
                      className="px-2 py-1.5 text-[10px] font-medium border border-slate-300 rounded bg-white hover:bg-slate-50 transition-colors"
                    >
                      {shortcut.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Modality Multi-Select */}
              <div className="flex flex-col gap-2">
                <label className="text-xs font-medium text-slate-700">Modalities</label>
                <Popover open={modalityDropdownOpen} onOpenChange={setModalityDropdownOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      className="w-[200px] justify-start text-left font-normal h-9 text-xs"
                    >
                      {selectedAuditModalities.length > 0
                        ? `${selectedAuditModalities.length} selected`
                        : "Select modalities"}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[200px] p-2" align="start">
                    <div className="space-y-1.5">
                      <label
                        className="flex items-center gap-2 cursor-pointer hover:bg-slate-50 p-1.5 rounded text-xs font-medium"
                      >
                        <input
                          type="checkbox"
                          checked={selectedAuditModalities.length === AUDIT_MODALITY_OPTIONS.length}
                          onChange={() => handleAuditModalityToggle('all')}
                          className="w-3.5 h-3.5 rounded border-slate-300"
                        />
                        <span>All</span>
                      </label>
                      <div className="border-t border-slate-200 my-1" />
                      {AUDIT_MODALITY_OPTIONS.map((option) => (
                        <label
                          key={option.value}
                          className="flex items-center gap-2 cursor-pointer hover:bg-slate-50 p-1.5 rounded text-xs"
                        >
                          <input
                            type="checkbox"
                            checked={selectedAuditModalities.includes(option.value)}
                            onChange={() => handleAuditModalityToggle(option.value)}
                            className="w-3.5 h-3.5 rounded border-slate-300"
                          />
                          <span>{option.label}</span>
                        </label>
                      ))}
                    </div>
                  </PopoverContent>
                </Popover>
              </div>

              {/* Export Button */}
              <Button
                onClick={handleAuditExport}
                size="sm"
                className="h-9 gap-1.5"
                disabled={!auditStartDate || !auditEndDate}
              >
                <FileSpreadsheet className="w-3.5 h-3.5" />
                Export Audit
              </Button>

              {/* Clear Filters */}
              {(auditStartDate || auditEndDate || selectedAuditModalities.length > 0 || selectedAuditDoctors.length > 0) && (
                <Button
                  onClick={clearAuditFilters}
                  size="sm"
                  variant="outline"
                  className="h-9 text-xs"
                >
                  Clear
                </Button>
              )}
            </div>

            {/* Selected Summary */}
            {selectedAuditModalities.length > 0 && (
              <div className="mt-3 text-xs text-slate-600">
                <span className="font-medium">Selected modalities:</span>{' '}
                {selectedAuditModalities.map(m => AUDIT_MODALITY_OPTIONS.find(o => o.value === m)?.label).join(', ')}
              </div>
            )}
            {auditExportType === 'doctor' && selectedAuditDoctors.length > 0 && (
              <div className="mt-1 text-xs text-slate-600">
                <span className="font-medium">Selected doctors:</span>{' '}
                {selectedAuditDoctors.map(id => doctorOptions.find(d => d._id === id)?.full_name).join(', ')}
              </div>
            )}
          </div>
        )}
      </div>

      <ExportModal
        open={isExportModalOpen}
        onOpenChange={setIsExportModalOpen}
        exportType="audit"
        auditParams={auditExportParams ? {
          startDateIso: auditExportParams.startDateIso,
          endDateIso: auditExportParams.endDateIso,
          modalities: auditExportParams.modalities,
        } : undefined}
        onDownload={async (payload) => {
          try {
            const selectedColumns = Object.entries(payload.selectedColumns)
              .filter(([_, isSelected]) => isSelected)
              .map(([columnId]) => columnId);

            const apiPayload: Parameters<typeof apiService.exportData>[0] = {
              exportType: payload.exportType,
              fileFormat: payload.fileFormat as 'excel' | 'csv',
              columns: selectedColumns,
              active_hospital: localStorage.getItem('active_hospital') || undefined,
            };

            if (payload.exportType === 'audit' && payload.auditParams) {
              apiPayload.auditFilters = {
                startDate: payload.auditParams.startDateIso,
                endDate: payload.auditParams.endDateIso,
                modalities: payload.auditParams.modalities,
              };
            }

            const blob = await apiService.exportData(apiPayload);

            const fileExtension = payload.fileFormat === 'excel' ? 'xlsx' : 'csv';
            const timestamp = new Date().toISOString().split('T')[0];
            const filename = `export_audit_${timestamp}.${fileExtension}`;

            apiService.downloadBlob(blob, filename);
            toast.success('Audit export downloaded successfully');
          } catch (error) {
            console.error('Audit export failed:', error);
            toast.error(error instanceof Error ? error.message : 'Audit export failed');
          }
        }}
      />
    </div>
  );
};

export default Performance;
