import { useState, useMemo, useEffect } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { X, Plus, Clock, ChevronDown, Edit2, Trash2, Zap, Power, AlertCircle, Check, Loader2 } from 'lucide-react';
import { apiService } from '@/lib/api';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { DatePicker } from '@/components/common/DatePicker';
import { Checkbox } from '@/components/ui/checkbox';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from '@/components/ui/command';
import { cn } from '@/lib/utils';

type Option = { id: number | string; name: string; code?: string };

type Doctor = { id: string; name: string; hospitalId: string };

const MOCK_DATA = {
  modalities: [
    { id: 'ALL', name: 'ALL' },
    { id: 'CT', name: 'CT' },
    { id: 'MRI', name: 'MRI' },
    { id: 'CR', name: 'CR' },
    { id: 'USG', name: 'USG' },
    { id: 'DX', name: 'DX' },
    { id: 'NM', name: 'NM' },
    { id: 'ECHO', name: 'ECHO' }
  ] as Option[],
  priorities: [
    { id: 'Routine', name: 'Routine' },
    { id: 'Critical', name: 'Critical' }
  ] as Option[],
  caseTypes: [
    { id: 'Brain', name: 'Brain' },
    { id: 'Head', name: 'Head' },
    { id: 'Spine', name: 'Spine' },
    { id: 'Abdomen', name: 'Abdomen' },
    { id: 'Chest', name: 'Chest' }
  ] as Option[],
  caseDescriptions: [
    { id: 'CT Brain Plain', caseTypeId: 'Brain', name: 'CT Brain Plain' },
    { id: 'MRI Brain', caseTypeId: 'Brain', name: 'MRI Brain' },
    { id: 'Brain Angiography', caseTypeId: 'Brain', name: 'Brain Angiography' },
    { id: 'CT Head', caseTypeId: 'Head', name: 'CT Head' },
    { id: 'MRI Head', caseTypeId: 'Head', name: 'MRI Head' },
    { id: 'MRI Spine', caseTypeId: 'Spine', name: 'MRI Spine' },
    { id: 'CT Spine', caseTypeId: 'Spine', name: 'CT Spine' },
    { id: 'USG Abdomen', caseTypeId: 'Abdomen', name: 'USG Abdomen' },
    { id: 'CECT Abdomen', caseTypeId: 'Abdomen', name: 'CECT Abdomen' },
    { id: 'MRI Abdomen', caseTypeId: 'Abdomen', name: 'MRI Abdomen' },
    { id: 'Chest X-Ray', caseTypeId: 'Chest', name: 'Chest X-Ray' },
    { id: 'HRCT Chest', caseTypeId: 'Chest', name: 'HRCT Chest' },
    { id: 'CECT Thorax', caseTypeId: 'Chest', name: 'CECT Thorax' }
  ] as (Option & { caseTypeId: string })[]
};

type MultiSelectProps = {
  label: string;
  placeholder?: string;
  items: Option[];
  selected: (number | string)[];
  onChange: (v: (number | string)[]) => void;
  onAddNew?: (name: string) => void;
  addNewPlaceholder?: string;
  emptyMessage?: string;
  disabled?: boolean;
};

function MultiSelectDropdown({
  label, placeholder = 'Select...', items, selected, onChange,
  onAddNew, addNewPlaceholder, emptyMessage, disabled
}: MultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');

  const toggle = (id: number | string) => {
    onChange(selected.includes(id) ? selected.filter(x => x !== id) : [...selected, id]);
  };

  const clear = () => onChange([]);

  const handleAdd = () => {
    const v = search.trim();
    if (!v || !onAddNew) return;
    const exists = items.some(i => i.name.toLowerCase() === v.toLowerCase());
    if (exists) return;
    onAddNew(v);
    setSearch('');
  };

  const summary = selected.length === 0
    ? placeholder
    : selected.length <= 2
      ? items.filter(i => selected.includes(i.id)).map(i => i.name).join(', ')
      : `${selected.length} selected`;

  return (
    <div className="space-y-1.5">
      <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">{label}</label>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            className={cn(
              "flex w-full items-center justify-between gap-2 rounded-md border border-gray-300 bg-white px-3 h-9 text-xs text-left transition-colors",
              "hover:border-gray-400 focus:outline-none focus:ring-2 focus:ring-gray-900/10",
              disabled && "opacity-50 cursor-not-allowed",
              selected.length === 0 && "text-gray-400"
            )}
          >
            <span className="truncate">{summary}</span>
            <div className="flex items-center gap-1 shrink-0">
              {selected.length > 0 && (
                <Badge variant="secondary" className="h-4 px-1.5 text-[10px] font-medium bg-gray-900! text-white!">
                  {selected.length}
                </Badge>
              )}
              <ChevronDown className="h-3.5 w-3.5 text-gray-400" />
            </div>
          </button>
        </PopoverTrigger>
        <PopoverContent className="p-0 w-64" align="start">
          <Command shouldFilter={true}>
            <CommandInput
              placeholder={`Search ${label.toLowerCase()}...`}
              value={search}
              onValueChange={setSearch}
              className="h-9 text-xs"
            />
            <CommandList>
              <CommandEmpty>
                <div className="py-3 text-center text-xs text-gray-500">
                  {emptyMessage || 'No results.'}
                  {onAddNew && search.trim() && (
                    <button
                      onClick={handleAdd}
                      className="block mx-auto mt-2 text-blue-600 hover:text-blue-800 font-medium"
                    >
                      + Add "{search.trim()}"
                    </button>
                  )}
                </div>
              </CommandEmpty>
              <CommandGroup>
                {items.map(item => {
                  const isSelected = selected.includes(item.id);
                  return (
                    <CommandItem
                      key={item.id}
                      value={item.name}
                      onSelect={() => toggle(item.id)}
                      className="text-xs cursor-pointer"
                    >
                      <div className={cn(
                        "flex h-3.5 w-3.5 items-center justify-center rounded-none border mr-2",
                        isSelected ? "bg-gray-900 border-gray-900 text-white" : "border-gray-300 bg-white"
                      )}>
                        {isSelected && <Check className="h-2.5 w-2.5" />}
                      </div>
                      <span className="flex-1">{item.name}</span>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
            <div className="flex items-center justify-between border-t px-2 py-1.5 gap-2">
              <span className="text-[10px] text-gray-400">{selected.length}/{items.length}</span>
              <div className="flex items-center gap-1">
                {onAddNew && (
                  <button
                    onClick={handleAdd}
                    disabled={!search.trim()}
                    className="text-[10px] text-blue-600 hover:text-blue-800 font-medium px-2 py-0.5 rounded hover:bg-blue-50 disabled:opacity-40 disabled:hover:bg-transparent"
                    title={addNewPlaceholder}
                  >
                    + Add
                  </button>
                )}
                {selected.length > 0 && (
                  <button
                    onClick={clear}
                    className="text-[10px] text-gray-500 hover:text-gray-700 font-medium px-2 py-0.5 rounded hover:bg-gray-100"
                  >
                    Clear
                  </button>
                )}
                <button
                  onClick={() => setOpen(false)}
                  className="text-[10px] text-gray-700 hover:text-gray-900 font-medium px-2 py-0.5 rounded hover:bg-gray-100"
                >
                  Done
                </button>
              </div>
            </div>
          </Command>
        </PopoverContent>
      </Popover>
    </div>
  );
}

type RuleFormProps = {
  rule: any;
  onClose: () => void;
  onSave: (payload: any, existing?: any) => Promise<void>;
  centers: Option[];
  centersLoading: boolean;
  centersError: string | null;
};

const idOf = (v: any): string => {
  if (!v) return '';
  if (typeof v === 'string') return v;
  if (typeof v === 'object' && v._id) return String(v._id);
  return String(v);
};

const RuleForm = ({ rule, onClose, onSave, centers, centersLoading, centersError }: RuleFormProps) => {
  const [ruleName, setRuleName] = useState(rule?.rule_name || '');
  const [isActive, setIsActive] = useState<'Yes' | 'No'>(rule?.is_active === false ? 'No' : 'Yes');

  const [selectedCenters, setSelectedCenters] = useState<(number | string)[]>(
    Array.isArray(rule?.center_ids) ? rule.center_ids.map(idOf).filter(Boolean) : []
  );
  const [selectedModalities, setSelectedModalities] = useState<(number | string)[]>(rule?.modalities || []);
  const [selectedPriorities, setSelectedPriorities] = useState<(number | string)[]>(rule?.priorities || []);
  const [selectedCaseTypes, setSelectedCaseTypes] = useState<(number | string)[]>(rule?.case_types || []);
  const [selectedCaseDescs, setSelectedCaseDescs] = useState<(number | string)[]>(rule?.case_descriptions || []);

  const [startDate, setStartDate] = useState(rule?.schedule?.start_date ? String(rule.schedule.start_date).slice(0, 10) : '');
  const [endDate, setEndDate] = useState(rule?.schedule?.end_date ? String(rule.schedule.end_date).slice(0, 10) : '');
  const [startTime, setStartTime] = useState(rule?.schedule?.start_time || '');
  const [endTime, setEndTime] = useState(rule?.schedule?.end_time || '');
  const [allTime, setAllTime] = useState<boolean>(!!rule?.schedule?.all_time);

  const [selectedDoctor, setSelectedDoctor] = useState<string>(idOf(rule?.assignment?.doctor_id));
  const [caseMode, setCaseMode] = useState<'count' | 'any' | 'all'>(rule?.assignment?.case_mode || 'count');
  const [caseCount, setCaseCount] = useState<string>(
    rule?.assignment?.case_count != null ? String(rule.assignment.case_count) : ''
  );

  const [caseTypes, setCaseTypes] = useState(() => {
    const base = [...MOCK_DATA.caseTypes];
    const existing = new Set(base.map(t => t.name.toLowerCase()));
    for (const name of (rule?.case_types || [])) {
      if (typeof name === 'string' && !existing.has(name.toLowerCase())) {
        base.push({ id: name, name });
        existing.add(name.toLowerCase());
      }
    }
    return base;
  });
  const [caseDescriptions, setCaseDescriptions] = useState(() => {
    const base = [...MOCK_DATA.caseDescriptions];
    const existing = new Set(base.map(d => d.name.toLowerCase()));
    const types: string[] = rule?.case_types || [];
    const parent = types[0] || (base[0]?.caseTypeId as string) || '';
    for (const name of (rule?.case_descriptions || [])) {
      if (typeof name === 'string' && !existing.has(name.toLowerCase())) {
        base.push({ id: name, caseTypeId: parent, name });
        existing.add(name.toLowerCase());
      }
    }
    return base;
  });

  const [doctorsByCenter, setDoctorsByCenter] = useState<Record<string, Doctor[]>>({});
  const [doctorsLoading, setDoctorsLoading] = useState(false);
  const [doctorsError, setDoctorsError] = useState<string | null>(null);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  useEffect(() => {
    const missing = selectedCenters
      .map(String)
      .filter(id => !(id in doctorsByCenter));
    if (missing.length === 0) return;

    let cancelled = false;
    (async () => {
      setDoctorsLoading(true);
      setDoctorsError(null);
      try {
        const results = await Promise.all(
          missing.map(async (hospitalId) => {
            const res: any = await apiService.getDoctorsByHospital(hospitalId);
            const list: Doctor[] = (res?.success && Array.isArray(res.data))
              ? res.data.map((d: any) => ({
                  id: String(d._id),
                  name: d.full_name || d.email || 'Unnamed doctor',
                  hospitalId,
                }))
              : [];
            return [hospitalId, list] as const;
          })
        );
        if (cancelled) return;
        setDoctorsByCenter(prev => {
          const next = { ...prev };
          for (const [hid, list] of results) next[hid] = list;
          return next;
        });
      } catch (err) {
        if (!cancelled) setDoctorsError('Failed to load doctors for the selected centers');
        console.error('Failed to fetch doctors:', err);
      } finally {
        if (!cancelled) setDoctorsLoading(false);
      }
    })();

    return () => { cancelled = true; };
  }, [selectedCenters, doctorsByCenter]);

  const availableDescriptions = useMemo(() => {
    if (selectedCaseTypes.length === 0) return caseDescriptions;
    return caseDescriptions.filter(d => selectedCaseTypes.includes(d.caseTypeId));
  }, [selectedCaseTypes, caseDescriptions]);

  const availableDoctors = useMemo(() => {
    if (selectedCenters.length === 0) return [];
    const seen = new Set<string>();
    const list: Doctor[] = [];
    for (const cid of selectedCenters) {
      const key = String(cid);
      for (const d of (doctorsByCenter[key] || [])) {
        if (!seen.has(d.id)) {
          seen.add(d.id);
          list.push(d);
        }
      }
    }
    return list;
  }, [selectedCenters, doctorsByCenter]);

  const handleCentersChange = (v: (number | string)[]) => {
    setSelectedCenters(v);
    if (selectedDoctor) {
      const keys = v.map(String);
      const stillValid = keys.some(k =>
        (doctorsByCenter[k] || []).some(d => d.id === selectedDoctor)
      );
      if (!stillValid) setSelectedDoctor('');
    }
  };

  const handleAddCaseType = (name: string) => {
    if (caseTypes.some(t => t.name.toLowerCase() === name.toLowerCase())) return;
    setCaseTypes([...caseTypes, { id: name, name }]);
  };

  const handleAddCaseDesc = (name: string) => {
    const parent = selectedCaseTypes[0];
    if (!parent) return;
    if (caseDescriptions.some(d => d.name.toLowerCase() === name.toLowerCase() && d.caseTypeId === parent)) return;
    setCaseDescriptions([...caseDescriptions, { id: name, caseTypeId: String(parent), name }]);
  };

  const validate = (): string | null => {
    if (!ruleName.trim()) return 'Rule name is required';
    if (selectedCenters.length === 0) return 'Select at least one center';
    if (!selectedDoctor) return 'Select a doctor';
    if (caseMode === 'count') {
      const n = Number(caseCount);
      if (!Number.isFinite(n) || n <= 0) return 'Enter a positive case count';
    }
    return null;
  };

  const handleSave = async () => {
    const err = validate();
    if (err) {
      setSaveError(err);
      return;
    }
    setSaveError(null);

    const payload = {
      rule_name: ruleName.trim(),
      is_active: isActive === 'Yes',
      center_ids: selectedCenters.map(String),
      modalities: selectedModalities.map(String),
      priorities: selectedPriorities.map(String),
      case_types: selectedCaseTypes.map(String),
      case_descriptions: selectedCaseDescs.map(String),
      schedule: {
        start_date: startDate || null,
        end_date: endDate || null,
        start_time: allTime ? null : (startTime || null),
        end_time: allTime ? null : (endTime || null),
        all_time: !!allTime,
      },
      assignment: {
        doctor_id: selectedDoctor,
        case_mode: caseMode,
        case_count: caseMode === 'count' ? Number(caseCount) : null,
      },
    };

    try {
      setSaving(true);
      await onSave(payload, rule);
      onClose();
    } catch (e: any) {
      setSaveError(e?.message || 'Failed to save rule');
    } finally {
      setSaving(false);
    }
  };

  const hasConditions = selectedCenters.length > 0 || selectedModalities.length > 0 ||
    selectedPriorities.length > 0 || selectedCaseTypes.length > 0;
  const hasAssignment = selectedDoctor && (caseMode !== 'count' || caseCount);

  return (
    <Card className="shadow-sm border mb-4 overflow-visible">
      <CardHeader className="bg-gray-900 text-white! py-3 px-5 border-b">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <Zap className="h-4 w-4 text-blue-400" />
            <CardTitle className="text-sm font-semibold tracking-tight">
              {rule ? 'Edit Rule' : 'New Automation Rule'}
            </CardTitle>
          </div>
          <Button
            variant="ghost"
            size="sm"
            onClick={onClose}
            className="text-gray-400! hover:text-white! hover:bg-gray-800! h-7 w-7 p-0 rounded-md"
          >
            <X className="h-4 w-4" />
          </Button>
        </div>
      </CardHeader>

      <CardContent className="p-5 space-y-5">
        {/* Row 1: Rule Name + Status */}
        <div className="grid grid-cols-[1fr_140px] gap-4">
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Rule Name</label>
            <Input
              placeholder="e.g. Critical CT Chest from City Hospital"
              value={ruleName}
              onChange={(e) => setRuleName(e.target.value)}
              className="h-9 text-sm"
            />
          </div>
          <div className="space-y-1.5">
            <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Status</label>
            <Select value={isActive} onValueChange={(v) => setIsActive(v as 'Yes' | 'No')}>
              <SelectTrigger className="h-9 bg-white! text-gray-900! text-sm">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="Yes">Active</SelectItem>
                <SelectItem value="No">Inactive</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Conditions */}
        <div>
          <div className="flex items-center gap-2 mb-3">
            <div className="h-px flex-1 bg-gray-200" />
            <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-widest">Conditions</span>
            <div className="h-px flex-1 bg-gray-200" />
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-3 gap-4">
            <div>
              <MultiSelectDropdown
                label="Centers"
                placeholder={
                  centersLoading ? 'Loading centers...' :
                  centersError ? 'Failed to load centers' :
                  centers.length === 0 ? 'No centers available' :
                  'Select center(s)'
                }
                items={centers}
                selected={selectedCenters}
                onChange={handleCentersChange}
                disabled={centersLoading || !!centersError || centers.length === 0}
                emptyMessage={centersError || 'No centers.'}
              />
              {centersError && (
                <p className="flex items-center gap-1 text-[11px] text-red-600 mt-1">
                  <AlertCircle className="h-3 w-3" />
                  {centersError}
                </p>
              )}
            </div>
            <MultiSelectDropdown
              label="Modalities"
              placeholder="Any modality"
              items={MOCK_DATA.modalities}
              selected={selectedModalities}
              onChange={setSelectedModalities}
            />
            <MultiSelectDropdown
              label="Priority"
              placeholder="Any priority"
              items={MOCK_DATA.priorities}
              selected={selectedPriorities}
              onChange={setSelectedPriorities}
            />
            <MultiSelectDropdown
              label="Case Types"
              placeholder="Any case type"
              items={caseTypes}
              selected={selectedCaseTypes}
              onChange={(v) => {
                setSelectedCaseTypes(v);
                setSelectedCaseDescs(prev =>
                  prev.filter(id => {
                    const d = caseDescriptions.find(x => x.id === id);
                    return d && v.includes(d.caseTypeId);
                  })
                );
              }}
              onAddNew={handleAddCaseType}
              addNewPlaceholder="Add case type"
            />
            <MultiSelectDropdown
              label="Case Descriptions"
              placeholder={selectedCaseTypes.length === 0 ? 'Select case type first' : 'Any description'}
              items={availableDescriptions}
              selected={selectedCaseDescs}
              onChange={setSelectedCaseDescs}
              onAddNew={selectedCaseTypes.length > 0 ? handleAddCaseDesc : undefined}
              addNewPlaceholder="Add description"
              emptyMessage={selectedCaseTypes.length === 0 ? 'Pick a case type to see or add descriptions.' : 'No descriptions.'}
              disabled={selectedCaseTypes.length === 0}
            />
          </div>
        </div>

        {/* Schedule */}
        <div>
          <div className="flex items-center gap-2 mb-3">
            <div className="h-px flex-1 bg-gray-200" />
            <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-widest">Schedule</span>
            <div className="h-px flex-1 bg-gray-200" />
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Start Date</label>
              <DatePicker
                value={startDate}
                onChange={setStartDate}
                buttonClassName="h-9 text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">End Date</label>
              <DatePicker
                value={endDate}
                onChange={setEndDate}
                buttonClassName="h-9 text-xs"
              />
            </div>
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Start Time</label>
              <div className="relative">
                <Clock className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400 pointer-events-none" />
                <Input
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  disabled={allTime}
                  className="pl-8 h-9 text-xs bg-white! text-gray-900! disabled:opacity-40"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">End Time</label>
              <div className="relative">
                <Clock className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400 pointer-events-none" />
                <Input
                  type="time"
                  value={endTime}
                  onChange={(e) => setEndTime(e.target.value)}
                  disabled={allTime}
                  className="pl-8 h-9 text-xs bg-white! text-gray-900! disabled:opacity-40"
                />
              </div>
            </div>
          </div>
          <label className="inline-flex items-center gap-2 cursor-pointer mt-3">
            <Checkbox
              checked={allTime}
              onCheckedChange={(v) => setAllTime(!!v)}
              className="h-3.5 w-3.5 bg-white! border-gray-300! data-[state=checked]:bg-black! data-[state=checked]:border-black! data-[state=checked]:text-white!"
            />
            <span className="text-xs text-gray-600">Run 24/7 (ignore time)</span>
          </label>
        </div>

        {/* Assignment */}
        <div>
          <div className="flex items-center gap-2 mb-3">
            <div className="h-px flex-1 bg-gray-200" />
            <span className="text-[10px] font-semibold text-gray-400 uppercase tracking-widest">Assignment</span>
            <div className="h-px flex-1 bg-gray-200" />
          </div>
          <div className="grid grid-cols-1 lg:grid-cols-[1fr_auto_140px] gap-4 items-end">
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Doctor</label>
              <Select
                value={selectedDoctor}
                onValueChange={setSelectedDoctor}
                disabled={selectedCenters.length === 0 || doctorsLoading || availableDoctors.length === 0}
              >
                <SelectTrigger
                  className={cn(
                    "h-9 bg-white! text-gray-900! text-sm",
                    selectedCenters.length === 0 && "border-amber-300! text-amber-700!",
                    doctorsError && "border-red-300! text-red-700!"
                  )}
                >
                  <SelectValue
                    placeholder={
                      selectedCenters.length === 0
                        ? 'Select a center first'
                        : doctorsLoading
                          ? 'Loading doctors...'
                          : doctorsError
                            ? 'Failed to load doctors'
                            : availableDoctors.length === 0
                              ? 'No doctors at selected center(s)'
                              : 'Select doctor'
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {availableDoctors.map(doctor => (
                    <SelectItem key={doctor.id} value={doctor.id}>
                      {doctor.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {selectedCenters.length === 0 ? (
                <p className="flex items-center gap-1 text-[11px] text-amber-600">
                  <AlertCircle className="h-3 w-3" />
                  Pick a center above to load its doctors.
                </p>
              ) : doctorsLoading ? (
                <p className="flex items-center gap-1 text-[11px] text-gray-500">
                  <Loader2 className="h-3 w-3 animate-spin" />
                  Loading doctors...
                </p>
              ) : doctorsError ? (
                <p className="flex items-center gap-1 text-[11px] text-red-600">
                  <AlertCircle className="h-3 w-3" />
                  {doctorsError}
                </p>
              ) : availableDoctors.length === 0 ? (
                <p className="flex items-center gap-1 text-[11px] text-red-600">
                  <AlertCircle className="h-3 w-3" />
                  No doctors assigned to the selected center(s).
                </p>
              ) : null}
            </div>
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">Cases</label>
              <div className="inline-flex rounded-md border border-gray-300 bg-white p-0.5 h-9">
                {(['count', 'any', 'all'] as const).map(mode => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setCaseMode(mode)}
                    className={cn(
                      "px-3 text-xs font-medium rounded-[5px] transition-colors capitalize",
                      caseMode === mode
                        ? "bg-gray-900 text-white"
                        : "text-gray-600 hover:text-gray-900"
                    )}
                  >
                    {mode === 'count' ? 'Specific' : mode}
                  </button>
                ))}
              </div>
            </div>
            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-gray-500 uppercase tracking-wider">
                {caseMode === 'count' ? 'Count' : 'Limit'}
              </label>
              <Input
                type="number"
                placeholder={caseMode === 'count' ? 'e.g. 10' : '—'}
                value={caseMode === 'count' ? caseCount : ''}
                onChange={(e) => setCaseCount(e.target.value)}
                disabled={caseMode !== 'count'}
                className="h-9 text-sm disabled:opacity-40"
              />
            </div>
          </div>
        </div>

        {/* Preview */}
        <div className="bg-gray-50 border rounded-lg px-4 py-2.5 text-xs flex flex-wrap gap-x-6 gap-y-1">
          <div>
            <span className="font-semibold text-gray-500 text-[10px] uppercase tracking-wider mr-1.5">When</span>
            <span className="text-gray-700">
              {hasConditions
                ? [
                    selectedCenters.length && `${selectedCenters.length} center${selectedCenters.length > 1 ? 's' : ''}`,
                    selectedModalities.length && `${selectedModalities.length} modality`,
                    selectedPriorities.length && `${selectedPriorities.length} priority`,
                    selectedCaseTypes.length && `${selectedCaseTypes.length} type${selectedCaseTypes.length > 1 ? 's' : ''}`,
                    selectedCaseDescs.length && `${selectedCaseDescs.length} desc`
                  ].filter(Boolean).join(' · ')
                : 'No conditions'}
            </span>
          </div>
          <div>
            <span className="font-semibold text-gray-500 text-[10px] uppercase tracking-wider mr-1.5">Then</span>
            <span className="text-gray-700">
              {hasAssignment
                ? `${availableDoctors.find(d => d.id === selectedDoctor)?.name || '—'} · ${
                    caseMode === 'count' ? `${caseCount} cases` : caseMode === 'any' ? 'any' : 'all cases'
                  }`
                : 'No assignment'}
            </span>
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-end gap-3 pt-2 border-t">
          {saveError && (
            <p className="flex items-center gap-1 text-[11px] text-red-600 mr-auto">
              <AlertCircle className="h-3 w-3" />
              {saveError}
            </p>
          )}
          <Button
            variant="outline"
            onClick={onClose}
            disabled={saving}
            className="h-9 px-4 text-xs bg-white! text-gray-700! border-gray-300! hover:bg-gray-50!"
          >
            Cancel
          </Button>
          <Button
            onClick={handleSave}
            disabled={saving}
            className="h-9 px-5 text-xs bg-black! text-white! hover:bg-gray-800! disabled:opacity-60"
          >
            {saving ? (
              <>
                <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                Saving...
              </>
            ) : rule ? 'Save Changes' : 'Save Rule'}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
};

const RuleCard = ({ rule, onEdit, onDelete, onToggle, deleting, toggling }: any) => {

  const centerNames: string[] = Array.isArray(rule.center_ids)
    ? rule.center_ids.map((c: any) => (typeof c === 'object' ? c?.name : '')).filter(Boolean)
    : [];
  const doctorField = rule?.assignment?.doctor_id;
  const doctorName = typeof doctorField === 'object' ? (doctorField?.full_name || doctorField?.email || null) : null;
  const modalities: string[] = rule.modalities || [];
  const priorities: string[] = rule.priorities || [];
  const caseMode = rule?.assignment?.case_mode;
  const caseCount = rule?.assignment?.case_count;

  return (
    <div className="group border rounded-lg bg-white hover:shadow-sm transition-all">
      <div
        role="button"
        tabIndex={0}
        onClick={() => onEdit(rule)}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onEdit(rule); } }}
        className="flex items-center gap-3 px-4 py-2.5 cursor-pointer focus:outline-none focus:bg-gray-50"
      >
        <div className="flex-1 min-w-0">
          <div className="font-medium text-sm text-gray-900 truncate">{rule.rule_name || 'Untitled Rule'}</div>
          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-gray-500">
            <span>{centerNames.length ? centerNames.join(', ') : 'Any center'}</span>
            <span className="text-gray-300">·</span>
            <span>{modalities.length ? modalities.join('/') : 'Any modality'}</span>
            <span className="text-gray-300">·</span>
            <span>{priorities.length ? priorities.join('/') : 'Any priority'}</span>
            {doctorName && (
              <>
                <span className="text-gray-300">·</span>
                <span className="text-gray-700">{doctorName}</span>
              </>
            )}
            {caseMode && (
              <>
                <span className="text-gray-300">·</span>
                <span>{caseMode === 'count' ? `${caseCount} cases` : caseMode}</span>
              </>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={(e) => { e.stopPropagation(); if (!toggling) onToggle(rule); }}
            disabled={toggling}
            title={toggling ? 'Updating...' : rule.is_active ? 'Click to deactivate' : 'Click to activate'}
            className={cn(
              "inline-flex items-center gap-1 h-5 px-2 rounded-full border text-[10px] font-medium transition-colors disabled:opacity-60",
              rule.is_active
                ? "bg-emerald-50 text-emerald-700 border-emerald-200 hover:bg-emerald-100"
                : "bg-gray-100 text-gray-600 border-gray-200 hover:bg-gray-200"
            )}
          >
            {toggling ? (
              <Loader2 className="h-2.5 w-2.5 animate-spin" />
            ) : (
              <Power className="h-2.5 w-2.5" />
            )}
            {rule.is_active ? 'Active' : 'Inactive'}
          </button>
          <div className="flex opacity-0 group-hover:opacity-100 transition-opacity">
            <Button
              variant="ghost"
              size="sm"
              onClick={(e) => { e.stopPropagation(); onEdit(rule); }}
              className="h-7 w-7 p-0 text-gray-400! hover:text-gray-700! hover:bg-gray-100!"
            >
              <Edit2 className="h-3.5 w-3.5" />
            </Button>
            <Button
              variant="ghost"
              size="sm"
              disabled={deleting}
              onClick={(e) => { e.stopPropagation(); onDelete(rule); }}
              className="h-7 w-7 p-0 text-gray-400! hover:text-red-600! hover:bg-red-50! disabled:opacity-50"
            >
              {deleting ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
            </Button>
          </div>
        </div>
      </div>

    </div>
  );
};

export function Automation() {
  const { id: routeId } = useParams<{ id?: string }>();
  const navigate = useNavigate();

  const [rules, setRules] = useState<any[]>([]);
  const [rulesLoading, setRulesLoading] = useState(true);
  const [rulesError, setRulesError] = useState<string | null>(null);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [togglingId, setTogglingId] = useState<string | null>(null);

  const [centers, setCenters] = useState<Option[]>([]);
  const [centersLoading, setCentersLoading] = useState(true);
  const [centersError, setCentersError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        setCentersLoading(true);
        setCentersError(null);
        const res: any = await apiService.getAllManagedHospitals();
        if (cancelled) return;
        if (res?.success && Array.isArray(res.data)) {
          setCenters(res.data.map((h: any) => ({
            id: String(h._id),
            name: h.name || 'Unnamed hospital',
          })));
        } else {
          setCentersError('Failed to load centers');
        }
      } catch (err) {
        if (!cancelled) setCentersError('Failed to load centers');
        console.error('Failed to fetch hospitals:', err);
      } finally {
        if (!cancelled) setCentersLoading(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const loadRules = async () => {
    try {
      setRulesLoading(true);
      setRulesError(null);
      const res: any = await apiService.listAutomationRules();
      if (res?.success && Array.isArray(res.data)) {
        setRules(res.data);
      } else {
        setRulesError(res?.message || 'Failed to load rules');
      }
    } catch (err: any) {
      setRulesError(err?.message || 'Failed to load rules');
      console.error('Failed to fetch automation rules:', err);
    } finally {
      setRulesLoading(false);
    }
  };

  useEffect(() => {
    loadRules();
  }, []);

  const isNewForm = routeId === 'new';
  const editingRule = useMemo(
    () => (routeId && routeId !== 'new' ? rules.find(r => r._id === routeId) || null : null),
    [routeId, rules]
  );
  const showForm = isNewForm || !!editingRule;

  useEffect(() => {
    if (routeId && routeId !== 'new' && !rulesLoading && !editingRule) {
      navigate('/automation', { replace: true });
    }
  }, [routeId, rulesLoading, editingRule, navigate]);

  const handleSaveRule = async (payload: any, existing?: any) => {
    const res: any = existing?._id
      ? await apiService.updateAutomationRule(existing._id, payload)
      : await apiService.createAutomationRule(payload);

    if (!res?.success) {
      throw new Error(res?.message || 'Failed to save rule');
    }

    await loadRules();
    navigate('/automation');
  };

  const handleEditRule = (rule: any) => {
    if (rule?._id) navigate(`/automation/${rule._id}`);
  };

  const handleDeleteRule = async (rule: any) => {
    const id = rule?._id;
    if (!id) return;
    if (!confirm(`Delete rule "${rule.rule_name}"?`)) return;
    try {
      setDeletingId(id);
      const res: any = await apiService.deleteAutomationRule(id);
      if (!res?.success) throw new Error(res?.message || 'Failed to delete');
      setRules(prev => prev.filter(r => r._id !== id));
      if (routeId === id) navigate('/automation');
    } catch (err: any) {
      alert(err?.message || 'Failed to delete rule');
      console.error('Delete rule failed:', err);
    } finally {
      setDeletingId(null);
    }
  };

  const handleToggleRule = async (rule: any) => {
    const id = rule?._id;
    if (!id) return;
    const next = !rule.is_active;
    setTogglingId(id);
    setRules(prev => prev.map(r => r._id === id ? { ...r, is_active: next } : r));
    try {
      const res: any = await apiService.toggleAutomationRule(id, next);
      if (!res?.success) throw new Error(res?.message || 'Failed to update status');
    } catch (err: any) {
      setRules(prev => prev.map(r => r._id === id ? { ...r, is_active: !next } : r));
      alert(err?.message || 'Failed to update status');
      console.error('Toggle rule failed:', err);
    } finally {
      setTogglingId(null);
    }
  };

  const handleNewRule = () => {
    navigate('/automation/new');
  };

  const activeCount = rules.filter(r => r.is_active).length;

  return (
    <div className="min-h-screen bg-gray-50/50 p-4">
      <div className="mx-auto">
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-3">
            <h1 className="text-xl font-bold text-gray-900">Automation Rules</h1>
            {rules.length > 0 && (
              <span className="text-xs text-gray-400 bg-gray-100 px-2 py-0.5 rounded-full">
                {activeCount} active / {rules.length} total
              </span>
            )}
          </div>
          <Button
            onClick={handleNewRule}
            size="sm"
            className="h-8 bg-black! text-white! hover:bg-gray-800! text-xs"
          >
            <Plus className="h-3.5 w-3.5 mr-1.5" />
            New Rule
          </Button>
        </div>

        {showForm && (
          <RuleForm
            key={editingRule?._id || 'new'}
            rule={editingRule}
            onClose={() => navigate('/automation')}
            onSave={handleSaveRule}
            centers={centers}
            centersLoading={centersLoading}
            centersError={centersError}
          />
        )}

        {rulesLoading ? (
          <div className="border border-dashed rounded-lg bg-white p-10 text-center">
            <Loader2 className="h-5 w-5 text-gray-400 mx-auto mb-2 animate-spin" />
            <p className="text-xs text-gray-500">Loading automation rules...</p>
          </div>
        ) : rulesError ? (
          <div className="border border-red-200 bg-red-50 rounded-lg p-6 text-center">
            <AlertCircle className="h-6 w-6 text-red-400 mx-auto mb-2" />
            <p className="text-sm font-medium text-red-700">{rulesError}</p>
            <Button
              onClick={loadRules}
              variant="outline"
              size="sm"
              className="mt-3 h-8 text-xs bg-white! text-gray-700! border-gray-300! hover:bg-gray-50!"
            >
              Retry
            </Button>
          </div>
        ) : rules.length === 0 ? (
          <div className="border border-dashed rounded-lg bg-white p-10 text-center">
            <AlertCircle className="h-8 w-8 text-gray-300 mx-auto mb-3" />
            <p className="text-sm font-medium text-gray-500">No automation rules yet</p>
            <p className="text-xs text-gray-400 mt-1">Create a rule to automatically assign cases to doctors</p>
            <Button
              onClick={handleNewRule}
              variant="outline"
              size="sm"
              className="mt-4 h-8 text-xs bg-white! text-gray-700! border-gray-300! hover:bg-gray-50!"
            >
              <Plus className="h-3.5 w-3.5 mr-1.5" />
              Create first rule
            </Button>
          </div>
        ) : (
          <div className="space-y-1.5">
            {rules.map((rule: any) => (
              <RuleCard
                key={rule._id}
                rule={rule}
                onEdit={handleEditRule}
                onDelete={handleDeleteRule}
                onToggle={handleToggleRule}
                deleting={deletingId === rule._id}
                toggling={togglingId === rule._id}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
