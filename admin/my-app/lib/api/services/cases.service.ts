import { apiClient } from "@/lib/api/client";
import type { ApiEnvelope, AssignCasePayload } from "@/lib/types/api";

export const casesService = {
  async getAllCases(payload?: Record<string, unknown>) {
    const response = await apiClient.post<ApiEnvelope<unknown[]>>(
      "/cases/get-all-cases",
      payload ?? {}
    );
    return response.data.data;
  },

  async assignCase(payload: AssignCasePayload) {
    const response = await apiClient.post<ApiEnvelope<unknown>>("/cases/assign-case", payload);
    return response.data.data;
  },

  async getAssignedCases(payload?: Record<string, unknown>) {
    const response = await apiClient.post<ApiEnvelope<unknown[]>>(
      "/cases/get-assigned-cases",
      payload ?? {}
    );
    return response.data.data;
  },

  async addNote(payload: Record<string, unknown>) {
    const response = await apiClient.post<ApiEnvelope<unknown>>("/cases/add-note", payload);
    return response.data.data;
  },

  async updateNote(noteId: string, payload: Record<string, unknown>) {
    const response = await apiClient.put<ApiEnvelope<unknown>>(`/cases/notes/${noteId}`, payload);
    return response.data.data;
  },

  async bookmarkCase(payload: Record<string, unknown>) {
    const response = await apiClient.post<ApiEnvelope<unknown>>("/cases/bookmark", payload);
    return response.data.data;
  },

  async removeBookmark(payload: Record<string, unknown>) {
    const response = await apiClient.delete<ApiEnvelope<unknown>>("/cases/bookmark", { data: payload });
    return response.data.data;
  },

  async getBookmarks() {
    const response = await apiClient.get<ApiEnvelope<unknown[]>>("/cases/bookmark");
    return response.data.data;
  },

  async updateCase(caseId: string, patientHistoryFiles: File[]) {
    const formData = new FormData();
    patientHistoryFiles.forEach((file) => formData.append("patient_history", file));

    const response = await apiClient.put<ApiEnvelope<unknown>>(`/cases/update/${caseId}`, formData, {
      headers: {
        "Content-Type": "multipart/form-data",
      },
    });
    return response.data.data;
  },

  async exportDicomZip(caseId: string) {
    const response = await apiClient.get(`/cases/${caseId}/export-dicom-zip`, {
      responseType: "blob",
    });
    return response.data;
  },

  async getById(caseId: string) {
    const response = await apiClient.get<ApiEnvelope<unknown>>(`/cases/${caseId}`);
    return response.data.data;
  },
};
