import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { hospitalService } from "@/lib/api/services/hospital.service";
import type { CreateHospitalPayload } from "@/lib/types/api";

export function useHospitalStatsQuery(activeHospitalId?: string) {
  return useQuery({
    queryKey: ["hospital-stats", activeHospitalId],
    queryFn: () =>
      hospitalService.getStats(activeHospitalId ? { active_hospital: activeHospitalId } : undefined),
    enabled: Boolean(activeHospitalId),
  });
}

export function useAddHospitalMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateHospitalPayload) => hospitalService.addNewHospital(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["managed-hospitals"] });
    },
  });
}
