import { apiClient } from "@/lib/api/client";

import type { AddPatientPayload, AddPatientNotePayload, ApiEnvelope } from "@/lib/types/api";

export const patientService = {
  async addNew(payload: AddPatientPayload) {
    const response = await apiClient.post<ApiEnvelope<unknown>>("/patient/add-new", payload);
    return response.data.data;
  },

  async getAll(payload?: Record<string, unknown>) {
    const response = await apiClient.post<ApiEnvelope<unknown[]>>("/patient/get-all", payload ?? {});
    return response.data.data;
  },

  async getBookmarkedCases() {
    const response = await apiClient.get<ApiEnvelope<unknown[]>>("/patient/get-bookmarked-cases");
    return response.data.data;
  },

  async getById(patientId: string) {
    const response = await apiClient.get<ApiEnvelope<unknown>>(`/patient/${patientId}`);
    return response.data.data;
  },

  async assignToDoctor(patientId: string, payload: Record<string, unknown>) {
    const response = await apiClient.put<ApiEnvelope<unknown>>(
      `/patient/assign-to-doctor/${patientId}`,
      payload
    );
    return response.data.data;
  },

  async addNote(patientId: string, payload: AddPatientNotePayload) {
    const response = await apiClient.post<ApiEnvelope<unknown>>(`/patient/${patientId}/notes`, payload);
    return response.data.data;
  },

  async addDocument(patientId: string, file: File) {
    const formData = new FormData();
    formData.append("file", file);

    const response = await apiClient.post<ApiEnvelope<unknown>>(
      `/patient/${patientId}/documents`,
      formData,
      {
        headers: {
          "Content-Type": "multipart/form-data",
        },
      }
    );

    return response.data.data;
  },
};
