import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "@/components/ui/select";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DatePicker } from "@/components/common/DatePicker";

import { Calendar, Filter, RotateCcw, Search, SlidersHorizontal, User, ChevronDown } from "lucide-react";
import { useMemo, useState, useEffect, useRef } from "react";
import { useUser } from "@/hooks/useUser";

// Available modalities
const AVAILABLE_MODALITIES = ['ALL', 'CT', 'MRI', 'CR', 'USG', 'DX', 'NM', 'ECHO'] as const;
type ModalityKey = typeof AVAILABLE_MODALITIES[number];

export interface FilterState {
    patientName: string;
    patientId: string;
    bodyPart: string;
    startDate: string;
    endDate: string;
    status: string;
    gender: {
        M: boolean;
        F: boolean;
    };
    hospital: string;
    centers?: string[];
    studyStatus?: {
        reported: boolean;
        drafted: boolean;
        unreported: boolean;
        reviewed: boolean;
    };
    reportStatus: {
        reported: boolean;
        drafted: boolean;
        unreported: boolean;
    };
    modalities: Record<ModalityKey, boolean>;
}

interface FilterPanelProps {
    onFilterChange?: (filters: FilterState) => void;
    onFilterReset?: () => void;
    activePeriod?: string;
    setActivePeriod?: (period: string) => void;
    initialFilters?: Partial<FilterState>;
    availableCenters?: { id: string; name: string }[];
    showCenters?: boolean;
    showStudyStatus?: boolean;
    lockedStudyStatus?: 'reported' | 'drafted' | 'unreported' | 'reviewed' | null;
}

const formatDate = (date: Date) => {
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, '0');
    const day = String(date.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
};

const getStartDateFromPeriod = (period: string): string => {
    const today = new Date();
    const startDate = new Date(today);

    switch (period) {
        case '1D':
            startDate.setDate(today.getDate() - 1);
            break;
        case '2D':
            startDate.setDate(today.getDate() - 2);
            break;
        case '3D':
            startDate.setDate(today.getDate() - 3);
            break;
        case '1W':
            startDate.setDate(today.getDate() - 7);
            break;
        case '2W':
            startDate.setDate(today.getDate() - 14);
            break;
        case '1M':
            startDate.setDate(today.getDate() - 30);
            break;
        default:
            startDate.setDate(today.getDate() - 30);
    }

    return formatDate(startDate);
};

const getDefaultDateRange = () => {
    const today = new Date();
    return {
        startDate: getStartDateFromPeriod('1M'),
        endDate: formatDate(today),
    };
};

// Helper to determine which period matches the current startDate
const getPeriodFromStartDate = (startDate: string): string | null => {
    const periods = ['1D', '2D', '3D', '1W', '2W', '1M'];
    for (const period of periods) {
        if (startDate === getStartDateFromPeriod(period)) {
            return period;
        }
    }
    return null;
};

const getDefaultModalities = (): Record<ModalityKey, boolean> => ({
    ALL: true,
    CT: true,
    MRI: true,
    CR: true,
    USG: true,
    DX: true,
    NM: true,
    ECHO: true,
});

const getLockedStudyStatus = (lockedStatus: string | null | undefined) => {
    const defaultStatus = { reported: false, drafted: false, unreported: false, reviewed: false };
    if (!lockedStatus) return defaultStatus;
    return { ...defaultStatus, [lockedStatus]: true };
};

const getStudyStatusLabel = (studyStatus: { reported?: boolean; drafted?: boolean; unreported?: boolean; reviewed?: boolean }) => {
    if (!studyStatus) return 'Select';
    const selected = [];
    if (studyStatus.reported) selected.push('Reported');
    if (studyStatus.drafted) selected.push('Drafted');
    if (studyStatus.unreported) selected.push('Unreported');
    if (studyStatus.reviewed) selected.push('Reviewed');
    if (selected.length === 0) return 'Select';
    if (selected.length === 1) return selected[0];
    return `${selected.length} selected`;
};

const FilterPanel = ({
    onFilterChange,
    onFilterReset,
    activePeriod: _activePeriod = '1M',
    setActivePeriod,
    initialFilters,
    availableCenters = [],
    showCenters = false,
    showStudyStatus = false,
    lockedStudyStatus = null,
}: FilterPanelProps) => {
    const { role } = useUser();
    const isCoordinator = role === 'coordinator' || role === 'super_coordinator';
    const defaultDates = getDefaultDateRange();
    const defaultModalities = getDefaultModalities();

    const [filters, setFilters] = useState<FilterState>({
        patientName: '',
        patientId: '',
        bodyPart: '',
        startDate: defaultDates.startDate,
        endDate: defaultDates.endDate,
        status: 'all',
        gender: { M: false, F: false },
        hospital: '',
        centers: [],
        studyStatus: getLockedStudyStatus(lockedStudyStatus),
        reportStatus: { reported: false, drafted: false, unreported: false },
        modalities: defaultModalities,
        ...initialFilters,
    });


    // Sync filters when initialFilters or lockedStudyStatus changes.
    // Compare by value (not reference): parents derive initialFilters from the
    // URL via useMemo, so it gets a new reference whenever *any* query param
    // changes — including unrelated ones like `period`. Re-syncing on a
    // reference-only change would clobber the user's in-progress draft (e.g. a
    // date they just picked but haven't Applied yet). Only re-sync when the
    // committed filter values actually change.
    const lastSyncedRef = useRef<string | null>(null);
    useEffect(() => {
        const baseFilters = initialFilters || {};
        const signature = JSON.stringify([baseFilters, lockedStudyStatus]);
        if (signature === lastSyncedRef.current) return;
        lastSyncedRef.current = signature;

        const lockedStatus = getLockedStudyStatus(lockedStudyStatus);
        setFilters((prev) => ({
            ...prev,
            ...baseFilters,
            studyStatus: lockedStudyStatus ? lockedStatus : (baseFilters.studyStatus || prev.studyStatus),
        }));
    }, [initialFilters, lockedStudyStatus]);

    // Check if any filter is applied (different from default)
    const isAnyFilterApplied = useMemo(() => {
        const hasTextFilters =
            filters.patientName !== '' ||
            filters.patientId !== '' ||
            filters.bodyPart !== '';

        const hasGenderFilter = filters.gender.M || filters.gender.F;

        const hasReportStatusFilter = filters.reportStatus.reported || filters.reportStatus.drafted || filters.reportStatus.unreported;

        // Only check study status if not locked
        const hasStudyStatusFilter = !lockedStudyStatus && (
            filters.studyStatus?.reported || 
            filters.studyStatus?.drafted || 
            filters.studyStatus?.unreported || 
            filters.studyStatus?.reviewed
        );

        const hasCentersFilter = filters.centers && filters.centers.length > 0;

        // Check if any modality is unselected (ALL should be selected by default)
        const hasModalityChanges = Object.entries(filters.modalities).some(([key, value]) => {
            if (key === 'ALL') return !value;
            return !value;
        });

        // Check if date range is different from default
        const defaultDates = getDefaultDateRange();
        const hasDateChanges = filters.startDate !== defaultDates.startDate || filters.endDate !== defaultDates.endDate;

        return hasTextFilters || hasGenderFilter || hasReportStatusFilter || hasStudyStatusFilter || hasCentersFilter || hasModalityChanges || hasDateChanges;
    }, [filters, lockedStudyStatus]);

    const handleResetFilters = () => {
        const resetFilters: FilterState = {
            patientName: '',
            patientId: '',
            bodyPart: '',
            startDate: defaultDates.startDate,
            endDate: defaultDates.endDate,
            status: 'all',
            gender: { M: false, F: false },
            hospital: '',
            centers: [],
            studyStatus: getLockedStudyStatus(lockedStudyStatus),
            reportStatus: { reported: false, drafted: false, unreported: false },
            modalities: getDefaultModalities(),
        };
        setFilters(resetFilters);
        onFilterReset?.();
    };

    const handleModalityChange = (mod: ModalityKey, checked: boolean) => {
        if (mod === 'ALL') {
            const newState = AVAILABLE_MODALITIES.reduce(
                (acc, key) => ({ ...acc, [key]: checked }),
                {} as Record<ModalityKey, boolean>
            );
            setFilters({ ...filters, modalities: newState });
        } else {
            const newModalities = { ...filters.modalities, [mod]: checked };
            // Update ALL based on individual selections
            const allIndividualSelected = AVAILABLE_MODALITIES
                .filter(m => m !== 'ALL')
                .every(m => newModalities[m]);
            newModalities.ALL = allIndividualSelected;
            setFilters({ ...filters, modalities: newModalities });
        }
    };

    const handlePeriodClick = (period: string) => {
        setActivePeriod?.(period);
        const newStartDate = getStartDateFromPeriod(period);
        const newFilters = { ...filters, startDate: newStartDate };
        setFilters(newFilters);
        onFilterChange?.(newFilters);
    };

    return (
        <div className="px-4 py-3">
            <div className="flex gap-5">
                {/* Left Section - Inputs */}
                <div className="flex-1 space-y-3">
                    {/* Row 1 - All main filters */}
                    <div className="grid grid-cols-6 gap-2">
                        {/* Patient Name */}
                        <div className="space-y-1">
                            <label className="flex items-center gap-1 text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
                                <User className="w-3 h-3" />
                                Patient Name
                            </label>
                            <div className="relative">
                                <Search className="absolute left-2 top-1/2 -translate-y-1/2 w-3 h-3 text-slate-400" />
                                <Input
                                    placeholder="Search..."
                                    value={filters.patientName}
                                    onChange={(e) => setFilters({ ...filters, patientName: e.target.value })}
                                    className="pl-7 bg-white border-slate-200 h-7 text-xs rounded-md focus:ring-1 focus:ring-slate-200 focus:border-slate-400 transition-all"
                                />
                            </div>
                        </div>

                        {/* Patient ID */}
                        <div className="space-y-1">
                            <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
                                Patient ID
                            </label>
                            <Input
                                placeholder="Enter ID"
                                value={filters.patientId}
                                onChange={(e) => setFilters({ ...filters, patientId: e.target.value })}
                                className="bg-white border-slate-200 h-7 text-xs rounded-md focus:ring-1 focus:ring-slate-200 focus:border-slate-400 transition-all"
                            />
                        </div>

                        {/* Study Description */}
                        <div className="space-y-1">
                            <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
                                Study Desc.
                            </label>
                            <Input
                                placeholder="Description"
                                value={filters.bodyPart}
                                onChange={(e) => setFilters({ ...filters, bodyPart: e.target.value })}
                                className="bg-white border-slate-200 h-7 text-xs rounded-md focus:ring-1 focus:ring-slate-200 focus:border-slate-400 transition-all"
                            />
                        </div>

                        {/* Gender */}
                        <div className="space-y-1">
                            <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
                                Gender
                            </label>
                            <Select
                                value={
                                    filters.gender.M && filters.gender.F ? 'all' :
                                        filters.gender.M ? 'M' :
                                            filters.gender.F ? 'F' : 'all'
                                }
                                onValueChange={(value) => {
                                    if (value === 'all') {
                                        setFilters({ ...filters, gender: { M: false, F: false } });
                                    } else if (value === 'M') {
                                        setFilters({ ...filters, gender: { M: true, F: false } });
                                    } else if (value === 'F') {
                                        setFilters({ ...filters, gender: { M: false, F: true } });
                                    }
                                }}
                            >
                                <SelectTrigger className="bg-white border-slate-200 h-7 text-xs rounded-md focus:ring-1 focus:ring-slate-200 focus:border-slate-400 transition-all">
                                    <SelectValue placeholder="Select" />
                                </SelectTrigger>
                                <SelectContent>
                                    <SelectItem value="all">All</SelectItem>
                                    <SelectItem value="M">Male</SelectItem>
                                    <SelectItem value="F">Female</SelectItem>
                                </SelectContent>
                            </Select>
                        </div>

                        {/* Center */}
                        {showCenters && (
                            <div className="space-y-1">
                                <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
                                    Center
                                </label>
                                <Popover>
                                    <PopoverTrigger asChild>
                                        <Button
                                            variant="outline"
                                            className="w-full justify-between h-7 text-xs font-normal bg-white border-slate-200 hover:bg-slate-50 px-2"
                                        >
                                            <span className="truncate">
                                                {filters.centers && filters.centers.length > 0
                                                    ? filters.centers.length === availableCenters.length
                                                        ? 'All'
                                                        : `${filters.centers.length} selected`
                                                    : 'Select'}
                                            </span>
                                            <ChevronDown className="ml-1 h-3 w-3 shrink-0 opacity-50" />
                                        </Button>
                                    </PopoverTrigger>
                                    <PopoverContent className="w-[200px] p-0" align="start">
                                        <div className="max-h-[220px] overflow-y-auto p-2 space-y-0.5">
                                            {/* All option */}
                                            {(() => {
                                                const allChecked = filters.centers?.length === availableCenters.length && availableCenters.length > 0;
                                                return (
                                                    <label className={`flex items-center gap-2 py-1.5 px-2 rounded cursor-pointer transition-colors ${allChecked ? 'bg-slate-100' : 'hover:bg-slate-50'}`}>
                                                        <div className={`w-4 h-4 rounded-sm border-2 flex items-center justify-center transition-colors ${allChecked ? 'bg-slate-700 border-slate-700' : 'border-slate-300 bg-white'}`}>
                                                            {allChecked && (
                                                                <svg className="w-2.5 h-2.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                                                                </svg>
                                                            )}
                                                        </div>
                                                        <input type="checkbox" checked={allChecked} onChange={(e) => {
                                                            if (e.target.checked) {
                                                                setFilters({ ...filters, centers: availableCenters.map(c => c.id) });
                                                            } else {
                                                                setFilters({ ...filters, centers: [] });
                                                            }
                                                        }} className="hidden" />
                                                        <span className="text-xs font-medium text-slate-900">All</span>
                                                    </label>
                                                );
                                            })()}
                                            <div className="h-px bg-slate-100 my-0.5" />
                                            {availableCenters.map(center => {
                                                const isChecked = !!filters.centers?.includes(center.id);
                                                return (
                                                    <label key={center.id} className={`flex items-center gap-2 py-1.5 px-2 rounded cursor-pointer transition-colors ${isChecked ? 'bg-slate-100' : 'hover:bg-slate-50'}`}>
                                                        <div className={`w-4 h-4 rounded-sm border-2 flex items-center justify-center transition-colors ${isChecked ? 'bg-slate-700 border-slate-700' : 'border-slate-300 bg-white'}`}>
                                                            {isChecked && (
                                                                <svg className="w-2.5 h-2.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                                                                </svg>
                                                            )}
                                                        </div>
                                                        <input type="checkbox" checked={isChecked} onChange={(e) => {
                                                            const currentCenters = filters.centers || [];
                                                            if (e.target.checked) {
                                                                setFilters({ ...filters, centers: [...currentCenters, center.id] });
                                                            } else {
                                                                setFilters({ ...filters, centers: currentCenters.filter(c => c !== center.id) });
                                                            }
                                                        }} className="hidden" />
                                                        <span className="text-xs text-slate-700">{center.name}</span>
                                                    </label>
                                                );
                                            })}
                                        </div>
                                    </PopoverContent>
                                </Popover>
                            </div>
                        )}

                        {/* Study Status */}
                        {showStudyStatus && (
                            <div className="space-y-1">
                                <label className="text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
                                    Study Status
                                </label>
                                {lockedStudyStatus ? (
                                    <Button
                                        variant="outline"
                                        disabled
                                        className="w-full justify-between h-7 text-xs font-normal bg-slate-100 border-slate-200 text-slate-500 px-2 cursor-not-allowed"
                                    >
                                        <span className="truncate capitalize">{lockedStudyStatus}</span>
                                        <span className="text-[9px] text-slate-400">(Locked)</span>
                                    </Button>
                                ) : (
                                    <Popover>
                                        <PopoverTrigger asChild>
                                            <Button
                                                variant="outline"
                                                className="w-full justify-between h-7 text-xs font-normal bg-white border-slate-200 hover:bg-slate-50 px-2"
                                            >
                                                <span className="truncate">
                                                    {getStudyStatusLabel(filters.studyStatus!)}
                                                </span>
                                                <ChevronDown className="ml-1 h-3 w-3 shrink-0 opacity-50" />
                                            </Button>
                                        </PopoverTrigger>
                                        <PopoverContent className="w-[180px] p-0" align="start">
                                            <div className="p-2 space-y-0.5">
                                                {[
                                                    { key: 'reported', label: 'Reported' },
                                                    { key: 'drafted', label: 'Drafted' },
                                                    { key: 'unreported', label: 'Unreported' },
                                                    { key: 'reviewed', label: 'Reviewed' }
                                                ].filter(({ key }) => !(isCoordinator && key === 'reported')).map(({ key, label }) => {
                                                    const isChecked = !!filters.studyStatus?.[key as keyof typeof filters.studyStatus];
                                                    return (
                                                        <label 
                                                            key={key} 
                                                            className={`flex items-center gap-2 py-1.5 px-2 rounded cursor-pointer transition-colors ${
                                                                isChecked ? 'bg-slate-100' : 'hover:bg-slate-50'
                                                            }`}
                                                        >
                                                            <div className={`w-4 h-4 rounded-sm border-2 flex items-center justify-center transition-colors ${
                                                                isChecked ? 'bg-slate-700 border-slate-700' : 'border-slate-300 bg-white'
                                                            }`}>
                                                                {isChecked && (
                                                                    <svg className="w-2.5 h-2.5 text-white" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" />
                                                                    </svg>
                                                                )}
                                                            </div>
                                                            <input
                                                                type="checkbox"
                                                                checked={isChecked}
                                                                onChange={(e) => {
                                                                    setFilters({
                                                                        ...filters,
                                                                        studyStatus: {
                                                                            ...(filters.studyStatus ?? {
                                                                                reported: false,
                                                                                drafted: false,
                                                                                unreported: false,
                                                                                reviewed: false,
                                                                            }),
                                                                            [key]: e.target.checked
                                                                        }
                                                                    });
                                                                }}
                                                                className="hidden"
                                                            />
                                                            <span className="text-xs text-slate-700">{label}</span>
                                                        </label>
                                                    );
                                                })}
                                            </div>
                                        </PopoverContent>
                                    </Popover>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Row 2 - Date Range & Buttons */}
                    <div className="flex justify-between items-end">
                        <div className="flex gap-2">
                            {/* From Date */}
                            <div className="space-y-1">
                                <label className="flex items-center gap-1 text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
                                    <Calendar className="w-3 h-3" />
                                    From Date
                                </label>
                                <DatePicker
                                    value={filters.startDate}
                                    onChange={(v) => {
                                        setActivePeriod?.('');
                                        setFilters({ ...filters, startDate: v });
                                    }}
                                    className="w-[140px]"
                                    buttonClassName="h-7 text-xs rounded-md"
                                />
                            </div>

                            {/* To Date */}
                            <div className="space-y-1">
                                <label className="flex items-center gap-1 text-[10px] font-semibold text-slate-500 uppercase tracking-wide">
                                    <Calendar className="w-3 h-3" />
                                    To Date
                                </label>
                                <DatePicker
                                    value={filters.endDate}
                                    onChange={(v) => {
                                        setActivePeriod?.('');
                                        setFilters({ ...filters, endDate: v });
                                    }}
                                    className="w-[140px]"
                                    buttonClassName="h-7 text-xs rounded-md"
                                />
                            </div>

                            {/* Quick Period Buttons */}
                            <div className="flex items-end pb-0.5">
                                <div className="flex gap-1">
                                    {['1D', '2D', '3D', '1W', '2W', '1M'].map((period) => {
                                        const calculatedPeriod = getPeriodFromStartDate(filters.startDate);
                                        const isActive = calculatedPeriod === period;
                                        return (
                                            <button
                                                key={period}
                                                onClick={() => handlePeriodClick(period)}
                                                className={`
                                                    px-1.5 py-0.5 rounded text-[9px] font-bold transition-all duration-200
                                                    ${isActive
                                                        ? 'bg-slate-700 text-white shadow-sm'
                                                        : 'bg-white text-slate-500 hover:bg-slate-100 border border-slate-200'
                                                    }
                                                `}
                                            >
                                                {period}
                                            </button>
                                        );
                                    })}
                                </div>
                            </div>
                        </div>

                        {/* Apply & Reset Buttons */}
                        <div className="flex gap-1.5">
                            <Button
                                onClick={() => onFilterChange?.(filters)}
                                disabled={!isAnyFilterApplied}
                                className="bg-slate-800 hover:bg-slate-900 disabled:bg-slate-400 text-white h-7 text-xs font-semibold rounded-md shadow-sm hover:shadow transition-all duration-200 px-4"
                            >
                                <Filter className="w-3 h-3 mr-1" />
                                Apply
                            </Button>
                            <Button
                                onClick={handleResetFilters}
                                variant="outline"
                                className="h-7 text-xs font-semibold rounded-md border border-slate-200 text-slate-600 hover:bg-slate-100 hover:border-slate-300 transition-all duration-200 px-4"
                            >
                                <RotateCcw className="w-3 h-3 mr-1" />
                                Reset
                            </Button>
                        </div>
                    </div>
                </div>

                {/* Right Section - Modality */}
                <div className="w-[280px] border-l border-slate-200 pl-4">
                    <label className="flex items-center gap-1 text-[10px] font-semibold text-slate-500 uppercase tracking-wide mb-1.5">
                        <SlidersHorizontal className="w-3 h-3" />
                        Modality
                    </label>
                    <div className="grid grid-cols-4 gap-1">
                        {AVAILABLE_MODALITIES.map((mod) => (
                            <label
                                key={mod}
                                className={`
                                    flex items-center justify-center px-1 py-1 rounded cursor-pointer transition-all duration-200 border text-[10px] font-bold
                                    ${filters.modalities[mod]
                                        ? 'bg-slate-700 border-slate-700 text-white'
                                        : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300 hover:bg-slate-50'
                                    }
                                `}
                            >
                                <Checkbox
                                    checked={filters.modalities[mod]}
                                    onCheckedChange={(checked) => handleModalityChange(mod, checked as boolean)}
                                    className="hidden"
                                />
                                <span>{mod}</span>
                            </label>
                        ))}
                    </div>
                </div>
            </div>
        </div>
    );
};

export default FilterPanel;
