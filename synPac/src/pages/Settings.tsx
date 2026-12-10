import React, { useState, useEffect, useCallback, useRef } from 'react';

import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { useUser } from '@/hooks/useUser';
import { Loader2, Save, User, Lock, Bell, PenTool, Upload, X, Sun, Moon, Monitor, FileText, Camera } from 'lucide-react';
import { useAppDispatch, useAppSelector } from '@/store/hooks';
import { updateUser } from '@/store/authSlice';
import { setTheme } from '@/store/themeSlice';
import { apiService } from '@/lib/api';

const SPECIALTIES = [
  'General Radiology',
  'Neuroradiology',
  'Musculoskeletal Radiology',
  'Pediatric Radiology',
  'Interventional Radiology',
  'Cardiac Radiology',
  'Thoracic Radiology',
  'Abdominal Radiology',
  'Breast Imaging',
  'Nuclear Medicine',
  'Emergency Radiology',
  'Oncologic Imaging',
  'Vascular and Interventional Radiology',
];

const TIMEZONES = [
  { value: 'Asia/Kolkata', label: 'Asia/Kolkata (IST)' },
  { value: 'UTC', label: 'UTC' },
  { value: 'America/New_York', label: 'America/New_York (EST/EDT)' },
  { value: 'America/Chicago', label: 'America/Chicago (CST/CDT)' },
  { value: 'America/Denver', label: 'America/Denver (MST/MDT)' },
  { value: 'America/Los_Angeles', label: 'America/Los_Angeles (PST/PDT)' },
  { value: 'Europe/London', label: 'Europe/London (GMT/BST)' },
  { value: 'Europe/Paris', label: 'Europe/Paris (CET/CEST)' },
  { value: 'Asia/Dubai', label: 'Asia/Dubai (GST)' },
  { value: 'Asia/Singapore', label: 'Asia/Singapore (SGT)' },
  { value: 'Asia/Tokyo', label: 'Asia/Tokyo (JST)' },
  { value: 'Australia/Sydney', label: 'Australia/Sydney (AEST/AEDT)' },
];

const SIGNATURE_PLACEMENTS = [
  { value: 'bottom_right', label: 'Bottom Right' },
  { value: 'bottom_left', label: 'Bottom Left' },
];

interface DragDropZoneProps {
  onFileSelect: (file: File) => void;
  currentUrl?: string;
  onClear?: () => void;
  label: string;
  acceptedTypes?: string;
}

const DragDropZone: React.FC<DragDropZoneProps> = ({ 
  onFileSelect, 
  currentUrl, 
  onClear, 
  label,
  acceptedTypes = "image/*"
}) => {
  const [isDragging, setIsDragging] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(currentUrl || null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setPreviewUrl(currentUrl || null);
  }, [currentUrl]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  }, []);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    
    const files = e.dataTransfer.files;
    if (files.length > 0) {
      const file = files[0];
      if (file.type.startsWith('image/')) {
        onFileSelect(file);
        const reader = new FileReader();
        reader.onload = (e) => {
          setPreviewUrl(e.target?.result as string);
        };
        reader.readAsDataURL(file);
      }
    }
  }, [onFileSelect]);

  const handleFileInput = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      const file = files[0];
      onFileSelect(file);
      const reader = new FileReader();
      reader.onload = (e) => {
        setPreviewUrl(e.target?.result as string);
      };
      reader.readAsDataURL(file);
    }
  }, [onFileSelect]);

  const handleClear = useCallback(() => {
    setPreviewUrl(null);
    if (onClear) onClear();
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, [onClear]);

  return (
    <div className="space-y-2">
      <Label className="text-sm font-medium text-gray-700">{label}</Label>
      {previewUrl ? (
        <div className="relative border border-gray-200 rounded-lg p-4 bg-gray-50">
          <button
            onClick={handleClear}
            className="absolute top-2 right-2 p-1 bg-white rounded-full shadow-sm hover:bg-gray-100 border border-gray-200"
          >
            <X className="w-4 h-4 text-gray-600" />
          </button>
          <img 
            src={previewUrl} 
            alt="Preview" 
            className="max-h-32 object-contain mx-auto"
          />
        </div>
      ) : (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`
            border-2 border-dashed rounded-lg p-8 text-center cursor-pointer
            transition-colors duration-200
            ${isDragging 
              ? 'border-black bg-gray-50' 
              : 'border-gray-300 hover:border-gray-400 bg-white'
            }
          `}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept={acceptedTypes}
            onChange={handleFileInput}
            className="hidden"
          />
          <Upload className="w-8 h-8 mx-auto mb-2 text-gray-400" />
          <p className="text-sm text-gray-600">
            <span className="font-medium text-black">Click to upload</span> or drag and drop
          </p>
          <p className="text-xs text-gray-500 mt-1">
            PNG, JPG, GIF up to 5MB
          </p>
        </div>
      )}
    </div>
  );
};

const Settings = () => {
  const { user, loading } = useUser();
  const dispatch = useAppDispatch();
  const theme = useAppSelector((state) => state.theme.theme);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingSignature, setIsUploadingSignature] = useState(false);
  const [isUploadingAvatar, setIsUploadingAvatar] = useState(false);
  const [isUploadingDocs, setIsUploadingDocs] = useState(false);
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const docsInputRef = useRef<HTMLInputElement>(null);

  // Profile Form State
  const [profileData, setProfileData] = useState({
    fullName: '',
    email: '',
    phone: '',
    designation: '',
    specialty: '',
    licenseNumber: '',
    timezone: 'Asia/Kolkata',
    hospitalAffiliations: [] as string[],
    avatarUrl: '',
  });

  // Report Identification State
  const [reportData, setReportData] = useState({
    displayName: '',
    signaturePlacement: 'bottom_right' as 'bottom_right' | 'bottom_left',
    signatureUrl: '',
    degreeImages: [] as string[],
  });

  // Signature file state
  const [signatureFile, setSignatureFile] = useState<File | null>(null);

  // Password Form State
  const [passwordData, setPasswordData] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
  });

  // Notification States
  const [emailNotifications, setEmailNotifications] = useState(true);
  const [caseUpdates, setCaseUpdates] = useState(true);
  const [systemAlerts, setSystemAlerts] = useState(true);

  useEffect(() => {
    if (user) {
      setProfileData({
        fullName: user.full_name || '',
        email: user.email || '',
        phone: user.phone || '',
        designation: user.designation || '',
        specialty: user.specialty || '',
        licenseNumber: user.medical_registration_number || user.license_number || '',
        timezone: user.timezone || 'Asia/Kolkata',
        hospitalAffiliations: user.hospital_affiliations || [],
        avatarUrl: user.avatar_url || '',
      });
      setReportData({
        displayName: user.display_name || '',
        signaturePlacement: user.signature_placement || 'bottom_right',
        signatureUrl: user.signature_url || '',
        degreeImages: user.degree_images || [],
      });
    }
  }, [user]);

  const handleProfileUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);

    try {
      const response = await apiService.updateProfile({
        email: profileData.email,
        phone: profileData.phone,
        specialty: profileData.specialty,
        timezone: profileData.timezone,
        hospital_affiliations: profileData.hospitalAffiliations,
        avatar_url: profileData.avatarUrl,
      });

      dispatch(updateUser(response.data));
      alert('Profile updated successfully');
    } catch (error) {
      console.error('Failed to update profile', error);
      alert(error instanceof Error ? error.message : 'Failed to update profile');
    } finally {
      setIsSaving(false);
    }
  };

  const handleAvatarSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      alert('Please select an image file');
      return;
    }

    setIsUploadingAvatar(true);
    try {
      const response = await apiService.uploadAvatar(file);
      setProfileData(prev => ({ ...prev, avatarUrl: response.data.avatar_url }));
      dispatch(updateUser(response.data.user));
    } catch (error) {
      console.error('Failed to upload profile picture', error);
      alert(error instanceof Error ? error.message : 'Failed to upload profile picture');
    } finally {
      setIsUploadingAvatar(false);
      if (avatarInputRef.current) avatarInputRef.current.value = '';
    }
  };

  const handleDegreeDocsSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsUploadingDocs(true);
    try {
      const response = await apiService.uploadDegreeDocs(Array.from(files));
      setReportData(prev => ({ ...prev, degreeImages: response.data.degree_images }));
      dispatch(updateUser(response.data.user));
    } catch (error) {
      console.error('Failed to upload documents', error);
      alert(error instanceof Error ? error.message : 'Failed to upload documents');
    } finally {
      setIsUploadingDocs(false);
      if (docsInputRef.current) docsInputRef.current.value = '';
    }
  };

  const handleRemoveDegreeDoc = async (url: string) => {
    const updated = reportData.degreeImages.filter(u => u !== url);
    setReportData(prev => ({ ...prev, degreeImages: updated }));
    try {
      const response = await apiService.updateReportIdentification({
        display_name: reportData.displayName,
        signature_placement: reportData.signaturePlacement,
        signature_url: reportData.signatureUrl,
        degree_images: updated,
      });
      dispatch(updateUser(response.data));
    } catch (error) {
      console.error('Failed to remove document', error);
      alert(error instanceof Error ? error.message : 'Failed to remove document');
      // Revert on failure
      setReportData(prev => ({ ...prev, degreeImages: reportData.degreeImages }));
    }
  };

  const handleSignatureFileSelect = (file: File) => {
    setSignatureFile(file);
  };

  const handleSignatureClear = () => {
    setSignatureFile(null);
    setReportData(prev => ({ ...prev, signatureUrl: '' }));
  };

  const handleUploadSignature = async () => {
    if (!signatureFile) return;
    
    setIsUploadingSignature(true);
    try {
      const response = await apiService.uploadSignature(signatureFile);
      setReportData(prev => ({ ...prev, signatureUrl: response.data.signature_url }));
      dispatch(updateUser(response.data.user));
      setSignatureFile(null);
      alert('Signature uploaded successfully');
    } catch (error) {
      console.error('Failed to upload signature', error);
      alert(error instanceof Error ? error.message : 'Failed to upload signature');
    } finally {
      setIsUploadingSignature(false);
    }
  };

  const handleReportIdentificationUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSaving(true);

    try {
      const response = await apiService.updateReportIdentification({
        display_name: reportData.displayName,
        signature_placement: reportData.signaturePlacement,
        signature_url: reportData.signatureUrl,
        degree_images: reportData.degreeImages,
      });

      dispatch(updateUser(response.data));
      alert('Report identification settings updated successfully');
    } catch (error) {
      console.error('Failed to update report identification', error);
      alert(error instanceof Error ? error.message : 'Failed to update report identification');
    } finally {
      setIsSaving(false);
    }
  };

  const handlePasswordUpdate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (passwordData.newPassword !== passwordData.confirmPassword) {
      alert("New passwords don't match");
      return;
    }

    setIsSaving(true);
    try {
      await apiService.updatePassword({
        old_password: passwordData.currentPassword,
        new_password: passwordData.newPassword
      });
      alert('Password updated successfully');
      setPasswordData({ currentPassword: '', newPassword: '', confirmPassword: '' });
    } catch (error) {
      console.error('Failed to update password', error);
      alert(error instanceof Error ? error.message : 'Failed to update password');
    } finally {
      setIsSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-[calc(100vh-4rem)]">
        <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
      </div>
    );
  }

  const TABS = [
    { value: 'personal', label: 'Personal Information', Icon: User },
    { value: 'appearance', label: 'Appearance', Icon: Monitor },
    { value: 'report', label: 'Report Identification', Icon: PenTool },
    { value: 'credentials', label: 'Degrees & Documents', Icon: FileText },
    { value: 'security', label: 'Login and Security', Icon: Lock },
    { value: 'notifications', label: 'Notifications', Icon: Bell },
  ] as const;

  return (
    <div className="min-h-[calc(100vh-4rem)] bg-gray-50 p-6">
      <div className="max-w-5xl mx-auto">
        <div className="mb-6">
          <h1 className="text-2xl font-semibold text-gray-900">Settings</h1>
          <p className="text-sm text-gray-500 mt-1">
            Manage your account settings and preferences
          </p>
        </div>

        <Tabs
          defaultValue="personal"
          orientation="vertical"
          className="flex flex-col md:flex-row gap-6"
        >
          <aside className="md:w-64 shrink-0">
            <TabsList className="flex h-auto w-full flex-row md:flex-col items-stretch justify-start gap-1 overflow-x-auto rounded-lg border border-gray-200 bg-white p-2 md:sticky md:top-6">
              {TABS.map(({ value, label, Icon }) => (
                <TabsTrigger
                  key={value}
                  value={value}
                  className="w-full justify-start gap-3 whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium text-gray-600 transition-colors hover:bg-gray-100 data-[state=active]:bg-gray-900 data-[state=active]:text-white data-[state=active]:shadow-sm"
                >
                  <Icon className="h-4 w-4 shrink-0" />
                  <span>{label}</span>
                </TabsTrigger>
              ))}
            </TabsList>
          </aside>

          <div className="min-w-0 flex-1">
            {/* Personal Information Section */}
            <TabsContent value="personal" className="mt-0">
              <Card className="border border-gray-200 shadow-sm">
                <CardHeader className="border-b border-gray-100 bg-gray-50/50 py-4 px-6">
                  <div className="flex items-center gap-3">
                    <User className="w-5 h-5 text-gray-600" />
                    <CardTitle className="text-base font-semibold">Personal Information</CardTitle>
                  </div>
                </CardHeader>
                <CardContent className="p-6">
                  <form onSubmit={handleProfileUpdate} className="space-y-6">
                    <div className="flex items-center gap-6">
                      <div className="relative">
                        <Avatar className="h-20 w-20 border border-gray-200">
                          <AvatarImage src={profileData.avatarUrl} />
                          <AvatarFallback className="bg-gray-100 text-lg font-medium text-gray-600">
                            {profileData.fullName.split(' ').map(n => n[0]).join('').toUpperCase().slice(0, 2)}
                          </AvatarFallback>
                        </Avatar>
                        <button
                          type="button"
                          onClick={() => avatarInputRef.current?.click()}
                          disabled={isUploadingAvatar}
                          className="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border border-gray-200 bg-white text-gray-700 shadow-sm transition-colors hover:bg-gray-100 disabled:opacity-60"
                          aria-label="Change profile picture"
                        >
                          {isUploadingAvatar ? (
                            <Loader2 className="h-3.5 w-3.5 animate-spin" />
                          ) : (
                            <Camera className="h-3.5 w-3.5" />
                          )}
                        </button>
                        <input
                          ref={avatarInputRef}
                          type="file"
                          accept="image/*"
                          onChange={handleAvatarSelect}
                          className="hidden"
                        />
                      </div>
                      <div className="space-y-1">
                        <h3 className="font-medium text-gray-900">Profile Picture</h3>
                        <p className="text-sm text-gray-500">JPG, GIF or PNG. Max size of 5MB</p>
                        <button
                          type="button"
                          onClick={() => avatarInputRef.current?.click()}
                          disabled={isUploadingAvatar}
                          className="text-sm font-medium text-gray-900 underline-offset-2 hover:underline disabled:opacity-60"
                        >
                          {isUploadingAvatar ? 'Uploading…' : 'Upload new picture'}
                        </button>
                      </div>
                    </div>

                    <div className="space-y-4">
                      <div className="space-y-2">
                        <Label htmlFor="fullName" className="text-sm font-medium text-gray-700">
                          Full Name <span className="text-red-500">*</span>
                        </Label>
                        <Input
                          id="fullName"
                          value={profileData.fullName}
                          placeholder="Dr. John Doe"
                          className="h-10 bg-gray-50 cursor-not-allowed"
                          required
                          disabled
                        />
                        <p className="text-[11px] text-gray-400">Contact admin to change your name</p>
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="designation" className="text-sm font-medium text-gray-700">
                          Designation
                        </Label>
                        <Input
                          id="designation"
                          value={profileData.designation}
                          placeholder="Senior Radiologist"
                          className="h-10 bg-gray-50 cursor-not-allowed"
                          disabled
                        />
                        <p className="text-[11px] text-gray-400">Contact admin to change your designation</p>
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="specialty" className="text-sm font-medium text-gray-700">
                          Specialty
                        </Label>
                        <Select
                          value={profileData.specialty}
                          onValueChange={(value) => setProfileData({ ...profileData, specialty: value })}
                        >
                          <SelectTrigger id="specialty" className="h-10">
                            <SelectValue placeholder="Select specialty" />
                          </SelectTrigger>
                          <SelectContent>
                            {SPECIALTIES.map((specialty) => (
                              <SelectItem key={specialty} value={specialty}>
                                {specialty}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="email" className="text-sm font-medium text-gray-700">
                          Contact Email <span className="text-red-500">*</span>
                        </Label>
                        <Input
                          id="email"
                          type="email"
                          value={profileData.email}
                          onChange={(e) => setProfileData({ ...profileData, email: e.target.value })}
                          placeholder="doctor@hospital.com"
                          className="h-10"
                          required
                        />
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="phone" className="text-sm font-medium text-gray-700">
                          Phone Number
                        </Label>
                        <Input
                          id="phone"
                          value={profileData.phone}
                          onChange={(e) => setProfileData({ ...profileData, phone: e.target.value })}
                          placeholder="+91 9876543210"
                          className="h-10"
                        />
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="license" className="text-sm font-medium text-gray-700">
                          Medical Registration / License No. <span className="text-red-500">*</span>
                        </Label>
                        <Input
                          id="license"
                          value={profileData.licenseNumber}
                          placeholder="MCI-12345"
                          className="h-10 bg-gray-50 cursor-not-allowed"
                          required
                          disabled
                        />
                        <p className="text-[11px] text-gray-400">Contact admin to change your registration number</p>
                      </div>

                      <div className="space-y-2">
                        <Label htmlFor="timezone" className="text-sm font-medium text-gray-700">
                          Time Zone
                        </Label>
                        <Select
                          value={profileData.timezone}
                          onValueChange={(value) => setProfileData({ ...profileData, timezone: value })}
                        >
                          <SelectTrigger id="timezone" className="h-10">
                            <SelectValue placeholder="Select timezone" />
                          </SelectTrigger>
                          <SelectContent>
                            {TIMEZONES.map((tz) => (
                              <SelectItem key={tz.value} value={tz.value}>
                                {tz.label}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                    </div>

                    <div className="flex justify-end">
                      <Button type="submit" disabled={isSaving} size="sm" className="bg-black text-white hover:bg-gray-800">
                        {isSaving ? (
                          <>
                            <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                            Saving...
                          </>
                        ) : (
                          <>
                            <Save className="mr-2 h-4 w-4" />
                            Save Changes
                          </>
                        )}
                      </Button>
                    </div>
                  </form>
                </CardContent>
              </Card>
            </TabsContent>

            {/* Appearance Section */}
            <TabsContent value="appearance" className="mt-0">
              <Card className="border border-gray-200 shadow-sm">
                <CardHeader className="border-b border-gray-100 bg-gray-50/50 py-4 px-6">
                  <div className="flex items-center gap-3">
                    <Monitor className="w-5 h-5 text-gray-600" />
                    <CardTitle className="text-base font-semibold">Appearance</CardTitle>
                  </div>
                </CardHeader>
                <CardContent className="p-6">
            <div className="space-y-2">
              <Label className="text-sm font-medium text-gray-700">Theme</Label>
              <p className="text-xs text-gray-500">
                Choose how SynPACS looks. The viewer keeps its own dark background regardless of this setting.
              </p>
              <div className="grid grid-cols-2 gap-3 pt-2">
                {([
                  { value: 'light', label: 'Light', Icon: Sun },
                  { value: 'dark', label: 'Dark', Icon: Moon },
                ] as const).map(({ value, label, Icon }) => {
                  const active = theme === value;
                  return (
                    <button
                      key={value}
                      type="button"
                      onClick={() => dispatch(setTheme(value))}
                      className={`flex items-center gap-3 px-4 py-3 rounded-lg border text-left transition-colors ${
                        active
                          ? 'border-black bg-gray-900 text-white'
                          : 'border-gray-200 bg-white text-gray-700 hover:bg-gray-50'
                      }`}
                      aria-pressed={active}
                    >
                      <Icon className={`h-4 w-4 ${active ? 'text-white' : 'text-gray-600'}`} />
                      <div className="flex-1">
                        <div className="text-sm font-medium">{label}</div>
                        <div className={`text-xs ${active ? 'text-gray-300' : 'text-gray-500'}`}>
                          {value === 'light' ? 'Bright interface' : 'Dim interface'}
                        </div>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>
                </CardContent>
              </Card>
            </TabsContent>

            {/* Report Identification Section */}
            <TabsContent value="report" className="mt-0">
              <Card className="border border-gray-200 shadow-sm">
          <CardHeader className="border-b border-gray-100 bg-gray-50/50 py-4 px-6">
            <div className="flex items-center gap-3">
              <PenTool className="w-5 h-5 text-gray-600" />
              <CardTitle className="text-base font-semibold">Report Identification</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="p-6">
            <form onSubmit={handleReportIdentificationUpdate} className="space-y-6">
              <div className="space-y-2">
                <Label htmlFor="displayName" className="text-sm font-medium text-gray-700">
                  Display Name
                </Label>
                <Textarea
                  id="displayName"
                  value={reportData.displayName}
                  onChange={(e) => setReportData({ ...reportData, displayName: e.target.value })}
                  placeholder="How your name appears on reports"
                  rows={4}
                  className="min-h-[6rem] resize-y"
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="signaturePlacement" className="text-sm font-medium text-gray-700">
                  Default Signature Placement
                </Label>
                <Select
                  value={reportData.signaturePlacement}
                  onValueChange={(value: 'bottom_right' | 'bottom_left') => setReportData({ ...reportData, signaturePlacement: value })}
                >
                  <SelectTrigger id="signaturePlacement" className="h-10">
                    <SelectValue placeholder="Select placement" />
                  </SelectTrigger>
                  <SelectContent>
                    {SIGNATURE_PLACEMENTS.map((placement) => (
                      <SelectItem key={placement.value} value={placement.value}>
                        {placement.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Signature Upload with Drag and Drop */}
              <DragDropZone
                label="Signature Image"
                onFileSelect={handleSignatureFileSelect}
                currentUrl={reportData.signatureUrl}
                onClear={handleSignatureClear}
              />

              {signatureFile && (
                <div className="flex justify-end">
                  <Button
                    type="button"
                    onClick={handleUploadSignature}
                    disabled={isUploadingSignature}
                    size="sm"
                    className="bg-black text-white hover:bg-gray-800"
                  >
                    {isUploadingSignature ? (
                      <>
                        <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                        Uploading...
                      </>
                    ) : (
                      <>
                        <Upload className="mr-2 h-4 w-4" />
                        Upload Signature
                      </>
                    )}
                  </Button>
                </div>
              )}

              {/* Hidden input for signature_url to be included in form */}
              <input 
                type="hidden" 
                value={reportData.signatureUrl} 
                onChange={() => {}}
              />

              <div className="flex justify-end pt-2">
                <Button type="submit" disabled={isSaving} size="sm" className="bg-black text-white hover:bg-gray-800">
                  {isSaving ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Save className="mr-2 h-4 w-4" />
                      Save Changes
                    </>
                  )}
                </Button>
              </div>
            </form>
                </CardContent>
              </Card>
            </TabsContent>

            {/* Degrees & Documents Section */}
            <TabsContent value="credentials" className="mt-0">
              <Card className="border border-gray-200 shadow-sm">
                <CardHeader className="border-b border-gray-100 bg-gray-50/50 py-4 px-6">
                  <div className="flex items-center gap-3">
                    <FileText className="w-5 h-5 text-gray-600" />
                    <CardTitle className="text-base font-semibold">Degrees &amp; Documents</CardTitle>
                  </div>
                </CardHeader>
                <CardContent className="p-6">
                  <div className="space-y-6">
                    <div className="space-y-1">
                      <h3 className="font-medium text-gray-900">Credential Documents</h3>
                      <p className="text-sm text-gray-500">
                        Upload your degree certificates, medical registration, or other credentials.
                        Accepted formats: images, PDF, and Word documents (max 10MB each).
                      </p>
                    </div>

                    <div
                      onClick={() => !isUploadingDocs && docsInputRef.current?.click()}
                      className={`border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors duration-200 ${
                        isUploadingDocs
                          ? 'border-gray-300 bg-gray-50 cursor-not-allowed'
                          : 'border-gray-300 hover:border-gray-400 bg-white'
                      }`}
                    >
                      <input
                        ref={docsInputRef}
                        type="file"
                        multiple
                        accept="image/*,application/pdf,.doc,.docx,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                        onChange={handleDegreeDocsSelect}
                        className="hidden"
                      />
                      {isUploadingDocs ? (
                        <>
                          <Loader2 className="w-8 h-8 mx-auto mb-2 text-gray-400 animate-spin" />
                          <p className="text-sm text-gray-600">Uploading documents…</p>
                        </>
                      ) : (
                        <>
                          <Upload className="w-8 h-8 mx-auto mb-2 text-gray-400" />
                          <p className="text-sm text-gray-600">
                            <span className="font-medium text-black">Click to upload</span> or drag and drop
                          </p>
                          <p className="text-xs text-gray-500 mt-1">
                            Images, PDF, DOC, DOCX up to 10MB
                          </p>
                        </>
                      )}
                    </div>

                    <div className="space-y-2">
                      <Label className="text-sm font-medium text-gray-700">
                        Uploaded Documents ({reportData.degreeImages.length})
                      </Label>
                      {reportData.degreeImages.length === 0 ? (
                        <p className="text-sm text-gray-500 py-4 text-center border border-dashed border-gray-200 rounded-lg">
                          No documents uploaded yet.
                        </p>
                      ) : (
                        <ul className="divide-y divide-gray-100 rounded-lg border border-gray-200">
                          {reportData.degreeImages.map((url) => {
                            const fileName = decodeURIComponent(url.split('/').pop() || 'document');
                            const isImage = /\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(url);
                            return (
                              <li key={url} className="flex items-center gap-3 p-3">
                                <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded border border-gray-200 bg-gray-50">
                                  {isImage ? (
                                    <img src={url} alt={fileName} className="h-full w-full object-cover" />
                                  ) : (
                                    <FileText className="h-5 w-5 text-gray-500" />
                                  )}
                                </div>
                                <a
                                  href={url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="flex-1 min-w-0 truncate text-sm text-gray-700 hover:text-black hover:underline"
                                  title={fileName}
                                >
                                  {fileName}
                                </a>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveDegreeDoc(url)}
                                  className="p-1.5 rounded-full text-gray-500 hover:bg-gray-100 hover:text-red-600"
                                  aria-label="Remove document"
                                >
                                  <X className="h-4 w-4" />
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </TabsContent>

            {/* Login and Security Section */}
            <TabsContent value="security" className="mt-0">
              <Card className="border border-gray-200 shadow-sm">
          <CardHeader className="border-b border-gray-100 bg-gray-50/50 py-4 px-6">
            <div className="flex items-center gap-3">
              <Lock className="w-5 h-5 text-gray-600" />
              <CardTitle className="text-base font-semibold">Login and Security</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="p-6">
            <form onSubmit={handlePasswordUpdate} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="currentPassword" className="text-sm font-medium text-gray-700">Current Password</Label>
                <Input
                  id="currentPassword"
                  type="password"
                  value={passwordData.currentPassword}
                  onChange={(e) => setPasswordData({ ...passwordData, currentPassword: e.target.value })}
                  placeholder="Enter current password"
                  className="h-10"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="newPassword" className="text-sm font-medium text-gray-700">New Password</Label>
                <Input
                  id="newPassword"
                  type="password"
                  value={passwordData.newPassword}
                  onChange={(e) => setPasswordData({ ...passwordData, newPassword: e.target.value })}
                  placeholder="Enter new password"
                  className="h-10"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="confirmPassword" className="text-sm font-medium text-gray-700">Confirm New Password</Label>
                <Input
                  id="confirmPassword"
                  type="password"
                  value={passwordData.confirmPassword}
                  onChange={(e) => setPasswordData({ ...passwordData, confirmPassword: e.target.value })}
                  placeholder="Confirm new password"
                  className="h-10"
                />
              </div>

              <div className="flex justify-end pt-2">
                <Button type="submit" disabled={isSaving} size="sm" className="bg-black text-white hover:bg-gray-800">
                  {isSaving ? (
                    <>
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                      Updating...
                    </>
                  ) : (
                    <>
                      <Save className="mr-2 h-4 w-4" />
                      Update Password
                    </>
                  )}
                </Button>
              </div>
            </form>
                </CardContent>
              </Card>
            </TabsContent>

            {/* Notifications Section */}
            <TabsContent value="notifications" className="mt-0">
              <Card className="border border-gray-200 shadow-sm">
          <CardHeader className="border-b border-gray-100 bg-gray-50/50 py-4 px-6">
            <div className="flex items-center gap-3">
              <Bell className="w-5 h-5 text-gray-600" />
              <CardTitle className="text-base font-semibold">Notifications</CardTitle>
            </div>
          </CardHeader>
          <CardContent className="p-6">
            <div className="space-y-4">
              <div className="flex items-center justify-between py-2">
                <div>
                  <h4 className="text-sm font-medium text-gray-900">Email Notifications</h4>
                  <p className="text-xs text-gray-500 mt-0.5">Receive email notifications for important updates</p>
                </div>
                <Switch
                  checked={emailNotifications}
                  onCheckedChange={setEmailNotifications}
                />
              </div>
              <div className="flex items-center justify-between py-2">
                <div>
                  <h4 className="text-sm font-medium text-gray-900">Case Updates</h4>
                  <p className="text-xs text-gray-500 mt-0.5">Get notified when cases are assigned or updated</p>
                </div>
                <Switch
                  checked={caseUpdates}
                  onCheckedChange={setCaseUpdates}
                />
              </div>
              <div className="flex items-center justify-between py-2">
                <div>
                  <h4 className="text-sm font-medium text-gray-900">System Alerts</h4>
                  <p className="text-xs text-gray-500 mt-0.5">Receive alerts about system maintenance and updates</p>
                </div>
                <Switch
                  checked={systemAlerts}
                  onCheckedChange={setSystemAlerts}
                />
              </div>
            </div>
                </CardContent>
              </Card>
            </TabsContent>
          </div>
        </Tabs>
      </div>
    </div>
  );
};

export default Settings;
