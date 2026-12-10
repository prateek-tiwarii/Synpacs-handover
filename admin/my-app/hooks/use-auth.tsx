"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";

import { authService } from "@/lib/api/services/auth.service";
import { parseApiError } from "@/lib/api/error";
import { clearToken, getToken, setToken } from "@/lib/auth/token";
import type { AppUser, ManagedHospital } from "@/lib/types/api";

interface AuthContextType {
  user: AppUser | null;
  hospitals: ManagedHospital[];
  activeHospitalId: string;
  isAuthenticated: boolean;
  isBootstrapping: boolean;
  login: (token: string) => Promise<void>;
  logout: () => void;
  setActiveHospitalId: (hospitalId: string) => void;
  refreshSession: () => Promise<void>;
}

const AuthContext = createContext<AuthContextType | null>(null);

const USER_STORAGE_KEY = "admin_portal_user";
const ACTIVE_HOSPITAL_KEY = "admin_portal_hospital";

function getStoredHospitalId() {
  if (typeof window === "undefined") {
    return "";
  }
  return window.localStorage.getItem(ACTIVE_HOSPITAL_KEY) ?? "";
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AppUser | null>(null);
  const [hospitals, setHospitals] = useState<ManagedHospital[]>([]);
  const [activeHospitalId, setActiveHospitalIdState] = useState("");
  const [isBootstrapping, setIsBootstrapping] = useState(true);

  const setActiveHospitalId = useCallback((hospitalId: string) => {
    setActiveHospitalIdState(hospitalId);
    if (typeof window !== "undefined") {
      window.localStorage.setItem(ACTIVE_HOSPITAL_KEY, hospitalId);
    }
  }, []);

  const loadHospitals = useCallback(async () => {
    try {
      return await authService.getAllManagedHospitals();
    } catch {
      return authService.getUserHospitals();
    }
  }, []);

  const refreshSession = useCallback(async () => {
    const token = getToken();
    if (!token) {
      setUser(null);
      setHospitals([]);
      setActiveHospitalIdState("");
      return;
    }

    const resolvedHospital = getStoredHospitalId();
    const [nextUser, nextHospitals] = await Promise.all([
      authService.getUser(resolvedHospital || undefined),
      loadHospitals(),
    ]);

    setUser(nextUser);
    setHospitals(nextHospitals ?? []);

    const fallbackHospital =
      resolvedHospital ||
      (nextHospitals?.length ? (nextHospitals[0]?._id ?? "") : "") ||
      (typeof nextUser.active_hospital === "string" ? nextUser.active_hospital : "");

    setActiveHospitalId(fallbackHospital);

    if (typeof window !== "undefined") {
      window.localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(nextUser));
    }
  }, [loadHospitals, setActiveHospitalId]);

  const login = useCallback(async (token: string) => {
    setToken(token);
    await refreshSession();
  }, [refreshSession]);

  const logout = useCallback(() => {
    clearToken();
    if (typeof window !== "undefined") {
      window.localStorage.removeItem(USER_STORAGE_KEY);
      window.localStorage.removeItem(ACTIVE_HOSPITAL_KEY);
    }
    setUser(null);
    setHospitals([]);
    setActiveHospitalIdState("");
  }, []);

  useEffect(() => {
    const bootstrap = async () => {
      try {
        await refreshSession();
      } catch (error) {
        console.error(parseApiError(error));
        logout();
      } finally {
        setIsBootstrapping(false);
      }
    };

    bootstrap();
  }, [logout, refreshSession]);

  const value = useMemo<AuthContextType>(
    () => ({
      user,
      hospitals,
      activeHospitalId,
      isAuthenticated: Boolean(user && getToken()),
      isBootstrapping,
      login,
      logout,
      setActiveHospitalId,
      refreshSession,
    }),
    [activeHospitalId, hospitals, isBootstrapping, login, logout, refreshSession, setActiveHospitalId, user]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return context;
}
