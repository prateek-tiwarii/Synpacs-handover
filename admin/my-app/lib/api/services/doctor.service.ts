import { apiClient } from "@/lib/api/client";
import type { ApiEnvelope, AppUser, CreateDoctorPayload } from "@/lib/types/api";

export const doctorService = {
  async health() {
    const response = await apiClient.get("/doctor/health");
    return response.data;
  },

  async createNew(payload: CreateDoctorPayload) {
    const response = await apiClient.post<ApiEnvelope<AppUser>>("/doctor/create-new", payload);
    return response.data.data;
  },

  async getAllDoctors(payload?: { active_hospital?: string }) {
    const response = await apiClient.post<ApiEnvelope<AppUser[]>>(
      "/doctor/get-all-doctors",
      payload ?? {}
    );
    return response.data.data;
  },

  async getAssignedPatients() {
    const response = await apiClient.get<ApiEnvelope<unknown[]>>("/doctor/assigned-patients");
    return response.data.data;
  },

  async getAvailableDoctors(payload?: { active_hospital?: string }) {
    const response = await apiClient.post<ApiEnvelope<AppUser[]>>(
      "/doctor/get-available-doctors",
      payload ?? {}
    );
    return response.data.data;
  },

  async getCenterPatients(centerId: string) {
    const response = await apiClient.get<ApiEnvelope<unknown[]>>(`/doctor/center/${centerId}/patients`);
    return response.data.data;
  },

  async uploadSignature(file: File) {
    const formData = new FormData();
    formData.append("signature", file);

    const response = await apiClient.post<ApiEnvelope<unknown>>("/doctor/upload-signature", formData, {
      headers: {
        "Content-Type": "multipart/form-data",
      },
    });

    return response.data.data;
  },
};
