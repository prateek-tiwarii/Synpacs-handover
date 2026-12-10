import { apiClient } from "@/lib/api/client";
import type { ApiEnvelope, ExportPayload } from "@/lib/types/api";

export const exportService = {
  async create(payload: ExportPayload) {
    const response = await apiClient.post<ApiEnvelope<unknown>>("/export/", payload);
    return response.data.data;
  },

  async search(payload: ExportPayload) {
    const response = await apiClient.post<ApiEnvelope<unknown[]>>("/export/search", payload);
    return response.data.data;
  },

  async bookmarks(payload: ExportPayload) {
    const response = await apiClient.post<ApiEnvelope<unknown[]>>("/export/bookmarks", payload);
    return response.data.data;
  },

  async audit(payload: ExportPayload) {
    const response = await apiClient.post<ApiEnvelope<unknown[]>>("/export/audit", payload);
    return response.data.data;
  },
};
