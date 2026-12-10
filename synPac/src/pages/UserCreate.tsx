import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Trash2, Plus, Users, Loader2, AlertTriangle, UploadCloud, FileSignature, StickyNote, KeyRound, RefreshCw, Copy, Check, Building2, Search, ChevronDown, Pencil } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Slider } from '@/components/ui/slider';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { createColumnHelper } from '@tanstack/react-table';
import { DataTable } from '@/components/common/DataTable';

import toast from 'react-hot-toast';
import { apiService } from '@/lib/api';
import { useUser } from '@/hooks/useUser';
import InstitutionsManager from '@/components/dashboard/CreateInstitute';
import { PERMISSION_CATALOG, getDefaultPermissions } from '@/defaults/permissions';

const USER_ROLES = [
  { value: 'doctor', label: 'Doctor/Radiologist' },
  { value: 'technician', label: 'Technician' },
  { value: 'admin', label: 'Admin' },
  { value: 'referring_doctor', label: 'Referring Doctor' },
  { value: 'typist', label: 'Typist/Transcriptionist' },
  { value: 'coordinator', label: 'Coordinator' }
];

const ROLE_COLORS = {
  doctor: 'bg-blue-100 text-blue-800',
  technician: 'bg-green-100 text-green-800',
  admin: 'bg-purple-100 text-purple-800',
  referring_doctor: 'bg-orange-100 text-orange-800',
  typist: 'bg-pink-100 text-pink-800',
  coordinator: 'bg-yellow-100 text-yellow-800'
};

const DAYS_OF_WEEK = [
  { value: 'monday', label: 'Monday' },
  { value: 'tuesday', label: 'Tuesday' },
  { value: 'wednesday', label: 'Wednesday' },
  { value: 'thursday', label: 'Thursday' },
  { value: 'friday', label: 'Friday' },
  { value: 'saturday', label: 'Saturday' },
  { value: 'sunday', label: 'Sunday' }
];

interface UserRow {
  id: string;
  role: string;
  fullName: string;
  displayName: string;
  phone: string;
  email: string;
  addedOn: string;
  addedBy: string;
  isActive: boolean;
  hospitalId?: string;
  lastLogin?: string;
  note?: string;
  specialty?: string;
  department?: string;
}

interface ManagedHospital {
  _id: string;
  name: string;
}

interface TimeRange {
  startMinutes: number;
  endMinutes: number;
}

const DEFAULT_RANGE: TimeRange = {
  startMinutes: 9 * 60,
  endMinutes: 17 * 60,
};

const PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
const generatePassword = (length: number) => {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += PASSWORD_ALPHABET[Math.floor(Math.random() * PASSWORD_ALPHABET.length)];
  }
  return out;
};

const formatMinutes = (mins: number) => {
  const h = Math.floor(mins / 60) % 24;
  const m = mins % 60;
  const ampm = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${ampm}`;
};

// Convert minutes-since-midnight to a "HH:MM" string (24h) for the API.
const minutesToHHMM = (mins: number) => {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
};

// Parse a stored availability slot ("HH:MM-HH:MM") back into a TimeRange for the slider.
const parseTimeRangeString = (slot: string): TimeRange => {
  const toMinutes = (t: string) => {
    const [h, m] = String(t).split(':').map((n) => parseInt(n, 10));
    return (Number.isFinite(h) ? h : 0) * 60 + (Number.isFinite(m) ? m : 0);
  };
  const [start, end] = String(slot).split('-');
  const startMinutes = start ? toMinutes(start) : DEFAULT_RANGE.startMinutes;
  const endMinutes = end ? toMinutes(end) : DEFAULT_RANGE.endMinutes;
  return { startMinutes, endMinutes };
};

const SignatureDropzone = ({
  file,
  onFileChange,
  error,
}: {
  file: File | null;
  onFileChange: (file: File | null) => void;
  error?: boolean;
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  const pickFile = (f: File | null) => {
    if (!f) return;
    if (!f.type.startsWith('image/')) return;
    onFileChange(f);
  };

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setIsDragging(false);
        const f = e.dataTransfer.files?.[0];
        if (f) pickFile(f);
      }}
      onClick={() => inputRef.current?.click()}
      className={`flex items-center gap-3 rounded-lg border border-dashed p-3 cursor-pointer transition-colors ${error
        ? 'border-red-400 bg-red-50'
        : isDragging
          ? 'border-gray-400 bg-gray-50'
          : 'border-gray-300 hover:bg-gray-50 bg-white'
        }`}
    >
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
      />
      {preview ? (
        <img src={preview} alt="Signature preview" className="h-14 max-w-[8rem] object-contain bg-white border border-gray-200 rounded" />
      ) : (
        <div className="h-14 w-20 rounded border border-gray-200 bg-gray-50 flex items-center justify-center text-gray-400">
          <FileSignature className="h-5 w-5" />
        </div>
      )}
      <div className="flex flex-col">
        <div className="flex items-center gap-1.5 text-sm text-gray-700">
          <UploadCloud className="h-3.5 w-3.5" />
          {file ? file.name : 'Click or drop an image'}
        </div>
        <span className="text-[10px] text-gray-400">PNG or JPG, ideally on transparent background</span>
      </div>
      {file && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            onFileChange(null);
          }}
          className="ml-auto text-gray-400 hover:text-red-600 text-xs"
        >
          Remove
        </button>
      )}
    </div>
  );
};

const TimeRangeSlider = ({
  range,
  onChange,
}: {
  range: TimeRange;
  onChange: (next: TimeRange) => void;
}) => {
  const MIN = 0;
  const MAX = 24 * 60;
  const STEP = 15;

  return (
    <div className="space-y-2">
      <Slider
        min={MIN}
        max={MAX}
        step={STEP}
        value={[range.startMinutes, range.endMinutes]}
        onValueChange={(next) => {
          const [start, end] = next;
          if (end - start < STEP) return;
          onChange({ startMinutes: start, endMinutes: end });
        }}
      />
      <div className="flex items-center justify-between text-xs text-gray-600 font-medium">
        <span>{formatMinutes(range.startMinutes)}</span>
        <span className="text-gray-400">→</span>
        <span>{formatMinutes(range.endMinutes)}</span>
      </div>
    </div>
  );
};

const usersColumnHelper = createColumnHelper<UserRow>();

const UserDialog = ({ open, onOpenChange, onSave, editUser }: any) => {
  const isEditMode = !!editUser;
  const [formData, setFormData] = useState({
    role: 'doctor',
    fullName: '',
    email: '',
    phone: '',
    speciality: '',
    qualification: '',
    medicalRegNo: '',
    scope: '',
    hospitalId: '',
    availableDays: [] as string[],
    availableTimes: [{ ...DEFAULT_RANGE }] as TimeRange[],
    onCall: false,
    signature: null as File | null,
    displayName: '',
    doctorNote: '',
    permissions: getDefaultPermissions('doctor') as string[],
    password: generatePassword(8),
  });
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);
  const [signatureError, setSignatureError] = useState(false);
  const [hospitals, setHospitals] = useState<ManagedHospital[]>([]);
  const [hospitalsLoading, setHospitalsLoading] = useState(false);
  const [activeHospitalId, setActiveHospitalId] = useState(
    localStorage.getItem('active_hospital') || ''
  );
  const [selectedHospitals, setSelectedHospitals] = useState<string[]>([]);
  const [hospitalMultiOpen, setHospitalMultiOpen] = useState(false);

  React.useEffect(() => {
    const activeHospital = localStorage.getItem('active_hospital') || '';

    if (editUser) {
      const doctor = editUser.doctor || {};
      const availability = Array.isArray(doctor.availability) && doctor.availability.length > 0
        ? doctor.availability[0]
        : null;
      const availableTimes = availability?.available_times?.length
        ? availability.available_times.map((slot: string) => parseTimeRangeString(slot))
        : [{ ...DEFAULT_RANGE }];
      const hospitalIds = Array.isArray(editUser.hospital_id)
        ? editUser.hospital_id.map((h: any) => (typeof h === 'string' ? h : h?._id ?? String(h)))
        : editUser.hospital_id
          ? [typeof editUser.hospital_id === 'string' ? editUser.hospital_id : editUser.hospital_id?._id ?? String(editUser.hospital_id)]
          : [];

      setFormData({
        role: editUser.role || 'doctor',
        fullName: editUser.full_name || '',
        email: editUser.email || '',
        phone: editUser.phone || '',
        speciality: doctor.speciality || '',
        qualification: doctor.qualification || '',
        medicalRegNo: doctor.medical_registration_number || '',
        scope: doctor.scope || '',
        hospitalId: activeHospital,
        availableDays: availability?.available_days || [],
        availableTimes,
        onCall: availability?.on_call || false,
        signature: null,
        displayName: editUser.display_name || '',
        doctorNote: doctor.note || '',
        permissions: Array.isArray(editUser.permissions)
          ? editUser.permissions
          : getDefaultPermissions(editUser.role),
        password: '',
      });
      setSelectedHospitals(hospitalIds);
    } else {
      setFormData({
        role: 'doctor',
        fullName: '',
        email: '',
        phone: '',
        speciality: '',
        qualification: '',
        medicalRegNo: '',
        scope: '',
        hospitalId: activeHospital,
        availableDays: [],
        availableTimes: [{ ...DEFAULT_RANGE }],
        onCall: false,
        signature: null,
        displayName: '',
        doctorNote: '',
        permissions: getDefaultPermissions('doctor'),
        password: generatePassword(8),
      });
      setSelectedHospitals([]);
    }
    setError('');
    setSignatureError(false);
    setCopied(false);

    if (!open) return;

    let cancelled = false;
    setHospitalsLoading(true);
    apiService
      .getAllManagedHospitals()
      .then((res: any) => {
        if (cancelled) return;
        const list = Array.isArray(res?.data) ? res.data : [];
        const normalized = list
          .map((h: any) => ({ _id: String(h?._id ?? ''), name: String(h?.name ?? 'Unnamed hospital') }))
          .filter((h: { _id: string }) => h._id);
        setHospitals(normalized);

        const stored = localStorage.getItem('active_hospital') || '';
        const defaultId = normalized.some((h: { _id: string }) => h._id === stored)
          ? stored
          : normalized[0]?._id ?? '';
        setActiveHospitalId(defaultId);
      })
      .catch((err) => {
        if (cancelled) return;
        console.error('Failed to load hospitals:', err);
        setHospitals([]);
        setActiveHospitalId('');
      })
      .finally(() => {
        if (!cancelled) setHospitalsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [open, editUser]);

  const updateTimeSlot = (next: TimeRange) => {
    setFormData({ ...formData, availableTimes: [next] });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    if (selectedHospitals.length === 0) {
      setError('Please select at least one hospital');
      return;
    }

    if (!isEditMode && formData.role === 'doctor' && !formData.signature) {
      setSignatureError(true);
      setError('Signature is required for doctors');
      return;
    }

    setIsLoading(true);
    setError('');
    setSignatureError(false);

    try {
      await onSave({ ...formData, activeHospitalId, selectedHospitals, editingUserId: editUser?._id });
      onOpenChange(false);
    } catch (err: any) {
      setError(err.message || 'Failed to save user');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-2xl max-h-[90vh] p-0 gap-0 flex flex-col overflow-hidden [&>button]:bg-white! [&>button]:text-red-600! [&>button]:hover:bg-white! [&>button]:hover:text-red-700!">
        <DialogHeader className="px-6 pt-6 pb-4 border-b border-gray-100 shrink-0">
          <DialogTitle>{isEditMode ? 'Edit User Account' : 'Create User Account'}</DialogTitle>
          <DialogDescription>
            {isEditMode
              ? 'Update the user details below'
              : 'Fill in the required fields based on user role'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="flex flex-col flex-1 min-h-0">
          <div className="flex-1 min-h-0 overflow-y-auto px-6 py-4 space-y-4 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:bg-gray-300 [&::-webkit-scrollbar-thumb]:rounded-full hover:[&::-webkit-scrollbar-thumb]:bg-gray-400 [scrollbar-width:thin] [scrollbar-color:#d1d5db_transparent]">
            <div>
              <div className="flex items-center gap-1.5 mb-1">
                <Building2 className="h-3.5 w-3.5 text-gray-500" />
                <Label htmlFor="activeHospital" className="mb-0">Active hospital *</Label>
              </div>
              <Popover open={hospitalMultiOpen} onOpenChange={setHospitalMultiOpen}>
                <PopoverTrigger asChild>
                  <Button
                    variant="outline"
                    className="w-full justify-between h-10 bg-white text-gray-900"
                    disabled={hospitalsLoading || hospitals.length === 0}
                  >
                    <span className="truncate text-sm">
                      {hospitalsLoading
                        ? 'Loading hospitals…'
                        : hospitals.length === 0
                          ? 'No hospitals available'
                          : selectedHospitals.length === 0
                            ? 'Select hospitals'
                            : selectedHospitals.length === hospitals.length
                              ? 'All Hospitals'
                              : `${selectedHospitals.length} selected`}
                    </span>
                    <ChevronDown className="h-4 w-4 opacity-50 shrink-0" />
                  </Button>
                </PopoverTrigger>
                <PopoverContent className="w-full p-0" align="start">
                  <div className="max-h-[240px] overflow-y-auto p-1.5">
                    <label className="flex items-center gap-2 py-1.5 px-2 hover:bg-gray-50 rounded cursor-pointer">
                      <Checkbox
                        checked={selectedHospitals.length === hospitals.length && hospitals.length > 0}
                        onCheckedChange={() => {
                          setSelectedHospitals(
                            selectedHospitals.length === hospitals.length ? [] : hospitals.map(h => h._id)
                          );
                        }}
                        className="h-3.5 w-3.5"
                      />
                      <span className="text-xs font-medium text-gray-900">All Hospitals</span>
                    </label>
                    <div className="h-px bg-gray-100 my-1" />
                    {hospitals.map((h) => (
                      <label
                        key={h._id}
                        className="flex items-center gap-2 py-1.5 px-2 hover:bg-gray-50 rounded cursor-pointer"
                      >
                        <Checkbox
                          checked={selectedHospitals.includes(h._id)}
                          onCheckedChange={() => {
                            setSelectedHospitals(prev =>
                              prev.includes(h._id) ? prev.filter(id => id !== h._id) : [...prev, h._id]
                            );
                          }}
                          className="h-3.5 w-3.5"
                        />
                        <span className="text-xs text-gray-700">{h.name}</span>
                      </label>
                    ))}
                  </div>
                </PopoverContent>
              </Popover>
              <p className="text-[10px] text-gray-400 mt-1">This user will be associated with the selected hospitals.</p>
            </div>

            <div>
              <Label htmlFor="fullName">Name *</Label>
              <Input
                id="fullName"
                placeholder="Enter full name"
                value={formData.fullName}
                onChange={(e) => setFormData({ ...formData, fullName: e.target.value })}
                required
              />
            </div>

            <div>
              <Label htmlFor="phone">Phone Number *</Label>
              <Input
                id="phone"
                placeholder="+91-98765-43210"
                value={formData.phone}
                onChange={(e) => setFormData({ ...formData, phone: e.target.value })}
                required
              />
            </div>

            <div>
              <Label htmlFor="email">Email *</Label>
              <Input
                id="email"
                type="email"
                placeholder="user@example.com"
                value={formData.email}
                onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                required
              />
            </div>

            <div>
              <Label htmlFor="role">Role *</Label>
              <Select
                value={formData.role}
                onValueChange={(value) => {
                  setFormData({
                    ...formData,
                    role: value,
                    speciality: value === 'doctor' ? formData.speciality : '',
                    qualification: value === 'doctor' ? formData.qualification : '',
                    medicalRegNo: value === 'doctor' ? formData.medicalRegNo : '',
                    scope: value === 'doctor' ? formData.scope : '',
                    hospitalId: value === 'doctor' ? formData.hospitalId : '',
                    availableDays: value === 'doctor' ? formData.availableDays : [],
                    availableTimes: value === 'doctor' ? formData.availableTimes : [{ ...DEFAULT_RANGE }],
                    onCall: value === 'doctor' ? formData.onCall : false,
                    signature: value === 'doctor' ? formData.signature : null,
                    displayName: value === 'doctor' ? formData.displayName : '',
                    doctorNote: value === 'doctor' ? formData.doctorNote : '',
                    // Re-seed permissions to the new role's defaults; the coordinator can still tweak them.
                    permissions: getDefaultPermissions(value),
                  });
                  setSignatureError(false);
                }}
              >
                <SelectTrigger className="bg-white! text-gray-900!">
                  <SelectValue placeholder="Select user role" />
                </SelectTrigger>
                <SelectContent>
                  {USER_ROLES.map(role => (
                    <SelectItem key={role.value} value={role.value}>{role.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {/* Permissions: multi-select checkboxes. Seeded from the role defaults and freely
                editable. If none are selected the user will only see the PACS List tab. */}
            <div>
              <Label>Permissions</Label>
              <p className="text-[11px] text-gray-500 mb-2">
                Choose what this user can access. If none are selected, only the PACS List tab is shown.
              </p>
              <div className="space-y-2 rounded-lg border border-gray-200 p-3">
                {PERMISSION_CATALOG.map((perm) => {
                  const checked = formData.permissions.includes(perm.key);
                  return (
                    <label
                      key={perm.key}
                      htmlFor={`perm-${perm.key}`}
                      className="flex items-start gap-2 cursor-pointer"
                    >
                      <Checkbox
                        id={`perm-${perm.key}`}
                        checked={checked}
                        onCheckedChange={(value) => {
                          const isOn = value === true;
                          setFormData((prev) => ({
                            ...prev,
                            permissions: isOn
                              ? [...prev.permissions, perm.key]
                              : prev.permissions.filter((p) => p !== perm.key),
                          }));
                        }}
                        className="mt-0.5"
                      />
                      <span className="flex flex-col">
                        <span className="text-sm font-medium text-gray-900">{perm.label}</span>
                        <span className="text-[11px] text-gray-500">{perm.description}</span>
                      </span>
                    </label>
                  );
                })}
              </div>
            </div>

            {formData.role === 'doctor' && (
              <>
                <div>
                  <Label htmlFor="qualification">Qualification</Label>
                  <Input
                    id="qualification"
                    placeholder="e.g., MBBS, MD"
                    value={formData.qualification}
                    onChange={(e) => setFormData({ ...formData, qualification: e.target.value })}
                  />
                </div>

                <div>
                  <Label htmlFor="medicalRegNo">Medical Registration Number</Label>
                  <Input
                    id="medicalRegNo"
                    placeholder="Enter registration number"
                    value={formData.medicalRegNo}
                    onChange={(e) => setFormData({ ...formData, medicalRegNo: e.target.value })}
                  />
                </div>

                <div>
                  <Label htmlFor="scope">Scope</Label>
                  <Select
                    value={formData.scope}
                    onValueChange={(value) => setFormData({ ...formData, scope: value })}
                  >
                    <SelectTrigger className="bg-white! text-gray-900!">
                      <SelectValue placeholder="Select scope" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="my_case">View only assigned cases</SelectItem>
                      <SelectItem value="institution">All studies of selected institution</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {!isEditMode && (
                  <div className="space-y-2">
                    <div className="flex items-center gap-1.5">
                      <FileSignature className="h-3.5 w-3.5 text-gray-500" />
                      <Label className="mb-0">Signature *</Label>
                    </div>
                    <SignatureDropzone
                      file={formData.signature}
                      onFileChange={(file) => {
                        setFormData({ ...formData, signature: file });
                        if (file) setSignatureError(false);
                      }}
                      error={signatureError}
                    />
                    {signatureError && (
                      <p className="text-xs text-red-600">Signature is required for doctors</p>
                    )}
                  </div>
                )}

                <div>
                  <Label htmlFor="displayName">Preferred display name *</Label>
                  <Textarea
                    id="displayName"
                    placeholder="e.g., Dr. A. Sharma, MD"
                    value={formData.displayName}
                    onChange={(e) => setFormData({ ...formData, displayName: e.target.value })}
                    rows={3}
                    required
                    className="bg-white resize-none"
                  />
                  <p className="text-xs text-gray-500 mt-1">This is the name printed on signed doctor reports.</p>
                </div>

                <div>
                  <Label htmlFor="speciality">Speciality *</Label>
                  <Input
                    id="speciality"
                    placeholder="e.g., Cardiology, Radiology"
                    value={formData.speciality}
                    onChange={(e) => setFormData({ ...formData, speciality: e.target.value })}
                    required
                  />
                </div>

                <div className="space-y-3 flex flex-col gap-2">
                  <Label>Available Days *</Label>
                  <div className="grid grid-cols-2 gap-3">
                    {DAYS_OF_WEEK.map((day) => (
                      <div key={day.value} className="flex items-center space-x-2">
                        <Checkbox
                          id={day.value}
                          checked={formData.availableDays.includes(day.value)}
                          onCheckedChange={(checked) => {
                            if (checked) {
                              setFormData({
                                ...formData,
                                availableDays: [...formData.availableDays, day.value]
                              });
                            } else {
                              setFormData({
                                ...formData,
                                availableDays: formData.availableDays.filter((d) => d !== day.value)
                              });
                            }
                          }}
                        />
                        <label
                          htmlFor={day.value}
                          className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                        >
                          {day.label}
                        </label>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="space-y-3">
                  <Label>Available Time *</Label>
                  <TimeRangeSlider
                    range={formData.availableTimes[0] ?? { ...DEFAULT_RANGE }}
                    onChange={updateTimeSlot}
                  />
                  <p className="text-xs text-gray-500">Drag the handles to set the availability window. 15-minute precision.</p>
                </div>

                <div className="flex items-center space-x-2">
                  <Checkbox
                    id="onCall"
                    checked={formData.onCall}
                    onCheckedChange={(checked) => setFormData({ ...formData, onCall: checked === true })}
                  />
                  <label
                    htmlFor="onCall"
                    className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70"
                  >
                    Available On Call
                  </label>
                </div>

                <div>
                  <div className="flex items-center gap-1.5 mb-1.5">
                    <StickyNote className="h-3.5 w-3.5 text-gray-500" />
                    <Label htmlFor="doctorNote" className="mb-0">Doctor's note</Label>
                  </div>
                  <Textarea
                    id="doctorNote"
                    placeholder="e.g., Only reports chest CT cases · Prefers urgent cases after 6 PM"
                    value={formData.doctorNote}
                    onChange={(e) => setFormData({ ...formData, doctorNote: e.target.value })}
                    rows={2}
                    maxLength={280}
                    className="bg-white resize-none"
                  />
                  <div className="flex items-center justify-between mt-1">
                    <p className="text-xs text-gray-500">Shown next to this doctor on the online-doctors panel.</p>
                    <span className="text-[10px] text-gray-400">{formData.doctorNote.length}/280</span>
                  </div>
                </div>
              </>
            )}

            {!isEditMode && (
              <div className="rounded-lg border border-gray-200 bg-gray-50/60 p-4 space-y-3">
                <div className="flex items-center gap-1.5">
                  <KeyRound className="h-3.5 w-3.5 text-gray-600" />
                  <h4 className="text-sm font-semibold text-gray-900">Login credentials</h4>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <Label htmlFor="loginId" className="text-xs text-gray-600">Login ID</Label>
                    <Input
                      id="loginId"
                      value={formData.email}
                      readOnly
                      placeholder="Set by email above"
                      className="bg-white! text-gray-700! cursor-default"
                    />
                    <p className="text-[10px] text-gray-400 mt-1">Auto-synced with the email field.</p>
                  </div>

                  <div>
                    <div className="flex items-center justify-between">
                      <Label htmlFor="password" className="text-xs text-gray-600">Password *</Label>
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, password: generatePassword(8) })}
                        className="inline-flex items-center gap-1 rounded-full border border-gray-300 bg-white px-2 py-0.5 text-[10px] font-medium text-gray-700 hover:bg-gray-100 transition-colors"
                      >
                        <RefreshCw className="h-2.5 w-2.5" />
                        Auto-generate
                      </button>
                    </div>
                    <div className="relative mt-1">
                      <Input
                        id="password"
                        type="text"
                        value={formData.password}
                        onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                        minLength={6}
                        maxLength={32}
                        required
                        spellCheck={false}
                        className="bg-white! pr-9 font-mono text-sm tracking-wide"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          try {
                            await navigator.clipboard.writeText(formData.password);
                            setCopied(true);
                            setTimeout(() => setCopied(false), 1500);
                          } catch {
                            /* ignore */
                          }
                        }}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 p-1 rounded hover:bg-gray-100 text-gray-500 hover:text-gray-700 transition-colors"
                        aria-label="Copy password"
                      >
                        {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                      </button>
                    </div>
                    <p className="text-[10px] text-gray-400 mt-1">Visible here so you can share it with the user.</p>
                  </div>
                </div>
              </div>
            )}

            {error && (
              <div className="text-red-600 text-sm bg-red-50 p-3 rounded-lg">
                {error}
              </div>
            )}
          </div>

          <div className="flex gap-2 justify-end px-6 py-4 border-t border-gray-100 shrink-0 bg-white">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} className="bg-white! text-black! border-gray-300" disabled={isLoading}>
              Cancel
            </Button>
            <Button type="submit" className="bg-black! text-white! hover:bg-gray-800!" disabled={isLoading}>
              {isEditMode
                ? (isLoading ? 'Saving...' : 'Save Changes')
                : (isLoading ? 'Creating...' : 'Create User')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
};

const DeleteConfirmationModal = ({ open, onOpenChange, user, onConfirm, isDeleting }: any) => {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md [&>button]:bg-white! [&>button]:text-red-600! [&>button]:hover:bg-white! [&>button]:hover:text-red-700!">
        <DialogHeader>
          <div className="flex items-center gap-3">
            <div className="p-2 bg-red-100 rounded-full">
              <AlertTriangle className="h-6 w-6 text-red-600" />
            </div>
            <DialogTitle className="text-xl">Delete User</DialogTitle>
          </div>
          <DialogDescription className="pt-4">
            Are you sure you want to delete this user? This action cannot be undone.
          </DialogDescription>
        </DialogHeader>

        {user && (
          <div className="bg-gray-50 p-4 rounded-lg space-y-2">
            <div>
              <span className="text-sm font-medium text-gray-700">Name: </span>
              <span className="text-sm text-gray-900">{user.fullName}</span>
            </div>
            <div>
              <span className="text-sm font-medium text-gray-700">Email: </span>
              <span className="text-sm text-gray-900">{user.email}</span>
            </div>
            <div>
              <span className="text-sm font-medium text-gray-700">Role: </span>
              <Badge className={ROLE_COLORS[user.role as keyof typeof ROLE_COLORS]}>
                {USER_ROLES.find(r => r.value === user.role)?.label || user.role}
              </Badge>
            </div>
          </div>
        )}

        <div className="flex gap-2 justify-end pt-4">
          <Button
            type="button"
            variant="outline"
            onClick={() => onOpenChange(false)}
            className="bg-white! text-black! border-gray-300 hover:bg-gray-100!"
            disabled={isDeleting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            onClick={onConfirm}
            className="bg-red-600! text-white! hover:bg-red-700!"
            disabled={isDeleting}
          >
            {isDeleting ? (
              <>
                <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                Deleting...
              </>
            ) : (
              'Delete User'
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
};

// ...existing code...
// Removed InstitutionDialog and InstitutionManager components
// ...existing code...

const UserCreate = () => {
  const { user: currentUser } = useUser();
  const [users, setUsers] = useState<UserRow[]>([]);
  const [userDialogOpen, setUserDialogOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<any>(null);
  const [editLoadingId, setEditLoadingId] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [userToDelete, setUserToDelete] = useState<any>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [managedHospitals, setManagedHospitals] = useState<ManagedHospital[]>([]);
  const [selectedTableHospitals, setSelectedTableHospitals] = useState<string[]>([]);
  const [tableHospitalOpen, setTableHospitalOpen] = useState(false);
  const [resetTarget, setResetTarget] = useState<any>(null);
  const [resetStage, setResetStage] = useState<'confirm' | 'result'>('confirm');
  const [resetPassword, setResetPassword] = useState('');
  const [resetCopied, setResetCopied] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  useEffect(() => {
    fetchUsers();
    fetchManagedHospitals();
  }, []);

  const fetchManagedHospitals = async () => {
    try {
      const response: any = await apiService.getAllManagedHospitals();
      if (response?.success && response?.data) {
        const hospitals = response.data.map((hospital: any) => ({
          _id: hospital._id,
          name: hospital.hospital_name || hospital.name || 'Unknown Hospital',
        }));
        setManagedHospitals(hospitals);

        const storedActiveHospital = localStorage.getItem('active_hospital') || '';
        if (storedActiveHospital && hospitals.some((hospital: ManagedHospital) => hospital._id === storedActiveHospital)) {
          setSelectedTableHospitals([storedActiveHospital]);
        } else if (hospitals.length > 0) {
          localStorage.setItem('active_hospital', hospitals[0]._id);
          setSelectedTableHospitals([hospitals[0]._id]);
        }
      }
    } catch (err) {
      console.error('Error fetching managed hospitals:', err);
    }
  };

  const handleTableHospitalToggle = (hospitalId: string) => {
    setSelectedTableHospitals(prev => {
      const next = prev.includes(hospitalId)
        ? prev.filter(id => id !== hospitalId)
        : [...prev, hospitalId];
      if (next.length > 0) {
        localStorage.setItem('active_hospital', next[0]);
      }
      fetchUsers();
      return next;
    });
  };

  const handleTableHospitalAll = () => {
    if (selectedTableHospitals.length === managedHospitals.length) {
      setSelectedTableHospitals([]);
    } else {
      const all = managedHospitals.map(h => h._id);
      setSelectedTableHospitals(all);
      if (all.length > 0) {
        localStorage.setItem('active_hospital', all[0]);
      }
    }
    fetchUsers();
  };

  const fetchUsers = async () => {
    try {
      setIsLoading(true);
      setError('');
      const response: any = await apiService.getAllUsers();

      if (response.success && response.data) {
        const mappedUsers: UserRow[] = response.data.map((user: any) => ({
          id: user._id,
          role: user.role,
          fullName: user.full_name,
          displayName: user.full_name,
          phone: user.phone,
          email: user.email,
          addedOn: user.createdAt ? new Date(user.createdAt).toISOString().split('T')[0] : '',
          addedBy: user.created_by?.full_name || '—',
          isActive: user.is_active,
          hospitalId: user.hospital_id,
          lastLogin: user.last_login,
          specialty: user.speciality || '',
          department: user.department || '',
        }));
        setUsers(mappedUsers);
      }
    } catch (err: any) {
      setError(err.message || 'Failed to fetch users');
      console.error('Error fetching users:', err);
    } finally {
      setIsLoading(false);
    }
  };

  const handleAddUser = () => {
    setEditingUser(null);
    setUserDialogOpen(true);
  };

  const handleEditUser = async (user: any) => {
    try {
      setEditLoadingId(user.id);
      const response: any = await apiService.getUserById(user.id);
      if (response?.success && response?.data) {
        setEditingUser(response.data);
        setUserDialogOpen(true);
      } else {
        throw new Error('Failed to load user details');
      }
    } catch (err: any) {
      console.error('Error loading user details:', err);
      alert(err.message || 'Failed to load user details');
    } finally {
      setEditLoadingId(null);
    }
  };

  const handleDeleteUser = (user: any) => {
    setUserToDelete(user);
    setDeleteDialogOpen(true);
  };

  const confirmDelete = async () => {
    if (!userToDelete) return;

    try {
      setIsDeleting(true);
      await apiService.deleteUser(userToDelete.id);

      setUsers(users.filter((u: any) => u.id !== userToDelete.id));
      setDeleteDialogOpen(false);
      setUserToDelete(null);
      toast.success('User deleted successfully');
    } catch (err: any) {
      console.error('Error deleting user:', err);
      toast.error(err.message || 'Failed to delete user');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleResetPassword = (user: any) => {
    setResetTarget(user);
    setResetStage('confirm');
    setResetPassword('');
    setResetCopied(false);
  };

  const confirmResetPassword = async () => {
    if (!resetTarget) return;
    try {
      setIsResetting(true);
      const response: any = await apiService.resetUserPassword(resetTarget.id);
      const newPassword = response?.data?.new_password || '';
      setResetPassword(newPassword);
      setResetStage('result');
    } catch (err: any) {
      console.error('Error resetting password:', err);
      alert(err.message || 'Failed to reset password');
    } finally {
      setIsResetting(false);
    }
  };

  const closeResetDialog = () => {
    setResetTarget(null);
    setResetStage('confirm');
    setResetPassword('');
    setResetCopied(false);
  };

  const handleSaveUser = async (userData: any) => {
    if (userData.editingUserId) {
      if (userData.selectedHospitals && userData.selectedHospitals.length === 0) {
        throw new Error('Please select at least one hospital');
      }

      const updatePayload: any = {
        email: userData.email,
        full_name: userData.fullName,
        phone: userData.phone,
        role: userData.role,
        permissions: userData.permissions || [],
        hospital_ids: userData.selectedHospitals || [],
      };

      if (userData.role === 'doctor') {
        updatePayload.display_name = userData.displayName;
        updatePayload.speciality = userData.speciality;
        updatePayload.qualification = userData.qualification;
        updatePayload.medical_registration_number = userData.medicalRegNo;
        updatePayload.scope = userData.scope;
        updatePayload.available_days = userData.availableDays;
        updatePayload.available_times = (userData.availableTimes || []).map(
          (slot: TimeRange) => `${minutesToHHMM(slot.startMinutes)}-${minutesToHHMM(slot.endMinutes)}`
        );
        updatePayload.on_call = userData.onCall;
        updatePayload.doctor_note = userData.doctorNote;
      }

      await apiService.updateUser(userData.editingUserId, updatePayload);
      await fetchUsers();
      toast.success('User updated successfully');
      return;
    }

    if (userData.role === 'doctor') {
      if (userData.selectedHospitals && userData.selectedHospitals.length === 0) {
        throw new Error('Please select at least one hospital');
      }

      const targetHospitalId = userData.selectedHospitals?.[0] || localStorage.getItem('active_hospital') || undefined;

      // Use doctor-specific endpoint for doctors
      const doctorPayload = {
        email: userData.email,
        full_name: userData.fullName,
        phone: userData.phone,
        role: 'doctor',
        speciality: userData.speciality,
        qualification: userData.qualification,
        medical_registration_number: userData.medicalRegNo,
        scope: userData.scope,
        hospital_ids: userData.selectedHospitals || [],
        available_days: userData.availableDays,
        available_times: userData.availableTimes
          .filter((slot: any) => slot.startTime && slot.endTime)
          .map((slot: any) => ({ start: slot.startTime, end: slot.endTime })),
        on_call: userData.onCall,
        display_name: userData.displayName,
        doctor_note: userData.doctorNote,
        permissions: userData.permissions || [],
      };

      await apiService.createDoctor(doctorPayload, targetHospitalId);
    } else {
      const userPayload = {
        email: userData.email,
        full_name: userData.fullName,
        phone: userData.phone,
        role: userData.role,
        permissions: userData.permissions || [],
        password: userData.password || undefined,
        hospital_id: userData.activeHospitalId,
      };

      await apiService.createUser(userPayload);
    }

    await fetchUsers();
    toast.success('User created successfully');
  };

  const filteredUsers = users.filter(user => {
    const matchesSearch =
      user.fullName.toLowerCase().includes(searchQuery.toLowerCase()) ||
      user.email.toLowerCase().includes(searchQuery.toLowerCase()) ||
      (user.specialty && user.specialty.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (user.department && user.department.toLowerCase().includes(searchQuery.toLowerCase()));

    const matchesRole = roleFilter === 'all' || user.role === roleFilter;

    return matchesSearch && matchesRole;
  });

  const getRoleLabel = (roleValue: string) => {
    const role = USER_ROLES.find((entry) => entry.value === roleValue);
    return role ? role.label : roleValue;
  };

  const formatAddedDate = (dateString: string) => {
    if (!dateString) return '—';
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  };

  const userColumns = useMemo(
    () => [
      usersColumnHelper.accessor('fullName', {
        header: 'Name',
        enableSorting: true,
        cell: ({ row }) => {
          const user = row.original;
          const isCurrentUser = user.id === currentUser?._id;
          return (
            <div className="flex flex-col gap-1">
              <div className="flex items-center gap-2">
                <span>{user.fullName}</span>
                {isCurrentUser && (
                  <Badge className="bg-blue-100 text-blue-800 text-xs">You</Badge>
                )}
              </div>
              {user.note && <span className="text-[10px] text-gray-500">{user.note}</span>}
            </div>
          );
        },
      }),
      usersColumnHelper.accessor('role', {
        header: 'Role',
        enableSorting: true,
        cell: ({ row }) => (
          <Badge className={ROLE_COLORS[row.original.role as keyof typeof ROLE_COLORS]}>
            {getRoleLabel(row.original.role)}
          </Badge>
        ),
      }),
      usersColumnHelper.accessor('phone', { header: 'Phone Number', enableSorting: true }),
      usersColumnHelper.accessor('email', {
        header: 'Email',
        enableSorting: true,
        cell: ({ row }) => <span className="text-blue-600">{row.original.email}</span>,
      }),
      usersColumnHelper.accessor('addedOn', {
        header: 'Added On',
        enableSorting: true,
        cell: ({ row }) => <span>{formatAddedDate(row.original.addedOn)}</span>,
      }),
      usersColumnHelper.accessor('addedBy', {
        header: 'Added By',
        enableSorting: true,
        cell: ({ row }) => <span>{row.original.addedBy || '—'}</span>,
      }),
      usersColumnHelper.display({
        id: 'actions',
        header: 'Actions',
        enableSorting: false,
        cell: ({ row }) => {
          const user = row.original;
          const isCurrentUser = user.id === currentUser?._id;
          const canEdit = currentUser?.role === 'coordinator' || currentUser?.role === 'super_coordinator';
          return (
            <div className="flex items-center gap-0.5">
              {canEdit && (
                <button
                  type="button"
                  onClick={(event) => {
                    event.stopPropagation();
                    handleEditUser(user);
                  }}
                  disabled={editLoadingId === user.id}
                  className="h-7 w-7 inline-flex items-center justify-center rounded-md text-gray-500 hover:bg-blue-50 hover:text-blue-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  title="Edit user"
                  aria-label="Edit user"
                >
                  {editLoadingId === user.id ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <Pencil className="h-3.5 w-3.5" />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  handleResetPassword(user);
                }}
                disabled={isCurrentUser}
                className="h-7 w-7 inline-flex items-center justify-center rounded-md text-gray-500 hover:bg-amber-50 hover:text-amber-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                title={isCurrentUser ? 'Use the profile page to change your own password' : 'Reset password'}
                aria-label="Reset password"
              >
                <KeyRound className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation();
                  handleDeleteUser(user);
                }}
                disabled={isCurrentUser}
                className="h-7 w-7 inline-flex items-center justify-center rounded-md text-gray-500 hover:bg-red-50 hover:text-red-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                title={isCurrentUser ? 'You cannot delete yourself' : 'Delete user'}
                aria-label="Delete user"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          );
        },
      }),
    ],
    [currentUser?._id, currentUser?.role, editLoadingId, formatAddedDate, getRoleLabel, handleDeleteUser, handleResetPassword, handleEditUser]
  );

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-gray-50 p-2 space-y-2">

      <div className="space-y-6">
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Users className="h-4 w-4 text-gray-500" />
              <h2 className="text-sm font-semibold text-gray-800">
                All Users <span className="text-gray-400 font-normal">({filteredUsers.length})</span>
              </h2>
            </div>
            <div className="flex items-center gap-3">
              {currentUser?.role === 'super_coordinator' && managedHospitals.length > 0 && (
                <Popover open={tableHospitalOpen} onOpenChange={setTableHospitalOpen}>
                  <PopoverTrigger asChild>
                    <Button
                      variant="outline"
                      className="w-[220px] justify-between h-8 bg-white text-gray-900 text-xs"
                    >
                      <span className="truncate">
                        {selectedTableHospitals.length === 0
                          ? 'Select hospitals'
                          : selectedTableHospitals.length === managedHospitals.length
                            ? 'All Hospitals'
                            : selectedTableHospitals.length === 1
                              ? managedHospitals.find(h => h._id === selectedTableHospitals[0])?.name
                              : `${selectedTableHospitals.length} hospitals`}
                      </span>
                      <ChevronDown className="h-3 w-3 opacity-50 shrink-0" />
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-[220px] p-0" align="end">
                    <div className="max-h-[240px] overflow-y-auto p-1.5">
                      <label className="flex items-center gap-2 py-1.5 px-2 hover:bg-gray-50 rounded cursor-pointer">
                        <Checkbox
                          checked={selectedTableHospitals.length === managedHospitals.length && managedHospitals.length > 0}
                          onCheckedChange={handleTableHospitalAll}
                          className="h-3.5 w-3.5"
                        />
                        <span className="text-xs font-medium text-gray-900">All Hospitals</span>
                      </label>
                      <div className="h-px bg-gray-100 my-1" />
                      {managedHospitals.map((h) => (
                        <label
                          key={h._id}
                          className="flex items-center gap-2 py-1.5 px-2 hover:bg-gray-50 rounded cursor-pointer"
                        >
                          <Checkbox
                            checked={selectedTableHospitals.includes(h._id)}
                            onCheckedChange={() => handleTableHospitalToggle(h._id)}
                            className="h-3.5 w-3.5"
                          />
                          <span className="text-xs text-gray-700">{h.name}</span>
                        </label>
                      ))}
                    </div>
                  </PopoverContent>
                </Popover>
              )}

              <Select value={roleFilter} onValueChange={setRoleFilter}>
                <SelectTrigger className="w-48 bg-white! text-gray-900!">
                  <SelectValue placeholder="Filter by role" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All Roles</SelectItem>
                  {USER_ROLES.map(role => (
                    <SelectItem key={role.value} value={role.value}>{role.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>

              <div className="relative">
                <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-gray-400" />
                <input
                  type="text"
                  placeholder="Search users..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="h-8 w-56 pl-8 pr-3 text-xs bg-white border border-gray-300 rounded-md focus:outline-none focus:ring-1 focus:ring-gray-300"
                />
              </div>

              <Button
                onClick={handleAddUser}
                size="sm"
                className="h-8 gap-1.5 text-xs bg-black! text-white! hover:bg-gray-800!"
              >
                <Plus className="w-3.5 h-3.5" />
                Add User
              </Button>
            </div>
          </div>

          <div className="rounded-lg border border-gray-200 bg-white overflow-hidden">
            {isLoading ? (
              <div className="py-10 flex items-center justify-center gap-2 text-xs text-gray-500">
                <Loader2 className="h-4 w-4 animate-spin text-gray-400" />
                Loading users…
              </div>
            ) : error ? (
              <div className="py-10 flex flex-col items-center gap-2">
                <div className="text-red-600 text-xs bg-red-50 px-3 py-2 rounded-md max-w-md">{error}</div>
                <button
                  onClick={fetchUsers}
                  className="text-xs text-gray-600 underline hover:text-gray-900"
                >
                  Try Again
                </button>
              </div>
            ) : filteredUsers.length === 0 ? (
              <div className="py-10 flex flex-col items-center gap-1.5 text-gray-500">
                <Users className="h-6 w-6 text-gray-300" />
                <p className="text-xs">No users found</p>
                <p className="text-[11px] text-gray-400">Click "Add User" to create your first user</p>
              </div>
            ) : (
              <div className="px-3 py-3">
                <DataTable
                  data={filteredUsers}
                  columns={userColumns}
                  defaultPageSize={10}
                  pageSizeOptions={[10, 20, 50]}
                  rowClassName={(row) => (row.id === currentUser?._id ? 'ring-1 ring-blue-200' : '')}
                  showBorder={true}
                  containerClassName="flex flex-col gap-0"
                />
              </div>
            )}
          </div>
        </div>

        <UserDialog
          open={userDialogOpen}
          onOpenChange={(open: boolean) => {
            setUserDialogOpen(open);
            if (!open) setEditingUser(null);
          }}
          onSave={handleSaveUser}
          editUser={editingUser}
          currentRole={currentUser?.role}
          hospitals={managedHospitals}
        />

        <DeleteConfirmationModal
          open={deleteDialogOpen}
          onOpenChange={setDeleteDialogOpen}
          user={userToDelete}
          onConfirm={confirmDelete}
          isDeleting={isDeleting}
        />

        <Dialog open={!!resetTarget} onOpenChange={(o) => { if (!o) closeResetDialog(); }}>
          <DialogContent className="max-w-md [&>button]:bg-white! [&>button]:text-gray-500! [&>button]:hover:bg-white! [&>button]:hover:text-gray-700!">
            {resetStage === 'confirm' ? (
              <>
                <DialogHeader>
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-amber-100 rounded-full">
                      <KeyRound className="h-6 w-6 text-amber-600" />
                    </div>
                    <DialogTitle className="text-xl">Reset password</DialogTitle>
                  </div>
                  <DialogDescription className="pt-3">
                    Are you sure you want to reset this user's password? Their current password will stop working immediately.
                  </DialogDescription>
                </DialogHeader>

                {resetTarget && (
                  <div className="bg-gray-50 p-4 rounded-lg space-y-1.5">
                    <div className="text-sm"><span className="font-medium text-gray-700">Name: </span>{resetTarget.fullName}</div>
                    <div className="text-sm"><span className="font-medium text-gray-700">Email: </span>{resetTarget.email}</div>
                  </div>
                )}

                <div className="flex gap-2 justify-end pt-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={closeResetDialog}
                    className="bg-white! text-black! border-gray-300 hover:bg-gray-100!"
                    disabled={isResetting}
                  >
                    Cancel
                  </Button>
                  <Button
                    type="button"
                    onClick={confirmResetPassword}
                    className="bg-amber-600! text-white! hover:bg-amber-700!"
                    disabled={isResetting}
                  >
                    {isResetting ? (
                      <>
                        <Loader2 className="h-4 w-4 mr-2 animate-spin" />
                        Resetting...
                      </>
                    ) : (
                      'Yes, reset'
                    )}
                  </Button>
                </div>
              </>
            ) : (
              <>
                <DialogHeader>
                  <div className="flex items-center gap-3">
                    <div className="p-2 bg-emerald-100 rounded-full">
                      <Check className="h-6 w-6 text-emerald-600" />
                    </div>
                    <DialogTitle className="text-xl">New password</DialogTitle>
                  </div>
                  <DialogDescription className="pt-3">
                    Share this password with {resetTarget?.fullName || 'the user'}. It will not be shown again.
                  </DialogDescription>
                </DialogHeader>

                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <div className="flex items-center gap-2">
                    <code className="flex-1 font-mono text-lg tracking-wider text-gray-900 select-all break-all">
                      {resetPassword}
                    </code>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(resetPassword);
                          setResetCopied(true);
                          setTimeout(() => setResetCopied(false), 1500);
                        } catch {
                          /* ignore */
                        }
                      }}
                      className="inline-flex items-center gap-1 rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-xs font-medium text-gray-700 hover:bg-gray-100 transition-colors"
                    >
                      {resetCopied ? (
                        <>
                          <Check className="h-3.5 w-3.5 text-emerald-600" />
                          Copied
                        </>
                      ) : (
                        <>
                          <Copy className="h-3.5 w-3.5" />
                          Copy
                        </>
                      )}
                    </button>
                  </div>
                </div>

                <p className="text-xs text-amber-700 bg-amber-50 border border-amber-200 rounded-md px-3 py-2">
                  For security, store this somewhere safe or share it directly. We don't keep a plaintext copy.
                </p>

                <div className="flex justify-end pt-2">
                  <Button
                    type="button"
                    onClick={closeResetDialog}
                    className="bg-black! text-white! hover:bg-gray-800!"
                  >
                    Done
                  </Button>
                </div>
              </>
            )}
          </DialogContent>
        </Dialog>

        <div className="pt-6 mt-2 border-t border-gray-200">
          <InstitutionsManager />
        </div>
      </div>
    </div>
  );
};

export default UserCreate;
