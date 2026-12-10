import { apiClient } from "@/lib/api/client";
import type {
  ApiEnvelope,
  AppUser,
  AuthLoginRequest,
  AuthLoginResponse,
  ManagedHospital,
} from "@/lib/types/api";

export const authService = {
  async login(payload: AuthLoginRequest) {
    const response = await apiClient.post<ApiEnvelope<AuthLoginResponse>>("/auth/login", payload);
    return response.data.data;
  },

  async getUser(hospitalId?: string) {
    const response = await apiClient.get<ApiEnvelope<AppUser>>("/auth/get-user", {
      params: hospitalId ? { hospital_id: hospitalId } : undefined,
    });
    return response.data.data;
  },

  async getUserHospitals() {
    const response = await apiClient.get<ApiEnvelope<ManagedHospital[]>>("/auth/get-user-hospitals");
    return response.data.data;
  },

  async getAllManagedHospitals() {
    const response = await apiClient.get<ApiEnvelope<ManagedHospital[]>>(
      "/auth/get-all-managed-hospitals"
    );
    return response.data.data;
  },

  async attachHospital(payload: { userId: string; hospitalId: string }) {
    const response = await apiClient.post<ApiEnvelope<unknown>>("/auth/attach-hospital", payload);
    return response.data.data;
  },
};
