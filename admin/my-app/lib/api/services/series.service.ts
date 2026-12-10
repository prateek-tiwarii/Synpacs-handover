import { apiClient } from "@/lib/api/client";
import type { ApiEnvelope } from "@/lib/types/api";

export const seriesService = {
  async getSeries() {
    const response = await apiClient.get<ApiEnvelope<unknown[]>>("/series/");
    return response.data.data;
  },

  async getInstanceDicom(seriesId: string, instanceId: string) {
    const response = await apiClient.get(`/series/${seriesId}/instances/${instanceId}/dicom`, {
      responseType: "blob",
    });
    return response.data;
  },

  async getSeriesInstances(seriesId: string) {
    const response = await apiClient.get<ApiEnvelope<unknown[]>>(`/series/${seriesId}/instances`);
    return response.data.data;
  },

  async getMiddleInstance(seriesId: string) {
    const response = await apiClient.get<ApiEnvelope<unknown>>(`/series/${seriesId}/middle-instance`);
    return response.data.data;
  },

  async getInstanceByUid(instanceUid: string) {
    const response = await apiClient.get(`/instances/${instanceUid}/dicom`, {
      responseType: "blob",
    });
    return response.data;
  },
};
