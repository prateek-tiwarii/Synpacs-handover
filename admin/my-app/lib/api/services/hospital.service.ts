import { apiClient } from "@/lib/api/client";
import type {
  ApiEnvelope,
  CreateHospitalPayload,
  HospitalStatsPayload,
  ManagedHospital,
} from "@/lib/types/api";

export const hospitalService = {
  async addNewHospital(payload: CreateHospitalPayload) {
    const response = await apiClient.post<ApiEnvelope<ManagedHospital>>(
      "/hospital/add-new-hospital",
      payload
    );
    return response.data.data;
  },

  async getStats(payload?: HospitalStatsPayload) {
    const response = await apiClient.post<ApiEnvelope<Record<string, unknown>>>(
      "/hospital/get-stats",
      payload ?? {}
    );
    return response.data.data;
  },
};
