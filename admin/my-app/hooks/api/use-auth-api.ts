import { useMutation, useQuery } from "@tanstack/react-query";

import { authService } from "@/lib/api/services/auth.service";
import type { AuthLoginRequest } from "@/lib/types/api";

export function useLoginMutation() {
  return useMutation({
    mutationFn: (payload: AuthLoginRequest) => authService.login(payload),
  });
}

export function useManagedHospitalsQuery(enabled = true) {
  return useQuery({
    queryKey: ["managed-hospitals"],
    queryFn: async () => {
      try {
        return await authService.getAllManagedHospitals();
      } catch {
        return authService.getUserHospitals();
      }
    },
    enabled,
  });
}
