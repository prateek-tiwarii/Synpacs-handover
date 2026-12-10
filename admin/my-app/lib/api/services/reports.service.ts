import { apiClient } from "@/lib/api/client";
import type { ApiEnvelope } from "@/lib/types/api";

export const reportsService = {
  async create(payload: Record<string, unknown>) {
    const response = await apiClient.post<ApiEnvelope<unknown>>("/reports/", payload);
    return response.data.data;
  },

  async list(payload?: Record<string, unknown>) {
    const response = await apiClient.post<ApiEnvelope<unknown[]>>("/reports/list", payload ?? {});
    return response.data.data;
  },

  async getCaseReport(caseId: string) {
    const response = await apiClient.get<ApiEnvelope<unknown>>(`/reports/case/${caseId}`);
    return response.data.data;
  },

  async getAllCaseReports(caseId: string) {
    const response = await apiClient.get<ApiEnvelope<unknown[]>>(`/reports/case/${caseId}/all`);
    return response.data.data;
  },

  async getPatientReports(patientId: string) {
    const response = await apiClient.get<ApiEnvelope<unknown[]>>(`/reports/patient/${patientId}`);
    return response.data.data;
  },

  async getVersion(id: string, versionNumber: number) {
    const response = await apiClient.get<ApiEnvelope<unknown>>(
      `/reports/${id}/versions/${versionNumber}`
    );
    return response.data.data;
  },

  async getVersions(id: string) {
    const response = await apiClient.get<ApiEnvelope<unknown[]>>(`/reports/${id}/versions`);
    return response.data.data;
  },

  async download(id: string) {
    const response = await apiClient.get(`/reports/${id}/download`, { responseType: "blob" });
    return response.data;
  },

  async getById(id: string) {
    const response = await apiClient.get<ApiEnvelope<unknown>>(`/reports/${id}`);
    return response.data.data;
  },

  async update(id: string, payload: Record<string, unknown>) {
    const response = await apiClient.put<ApiEnvelope<unknown>>(`/reports/${id}`, payload);
    return response.data.data;
  },

  async review(id: string, payload: Record<string, unknown>) {
    const response = await apiClient.put<ApiEnvelope<unknown>>(`/reports/${id}/review`, payload);
    return response.data.data;
  },

  async signoff(id: string, payload: Record<string, unknown>) {
    const response = await apiClient.put<ApiEnvelope<unknown>>(`/reports/${id}/signoff`, payload);
    return response.data.data;
  },

  async addendum(id: string, payload: Record<string, unknown>) {
    const response = await apiClient.post<ApiEnvelope<unknown>>(`/reports/${id}/addendum`, payload);
    return response.data.data;
  },

  async delete(id: string) {
    const response = await apiClient.delete<ApiEnvelope<unknown>>(`/reports/${id}`);
    return response.data.data;
  },
};
