import { getCookie, setCookie, removeCookie } from './cookies'

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL || 'http://localhost:8080'

interface LoginRequest {
  email: string
  password: string
}

interface LoginResponse {
  success: boolean
  message: string
  data?: {
    token: string
  }
  error?: string
}

interface HospitalStatsResponse {
  success: boolean
  message: string
  data: {
    total_assigned_cases: number
    total_unassigned_cases: number
    total_critical_cases: number
    total_reported_cases: number
    total_unreported_cases: number
    total_drafted_cases: number
  }
}

class ApiService {
  private baseUrl: string

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl
  }

  async login(credentials: LoginRequest) {
    const response = await fetch(`${this.baseUrl}/api/v1/auth/login`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(credentials),
    })

    const data: LoginResponse = await response.json()

    if (!response.ok) {
      throw new Error(data.message || 'Login failed')
    }

    if (data.success && data.data?.token) {
      // Cookie expires in 1 hour to match JWT token expiry
      setCookie('jwt', data.data.token, 1)
      return data
    }

    throw new Error('Invalid response from server')
  }

  async logout() {
    removeCookie('jwt')
    localStorage.clear()
  }

  getToken() {
    return getCookie('jwt')
  }

  isAuthenticated() {
    return !!this.getToken()
  }

  async request<T>(endpoint: string, options?: RequestInit) {
    const isFormData = options?.body instanceof FormData

    const response = await fetch(`${this.baseUrl}${endpoint}`, {
      ...options,
      headers: {
        ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
        'Authorization': `Bearer ${getCookie('jwt')}`,
        ...options?.headers,
      },
    })

    if (response.status === 401) {
      removeCookie('jwt')
      window.location.href = '/login'
      throw new Error('Unauthorized')
    }

    if (!response.ok) {
      const error = await response.json().catch(() => ({ message: 'Request failed' }))
      throw new Error(error.message || 'Request failed')
    }

    return response.json() as Promise<T>
  }

  async createUser(userData: { email: string; full_name: string; phone: string; role: string; password?: string; hospital_id?: string }) {
    return this.request('/api/v1/user/create-user', {
      method: 'POST',
      body: JSON.stringify(userData),
    })
  }

  async createDoctor(doctorData: {
    email: string;
    full_name: string;
    phone: string;
    role: string;
    speciality: string;
    qualification: string;
    medical_registration_number: string;
    scope: string;
    available_days: string[];
    available_times: Array<{ start: string; end: string }>;
    on_call: boolean;
    hospital_id?: string;
    hospital_ids?: string[];
    display_name?: string;
    doctor_note?: string;
  }, activeHospitalOverride?: string) {
    const activeHospital = activeHospitalOverride || doctorData.hospital_id || localStorage.getItem('active_hospital');
    return this.request('/api/v1/doctor/create-new', {
      method: 'POST',
      body: JSON.stringify({
        ...doctorData,
        active_hospital: activeHospital,
      }),
    })
  }

  async getAllUsers() {
    const hospitalId = localStorage.getItem('active_hospital')
    return this.request('/api/v1/user/get-all-users', {
      method: 'POST',
      body: JSON.stringify({ active_hospital: hospitalId }),
    })
  }

  async deleteUser(userId: string) {
    return this.request(`/api/v1/user/delete/${userId}`, {
      method: 'DELETE',
    })
  }

  async getUserById(userId: string) {
    return this.request(`/api/v1/user/${userId}`)
  }

  async updateUser(userId: string, userData: {
    email?: string;
    full_name?: string;
    phone?: string;
    role?: string;
    hospital_ids?: string[];
    display_name?: string;
    speciality?: string;
    qualification?: string;
    medical_registration_number?: string;
    scope?: string;
    available_days?: string[];
    available_times?: string[];
    on_call?: boolean;
    doctor_note?: string;
  }) {
    return this.request(`/api/v1/user/update/${userId}`, {
      method: 'PUT',
      body: JSON.stringify(userData),
    })
  }

  async getAllDoctors() {
    return this.request('/api/v1/doctor/get-all-doctors', {
      method: 'POST',
      body: JSON.stringify({ active_hospital: localStorage.getItem('active_hospital') }),
    })
  }

  async getAvailableDoctors() {
    const hospitalId = localStorage.getItem('active_hospital')
    return this.request('/api/v1/doctor/get-available-doctors', {
      method: 'POST',
      body: JSON.stringify({ active_hospital: hospitalId }),
    })
  }

  async heartbeat() {
    return this.request('/api/v1/presence/heartbeat', {
      method: 'POST',
      body: JSON.stringify({}),
    })
  }

  async getDoctorPresence(hospitalId?: string) {
    const hid = hospitalId ?? localStorage.getItem('active_hospital') ?? ''
    const qs = hid ? `?hospital_id=${encodeURIComponent(hid)}` : ''
    return this.request(`/api/v1/presence/doctors${qs}`)
  }

  async getPerformance(params: {
    group_by: 'doctor' | 'center'
    start_date: string
    end_date: string
    active_hospitals?: string[]
    doctor_ids?: string[]
  }) {
    return this.request('/api/v1/performance', {
      method: 'POST',
      body: JSON.stringify(params),
    })
  }

  async getDoctorSessions(doctorId: string, from?: string, to?: string, limit?: number) {
    const params = new URLSearchParams({ doctor_id: doctorId })
    if (from) params.set('from', from)
    if (to) params.set('to', to)
    if (limit != null) params.set('limit', String(limit))
    return this.request(`/api/v1/presence/sessions?${params.toString()}`)
  }

  /**
   * Best-effort offline signal for tab close / unload paths. Uses `keepalive`
   * so the request survives the page going away. If the browser still drops
   * it, the server-side reaper closes the session after the grace window.
   */
  markOfflineBeacon() {
    const token = getCookie('jwt')
    if (!token) return
    try {
      fetch(`${this.baseUrl}/api/v1/presence/offline`, {
        method: 'POST',
        keepalive: true,
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`,
        },
        body: JSON.stringify({}),
      }).catch(() => { /* unload — nothing to do */ })
    } catch {
      /* unload — nothing to do */
    }
  }

  async getDoctorsByHospital(hospitalId: string) {
    return this.request('/api/v1/doctor/get-all-doctors', {
      method: 'POST',
      body: JSON.stringify({ active_hospital: hospitalId }),
    })
  }

  // ---------- Automation rules ----------
  async listAutomationRules(hospitalId?: string) {
    const qs = hospitalId ? `?hospital_id=${encodeURIComponent(hospitalId)}` : '';
    return this.request(`/api/v1/automation/list${qs}`, { method: 'GET' });
  }

  async createAutomationRule(data: any) {
    return this.request('/api/v1/automation/create', {
      method: 'POST',
      body: JSON.stringify(data),
    });
  }

  async updateAutomationRule(id: string, data: any) {
    return this.request(`/api/v1/automation/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(data),
    });
  }

  async deleteAutomationRule(id: string) {
    return this.request(`/api/v1/automation/${id}`, { method: 'DELETE' });
  }

  async toggleAutomationRule(id: string, isActive?: boolean) {
    return this.request(`/api/v1/automation/${id}/toggle`, {
      method: 'PATCH',
      body: JSON.stringify(isActive === undefined ? {} : { is_active: isActive }),
    });
  }

  async updateDoctorNote(doctorUserId: string, note: string | null) {
    return this.request(`/api/v1/doctor/${doctorUserId}/note`, {
      method: 'PATCH',
      body: JSON.stringify({ note }),
    })
  }

  async getAllPacCases(page: number = 1, limit: number = 10, filters?: {
    start_date?: string;
    end_date?: string;
    patient_name?: string;
    body_part?: string;
    gender?: string;
    hospital?: string;
    modality?: string;
  }) {
    const requestBody: any = {
      active_hospital: localStorage.getItem('active_hospital'),
      page,
      limit,
    };

    if (filters) {
      requestBody.filters = filters;
    }

    return this.request('/api/v1/cases/get-all-cases', {
      method: 'POST',
      body: JSON.stringify(requestBody),
    })
  }

  async getRecentPatients() {
    const hospitalId = localStorage.getItem('active_hospital')
    return this.request('/api/v1/patient/get-all', {
      method: 'POST',
      body: JSON.stringify({ active_hospital: hospitalId }),
    })
  }

  async assignCaseToDoctor(case_id: string, assigned_to: string) {
    return this.request(`/api/v1/cases/assign-case`, {
      method: 'POST',
      body: JSON.stringify({ assigned_to: assigned_to, case_id: case_id }),
    })
  }

  async getAllManagedHospitals() {
    return this.request('/api/v1/auth/get-all-managed-hospitals', {
      method: 'GET',
    })
  }

  async updateProfile(profileData: {
    email: string;
    full_name?: string;
    phone: string;
    designation?: string;
    specialty?: string;
    license_number?: string;
    medical_registration_number?: string;
    timezone?: string;
    hospital_affiliations?: string[];
    avatar_url?: string;
  }): Promise<{ success: boolean; message: string; data: any }> {
    return this.request('/api/v1/user/update-profile', {
      method: 'PUT',
      body: JSON.stringify(profileData),
    })
  }

  async deleteReport(reportId: string): Promise<{ success: boolean; message: string; data: any }> {
    return this.request(`/api/v1/report/delete/${reportId}`, {
      method: 'DELETE',
    })
  }

  async updateReportIdentification(data: {
    display_name?: string;
    signature_placement?: 'bottom_right' | 'bottom_left';
    signature_url?: string;
    degree_images?: string[];
  }): Promise<{ success: boolean; message: string; data: any }> {
    return this.request('/api/v1/user/update-report-identification', {
      method: 'PUT',
      body: JSON.stringify(data),
    })
  }

  async updatePassword(passwordData: { old_password: string; new_password: string }) {
    return this.request('/api/v1/user/update-password', {
      method: 'PUT',
      body: JSON.stringify(passwordData),
    })
  }

  async resetUserPassword(userId: string) {
    return this.request<{
      success: boolean;
      message: string;
      data: { userId: string; email: string; full_name: string; new_password: string };
    }>(`/api/v1/user/${userId}/reset-password`, {
      method: 'POST',
    })
  }

  async uploadSignature(file: File): Promise<{ success: boolean; message: string; data: { signature_url: string; user: any } }> {
    const formData = new FormData()
    formData.append('signature', file)

    return this.request('/api/v1/user/upload-signature', {
      method: 'POST',
      body: formData,
    })
  }

  async uploadAvatar(file: File): Promise<{ success: boolean; message: string; data: { avatar_url: string; user: any } }> {
    const formData = new FormData()
    formData.append('avatar', file)

    return this.request('/api/v1/user/upload-avatar', {
      method: 'POST',
      body: formData,
    })
  }

  async uploadDegreeDocs(files: File[]): Promise<{ success: boolean; message: string; data: { degree_images: string[]; uploaded_urls: string[]; user: any } }> {
    const formData = new FormData()
    files.forEach((file) => formData.append('documents', file))

    return this.request('/api/v1/user/upload-degree-docs', {
      method: 'POST',
      body: formData,
    })
  }


  async getAssignedCases(filters?: any) {
    return this.request('/api/v1/cases/get-assigned-cases', {
      method: 'POST',
      body: JSON.stringify({ filters }),
    })
  }

  async getAllCases(page: number = 1, limit: number = 20) {
    const hospitalId = localStorage.getItem('active_hospital')
    return this.request('/api/v1/cases/get-all-cases', {
      method: 'POST',
      body: JSON.stringify({
        active_hospital: hospitalId,
        page,
        limit,
      }),
    })
  }

  async getAllCasesWithFilters(page: number = 1, limit: number = 20, filters: any = {}, hospitalIds?: string[]) {
    const hospitalPayload = hospitalIds && hospitalIds.length > 0
      ? { active_hospitals: hospitalIds }
      : { active_hospital: localStorage.getItem('active_hospital') };
    return this.request('/api/v1/cases/get-all-cases', {
      method: 'POST',
      body: JSON.stringify({
        ...hospitalPayload,
        page,
        limit,
        filters,
      }),
    })
  }

  async getPatientById(patientId: string) {
    return this.request(`/api/v1/patient/${patientId}`, {
      method: 'GET',
    })
  }

  async getPatientNotes(patientId: string) {
    return this.request(`/api/v1/patient/${patientId}/notes`, {
      method: 'GET',
    })
  }

  async addPatientNote(patientId: string, data: { note: string; flag_type: string; hospital_id?: string }) {
    return this.request(`/api/v1/patient/${patientId}/notes`, {
      method: 'POST',
      body: JSON.stringify(data),
    })
  }

  async updatePatientNote(patientId: string, noteId: string, data: { note: string; flag_type?: string }) {
    return this.request(`/api/v1/patient/${patientId}/notes/${noteId}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    })
  }

  async createCaseNote(caseId: string, noteData: { note: string; flag_type: string }) {
    return this.request(`/api/v1/cases/add-note`, {
      method: 'POST',
      body: JSON.stringify({ case_id: caseId, note: noteData.note, flag_type: noteData.flag_type }),
    })
  }

  async updateCaseNote(noteId: string, noteData: { note: string }) {
    return this.request(`/api/v1/cases/notes/${noteId}`, {
      method: 'PUT',
      body: JSON.stringify({ note: noteData.note }),
    })
  }

  async deletePatientDocument(patientId: string, docId: string) {
    return this.request(`/api/v1/patient/${patientId}/documents/${docId}`, {
      method: 'DELETE',
    })
  }

  async getCaseDocuments(caseId: string) {
    return this.request(`/api/v1/cases/${caseId}/documents`, { method: 'GET' })
  }

  async uploadCaseDocument(caseId: string, file: File) {
    const token = getCookie('jwt')
    const formData = new FormData()
    formData.append('file', file)

    const response = await fetch(`${this.baseUrl}/api/v1/cases/${caseId}/documents`, {
      method: 'POST',
      headers: {
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
      body: formData,
    })

    if (response.status === 401) {
      removeCookie('jwt')
      window.location.href = '/login'
      throw new Error('Unauthorized')
    }

    if (!response.ok) {
      const error = await response.json().catch(() => ({ message: 'Upload failed' }))
      throw new Error(error.message || 'Upload failed')
    }

    return response.json()
  }

  async deleteCaseDocument(caseId: string, docId: string) {
    return this.request(`/api/v1/cases/${caseId}/documents/${docId}`, {
      method: 'DELETE',
    })
  }

  async uploadPatientDocument(patientId: string, file: File, title: string, description: string) {
    const token = getCookie('jwt')
    const formData = new FormData()
    formData.append('file', file)
    formData.append('title', title)
    formData.append('description', description)

    const response = await fetch(`${this.baseUrl}/api/v1/patient/${patientId}/documents`, {
      method: 'POST',
      headers: {
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
      body: formData,
    })

    if (response.status === 401) {
      removeCookie('jwt')
      window.location.href = '/login'
      throw new Error('Unauthorized')
    }

    if (!response.ok) {
      const error = await response.json().catch(() => ({ message: 'Upload failed' }))
      throw new Error(error.message || 'Upload failed')
    }

    return response.json()
  }

  async getHospitalStats(startDate?: string, endDate?: string, hospitalIds?: string[]): Promise<HospitalStatsResponse> {
    return this.request<HospitalStatsResponse>('/api/v1/hospital/get-stats', {
      method: 'POST',
      body: JSON.stringify({
        ...(hospitalIds && hospitalIds.length > 0 ? { active_hospitals: hospitalIds } : {}),
        start_date: startDate,
        end_date: endDate,
      }),
    })
  }

  async bookmarkCase(caseId: string, note?: string) {
    return this.request('/api/v1/cases/bookmark', {
      method: 'POST',
      body: JSON.stringify({ case_id: caseId, ...(note ? { note } : {}) }),
    })
  }

  async deleteBookmark(caseId: string) {
    return this.request('/api/v1/cases/bookmark', {
      method: 'DELETE',
      body: JSON.stringify({ case_id: caseId }),
    })
  }

  async getBookmarkedCases() {
    return this.request('/api/v1/cases/bookmark?populate=notes,user_id,created_by', {
      method: 'GET',
    })
  }

  async getCaseById(caseId: string) {
    return this.request(`/api/v1/cases/${caseId}`, {
      method: 'GET',
    })
  }

  async createShareLink(caseId: string): Promise<{
    success: boolean;
    data: { token: string; path: string };
  }> {
    return this.request(`/api/v1/cases/${caseId}/share-link`, {
      method: 'POST',
    })
  }

  // Public (unauthenticated) fetch for shared case viewer.
  async getPublicCaseByToken(token: string) {
    const response = await fetch(`${this.baseUrl}/api/v1/public/viewer/${token}`, {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    })
    if (!response.ok) {
      const error = await response.json().catch(() => ({ message: 'Request failed' }))
      throw new Error(error.message || 'Request failed')
    }
    return response.json()
  }

  /** Download case DICOM as ZIP (original images only; excludes generated MPR/MIP). Returns blob and filename (patient name + date from server). */
  async exportCaseDicomZip(caseId: string): Promise<{ blob: Blob; filename: string }> {
    const token = getCookie('jwt')
    const res = await fetch(`${this.baseUrl}/api/v1/cases/${caseId}/export-dicom-zip`, {
      method: 'GET',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: 'Export failed' }))
      throw new Error(err?.error || err?.message || 'Export failed')
    }
    const disposition = res.headers.get('Content-Disposition')
    const match = disposition?.match(/filename="?([^"]+)"?/)
    const filename = match?.[1]?.trim() || `export_${caseId}_${new Date().toISOString().slice(0, 10)}.zip`
    const blob = await res.blob()
    return { blob, filename }
  }

  async getSeriesImages(seriesId: string) {
    return this.request(`/api/v1/series/${seriesId}/instances`, {
      method: 'GET',
    })
  }

  async getImageUrl(s3Key: string): Promise<{ success: boolean; data: { url: string } }> {
    return this.request(`/api/v1/images/presigned-url`, {
      method: 'POST',
      body: JSON.stringify({ s3_key: s3Key }),
    })
  }

  async getInstanceDicomUrl(instanceUid: string): Promise<{ success: boolean; data: { url: string } }> {
    return this.request(`/api/v1/instances/${instanceUid}/dicom`, {
      method: 'GET',
    })
  }

  async createReport(reportData: {
    case_id: string;
    patient_id: string;
    assigned_to?: string;
    hospital_id?: string;
    content: Record<string, any>;
    content_html: string;
    content_plain_text: string;
    title: string;
    template_id?: string;
    impression?: string;
  }) {
    return this.request('/api/v1/reports', {
      method: 'POST',
      body: JSON.stringify(reportData),
    })
  }

  async updateReport(reportId: string, reportData: {
    content?: Record<string, any>;
    content_html?: string;
    content_plain_text?: string;
    title?: string;
    change_description?: string;
    reporting_status?: string; // e.g., 'draft', 'drafted', 'reviewed', 'signed_off'
  }) {
    return this.request(`/api/v1/reports/${reportId}`, {
      method: 'PUT',
      body: JSON.stringify(reportData),
    })
  }

  async getReportByCase(caseId: string) {
    return this.request(`/api/v1/reports/case/${caseId}`, {
      method: 'GET',
    })
  }

  async getReportsByCaseAll(caseId: string) {
    return this.request(`/api/v1/reports/case/${caseId}/all`, {
      method: 'GET',
    })
  }

  async getReportById(reportId: string) {
    return this.request(`/api/v1/reports/${reportId}`, {
      method: 'GET',
    })
  }

  async getReportsByPatient(patientId: string) {
    return this.request(`/api/v1/reports/patient/${patientId}`, {
      method: 'GET',
    })
  }

  async signOffReport(reportId: string) {
    return this.request(`/api/v1/reports/${reportId}/signoff`, {
      method: 'PUT',
    })
  }

  async addAddendum(reportId: string, addendumData: {
    addendum_text: string;
    content?: Record<string, any>;
    content_html?: string;
    content_plain_text?: string;
  }) {
    return this.request(`/api/v1/reports/${reportId}/addendum`, {
      method: 'POST',
      body: JSON.stringify(addendumData),
    })
  }

  async downloadReport(reportId: string) {
    return this.request(`/api/v1/reports/${reportId}/download`, {
      method: 'GET',
    })
  }

  async getPatientsByCenter(centerId: string) {
    return this.request(`/api/v1/doctor/center/${centerId}/patients`, {
      method: 'GET',
    })
  }
  async getAllPatients(activeHospital: string, page: number = 1, limit: number = 20) {
    return this.request('/api/v1/patient/get-all', {
      method: 'POST',
      body: JSON.stringify({
        active_hospital: activeHospital,
        page,
        limit
      })
    });
  }

  // Export API - Downloads file as blob
  async exportData(payload: {
    exportType: 'search' | 'bookmarks' | 'audit';
    fileFormat: 'excel' | 'csv';
    columns: string[];
    active_hospital?: string;
    searchFilters?: {
      minAge?: number;
      maxAge?: number;
      startDate?: string;
      endDate?: string;
      modality?: string;
      sex?: string | null;
      centerId?: string | null;
      reportedOnly?: boolean;
    };
    bookmarkOptions?: {
      caseIds: string[];
      includeNotes: boolean;
      startDate?: string;
      endDate?: string;
    };
    auditFilters?: {
      startDate: string;
      endDate: string;
      modalities: string[];
    };
  }): Promise<Blob> {
    const token = getCookie('jwt')

    const response = await fetch(`${this.baseUrl}/api/v1/export`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(payload),
    })

    if (response.status === 401) {
      removeCookie('jwt')
      window.location.href = '/login'
      throw new Error('Unauthorized')
    }

    if (!response.ok) {
      const error = await response.json().catch(() => ({ message: 'Export failed' }))
      const message =
        error?.message ||
        error?.error?.message ||
        'Export failed'
      throw new Error(message)
    }

    return response.blob()
  }

  // Helper to trigger file download from blob
  downloadBlob(blob: Blob, filename: string) {
    const url = window.URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = filename
    document.body.appendChild(link)
    link.click()
    document.body.removeChild(link)
    window.URL.revokeObjectURL(url)
  }

  async updateCase(caseId: string, caseData: {
    accession_number?: string;
    body_part?: string;
    description?: string;
    case_type?: string;
  }, patientHistoryFiles?: File[]) {
    const token = getCookie('jwt')

    // If there are files to upload, use FormData
    if (patientHistoryFiles && patientHistoryFiles.length > 0) {
      const formData = new FormData()

      // Add metadata fields
      if (caseData.accession_number) formData.append('accession_number', caseData.accession_number)
      if (caseData.body_part) formData.append('body_part', caseData.body_part)
      if (caseData.description) formData.append('description', caseData.description)
      if (caseData.case_type) formData.append('case_type', caseData.case_type)

      // Add patient history files
      patientHistoryFiles.forEach(file => {
        formData.append('patient_history', file)
      })

      const response = await fetch(`${this.baseUrl}/api/v1/cases/update/${caseId}`, {
        method: 'PUT',
        headers: {
          ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
        },
        body: formData,
      })

      if (response.status === 401) {
        removeCookie('jwt')
        window.location.href = '/login'
        throw new Error('Unauthorized')
      }

      if (!response.ok) {
        const error = await response.json().catch(() => ({ message: 'Update failed' }))
        throw new Error(error.message || 'Update failed')
      }

      return response.json()
    }

    // If no files, use JSON request
    const response = await fetch(`${this.baseUrl}/api/v1/cases/update/${caseId}`, {
      method: 'PUT',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      },
      body: JSON.stringify(caseData),
    })

    if (response.status === 401) {
      removeCookie('jwt')
      window.location.href = '/login'
      throw new Error('Unauthorized')
    }

    if (!response.ok) {
      const error = await response.json().catch(() => ({ message: 'Update failed' }))
      throw new Error(error.message || 'Update failed')
    }

    return response.json()
  }

  async deleteCase(caseId: string) {
    return this.request(`/api/v1/cases/${caseId}`, {
      method: 'DELETE',
    })
  }
}

export const apiService = new ApiService(API_BASE_URL)
