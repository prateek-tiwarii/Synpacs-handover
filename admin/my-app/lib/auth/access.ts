import type { AppUser } from "@/lib/types/api";

export function hasCoordinatorAccess(user: AppUser | null): boolean {
  return user?.role === "super_coordinator" || user?.role === "coordinator";
}

export function hasSuperCoordinatorAccess(user: AppUser | null): boolean {
  return user?.role === "super_coordinator";
}
