export type UserRole =
  | "super_coordinator"
  | "coordinator"
  | "doctor"
  | "frontdesk"
  | "billing"
  | "accounts";

export interface ApiEnvelope<T> {
  success: boolean;
  message?: string;
  data: T;
}

export interface AuthLoginRequest {
  email: string;
  password: string;
}

export interface AuthLoginResponse {
  token: string;
}

export interface ManagedHospital {
  _id: string;
  name: string;
  address?: string;
  phone?: string;
  pac_name?: string;
  email?: string;
  subscription?: "basic" | "premium" | "enterprise";
  [key: string]: unknown;
}

export interface AppUser {
  _id: string;
  email: string;
  full_name: string;
  phone?: string;
  role: UserRole;
  active_hospital?: string;
  hospital_id?: string[] | ManagedHospital[];
  [key: string]: unknown;
}

export interface CreateHospitalPayload {
  name: string;
  address: string;
  phone: string;
  pac_name?: string;
  email?: string;
  subscription?: "basic" | "premium" | "enterprise";
}

export interface HospitalStatsPayload {
  active_hospital?: string;
}

export interface DoctorAvailability {
  available_days: string[];
  available_times: string[];
  on_call?: boolean;
}

export interface CreateDoctorPayload {
  email: string;
  full_name: string;
  phone: string;
  speciality: string;
  qualification: string;
  medical_registration_number: string;
  scope: string;
  active_hospital?: string;
  availability?: DoctorAvailability[];
}

export interface CreateUserPayload {
  email: string;
  full_name: string;
  phone: string;
  role: UserRole;
  speciality?: string;
  available_days?: string[];
  available_times?: string[];
  qualification?: string;
  medical_registration_number?: string;
  scope?: string;
}

export interface UploadSignaturePayload {
  signature: File;
}

export interface AddPatientPayload {
  [key: string]: unknown;
}

export interface AddPatientNotePayload {
  note: string;
  [key: string]: unknown;
}

export interface AssignCasePayload {
  [key: string]: unknown;
}

export interface ExportPayload {
  [key: string]: unknown;
}
