import axios from "axios";

import { clearToken, getToken } from "@/lib/auth/token";

const baseURL = `${process.env.NEXT_PUBLIC_API_BASE_URL ?? "http://localhost:5000"}/api/v1`;

export const apiClient = axios.create({
  baseURL,
  headers: {
    "Content-Type": "application/json",
  },
});

apiClient.interceptors.request.use((config) => {
  const token = getToken();
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

apiClient.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error?.response?.status === 401 && typeof window !== "undefined") {
      clearToken();
      window.localStorage.removeItem("admin_portal_user");
      window.localStorage.removeItem("admin_portal_hospital");
      window.location.href = "/login";
    }
    return Promise.reject(error);
  }
);
