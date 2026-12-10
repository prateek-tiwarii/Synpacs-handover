import { apiClient } from "@/lib/api/client";
import type { ApiEnvelope, AppUser, CreateUserPayload } from "@/lib/types/api";

export const userService = {
  async createUser(payload: CreateUserPayload) {
    const response = await apiClient.post<ApiEnvelope<AppUser>>("/user/create-user", payload);
    return response.data.data;
  },

  async getAllUsers(payload?: { active_hospital?: string }) {
    const response = await apiClient.post<ApiEnvelope<AppUser[]>>(
      "/user/get-all-users",
      payload ?? {}
    );
    return response.data.data;
  },

  async deleteUser(userId: string) {
    const response = await apiClient.delete<ApiEnvelope<unknown>>(`/user/delete/${userId}`);
    return response.data.data;
  },

  async updateProfile(payload: Record<string, unknown>) {
    const response = await apiClient.put<ApiEnvelope<AppUser>>("/user/update-profile", payload);
    return response.data.data;
  },

  async updateReportIdentification(payload: Record<string, unknown>) {
    const response = await apiClient.put<ApiEnvelope<unknown>>(
      "/user/update-report-identification",
      payload
    );
    return response.data.data;
  },

  async updatePassword(payload: Record<string, unknown>) {
    const response = await apiClient.put<ApiEnvelope<unknown>>("/user/update-password", payload);
    return response.data.data;
  },

  async uploadSignature(file: File) {
    const formData = new FormData();
    formData.append("signature", file);

    const response = await apiClient.post<ApiEnvelope<unknown>>("/user/upload-signature", formData, {
      headers: {
        "Content-Type": "multipart/form-data",
      },
    });

    return response.data.data;
  },
};
