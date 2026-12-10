import { AlertCircle, CheckCircle2, Clock, FileEdit, Layers, Building2, ChevronDown, Stethoscope, PanelRightOpen, PanelRightClose } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import PatientTable from '@/components/dashboard/RecentPatientTable';
import DoctorAvailablity from '@/components/dashboard/DoctorAvailablity';
import { useState, useEffect, useMemo } from 'react';
import { apiService } from '@/lib/api';
import { format } from 'date-fns';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';
import { DatePicker } from '@/components/common/DatePicker';
import { cn } from '@/lib/utils';

interface HospitalStats {
  total_assigned_cases: number;
  total_unassigned_cases: number;
  total_critical_cases: number;
  total_reported_cases: number;
  total_unreported_cases: number;
  total_drafted_cases: number;
}

interface Hospital {
  _id: string;
  name: string;
}

const PERIOD_SHORTCUTS = [
  { label: '3D', days: 3 },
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

const CoordinatorDashboard = () => {
  const [statsData, setStatsData] = useState<HospitalStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Default 3 days
  const defaultRange = getDateRangeFromDays(3);
  const [dateRange, setDateRange] = useState({ from: defaultRange.start, to: defaultRange.end });
  const [activePeriod, setActivePeriod] = useState<string>('3D');

  // Doctor availability panel
  const [doctorPanelOpen, setDoctorPanelOpen] = useState(false);

  // Hospital multi-select state
  const [hospitals, setHospitals] = useState<Hospital[]>([]);
  const [hospitalOpen, setHospitalOpen] = useState(false);
  const [selectedHospitals, setSelectedHospitals] = useState<string[]>([]);

  const isAllSelected = hospitals.length > 0 && selectedHospitals.length === hospitals.length;

  // Shape hospitals for RecentPatientTable so it doesn't re-fetch the same endpoint
  const tableCenters = useMemo(
    () => hospitals.map(h => ({ id: h._id, name: h.name })),
    [hospitals]
  );

  // Fetch hospitals
  useEffect(() => {
    const fetchHospitals = async () => {
      try {
        const response = await apiService.getAllManagedHospitals() as any;
        if (response?.success && response?.data) {
          const managed: Hospital[] = response.data.map((h: any) => ({
            _id: h._id,
            name: h.hospital_name || h.name,
          }));
          setHospitals(managed);

          // Default to the hospital stored in localStorage (matches what the table queries)
          const stored = localStorage.getItem('active_hospital');
          if (stored && managed.some(h => h._id === stored)) {
            setSelectedHospitals([stored]);
          } else if (managed.length > 0) {
            setSelectedHospitals([managed[0]._id]);
            localStorage.setItem('active_hospital', managed[0]._id);
          }
        }
      } catch (err) {
        console.error('Error fetching hospitals:', err);
      }
    };
    fetchHospitals();
  }, []);

  const fetchStats = async (from: string, to: string, hospIds: string[]) => {
    try {
      setLoading(true);
      setError(null);
      const response = await apiService.getHospitalStats(from, to, hospIds);
      if (response.success && response.data) {
        setStatsData(response.data as any);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to fetch stats');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (selectedHospitals.length > 0 && dateRange.from && dateRange.to) {
      fetchStats(dateRange.from, dateRange.to, selectedHospitals);
    }
  }, [selectedHospitals, dateRange.from, dateRange.to]);

  const updateSelectedHospitals = (newSelection: string[]) => {
    setSelectedHospitals(newSelection);
    // Keep localStorage in sync — table uses this for its API calls
    if (newSelection.length === 1) {
      localStorage.setItem('active_hospital', newSelection[0]);
    } else if (newSelection.length > 1) {
      // When multiple are selected, store the first one for the table
      localStorage.setItem('active_hospital', newSelection[0]);
    }
  };

  const toggleHospital = (id: string) => {
    const newSelection = selectedHospitals.includes(id)
      ? selectedHospitals.filter(h => h !== id)
      : [...selectedHospitals, id];
    updateSelectedHospitals(newSelection);
  };

  const toggleAll = () => {
    if (isAllSelected) {
      updateSelectedHospitals([]);
    } else {
      updateSelectedHospitals(hospitals.map(h => h._id));
    }
  };

  const handlePeriodClick = (label: string, days: number) => {
    setActivePeriod(label);
    const range = getDateRangeFromDays(days);
    setDateRange({ from: range.start, to: range.end });
  };

  const handleFromDateChange = (value: string) => {
    setActivePeriod('');
    setDateRange(prev => ({ ...prev, from: value }));
  };

  const handleToDateChange = (value: string) => {
    setActivePeriod('');
    setDateRange(prev => ({ ...prev, to: value }));
  };

  // Compute total cases = unreported + drafted (the queue)
  const totalCases = loading ? null : (
    (statsData?.total_unreported_cases || 0) + (statsData?.total_drafted_cases || 0)
  );

  const getHospitalLabel = () => {
    if (selectedHospitals.length === 0) return 'Select hospitals...';
    if (isAllSelected) return 'All Hospitals';
    if (selectedHospitals.length === 1) {
      return hospitals.find(h => h._id === selectedHospitals[0])?.name || '1 selected';
    }
    return `${selectedHospitals.length} hospitals`;
  };

  const stats = [
    {
      title: 'Total Cases',
      subtitle: 'Unreported + Drafted',
      value: totalCases?.toString() || '0',
      icon: Layers,
      color: 'text-slate-700',
      bg: 'bg-slate-100',
      border: 'border-slate-200',
    },
    {
      title: 'Assigned',
      subtitle: 'Doctor assigned',
      value: statsData?.total_assigned_cases?.toString() || '0',
      icon: CheckCircle2,
      color: 'text-emerald-600',
      bg: 'bg-emerald-50',
      border: 'border-emerald-200',
    },
    {
      title: 'Unassigned',
      subtitle: 'Pending assignment',
      value: statsData?.total_unassigned_cases?.toString() || '0',
      icon: Clock,
      color: 'text-amber-600',
      bg: 'bg-amber-50',
      border: 'border-amber-200',
    },
    {
      title: 'Critical',
      subtitle: 'High priority',
      value: statsData?.total_critical_cases?.toString() || '0',
      icon: AlertCircle,
      color: 'text-red-600',
      bg: 'bg-red-50',
      border: 'border-red-200',
    },
    {
      title: 'Drafted',
      subtitle: 'Reports in draft',
      value: statsData?.total_drafted_cases?.toString() || '0',
      icon: FileEdit,
      color: 'text-violet-600',
      bg: 'bg-violet-50',
      border: 'border-violet-200',
    },
  ];

  return (
    <div className="flex flex-col gap-2 h-full min-h-0 overflow-hidden">
      {/* Header row */}
      <div className="flex items-center gap-3 justify-end">
        {/* Hospital Multi-Select */}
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
              {/* All option */}
              <label className="flex items-center gap-2 py-1.5 px-2 hover:bg-slate-50 rounded cursor-pointer">
                <Checkbox
                  checked={isAllSelected}
                  onCheckedChange={toggleAll}
                  className="h-3.5 w-3.5"
                />
                <span className="text-xs font-medium text-slate-900">All Hospitals</span>
              </label>
              <div className="h-px bg-slate-100 my-1" />
              {hospitals.map((hospital) => (
                <label key={hospital._id} className="flex items-center gap-2 py-1.5 px-2 hover:bg-slate-50 rounded cursor-pointer">
                  <Checkbox
                    checked={selectedHospitals.includes(hospital._id)}
                    onCheckedChange={() => toggleHospital(hospital._id)}
                    className="h-3.5 w-3.5"
                  />
                  <span className="text-xs text-slate-700">{hospital.name}</span>
                </label>
              ))}
            </div>
          </PopoverContent>
        </Popover>

        {/* Divider */}
        <div className="h-5 w-px bg-slate-200" />

        {/* Date Range */}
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

        {/* Period Shortcuts */}
        <div className="flex items-center gap-1">
          {PERIOD_SHORTCUTS.map(({ label, days }) => (
            <button
              key={label}
              onClick={() => handlePeriodClick(label, days)}
              className={cn(
                'px-2 py-1 rounded-md text-[11px] font-semibold transition-all duration-150',
                activePeriod === label
                  ? 'bg-slate-800 text-white shadow-sm'
                  : 'bg-white text-slate-500 hover:bg-slate-100 border border-slate-200'
              )}
            >
              {label}
            </button>
          ))}
        </div>

      </div>

      {/* Error */}
      {error && (
        <div className="bg-red-50 border border-red-200 text-red-700 px-4 py-2 rounded-lg text-xs">
          {error}
        </div>
      )}

      {/* Stats Cards */}
      <div className="grid grid-cols-5 gap-2">
        {stats.map((stat, index) => (
          <Card
            key={index}
            className={cn(
              'border shadow-sm hover:shadow-md transition-all duration-200',
              stat.border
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
                  <div className="flex flex-col gap-1.5 w-full">
                    <Skeleton className="h-7 w-12 rounded" />
                    <Skeleton className="h-2.5 w-20 rounded" />
                  </div>
                ) : (
                  <>
                    <p className="text-2xl font-bold text-slate-900 tracking-tight">{stat.value}</p>
                    <p className="text-[10px] text-slate-400">{stat.subtitle}</p>
                  </>
                )}
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {/* Main Content */}
      <div className="flex items-center justify-end">
        <button
          onClick={() => setDoctorPanelOpen((v) => !v)}
          className={cn(
            'flex items-center gap-1.5 px-2 py-1 rounded-md text-[11px] font-semibold transition-all duration-150 border',
            doctorPanelOpen
              ? 'bg-slate-800 text-white border-slate-800'
              : 'bg-white text-slate-500 hover:bg-slate-100 border-slate-200'
          )}
        >
          <Stethoscope className="h-3 w-3" />
          Doctors
          {doctorPanelOpen ? <PanelRightClose className="h-3 w-3 opacity-70" /> : <PanelRightOpen className="h-3 w-3 opacity-70" />}
        </button>
      </div>

      <div className="flex gap-2 w-full items-stretch flex-1 min-h-0 overflow-hidden">
        <div className="flex-1 min-w-0 h-full overflow-y-auto">
          <PatientTable onDateRangeChange={setDateRange} externalDateRange={dateRange} selectedHospitals={selectedHospitals} availableCenters={tableCenters} />
        </div>
        <DoctorAvailablity isOpen={doctorPanelOpen} onClose={() => setDoctorPanelOpen(false)} />
      </div>
    </div>
  );
};

export default CoordinatorDashboard;
