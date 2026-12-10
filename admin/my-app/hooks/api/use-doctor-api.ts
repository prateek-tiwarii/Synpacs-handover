import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { doctorService } from "@/lib/api/services/doctor.service";
import type { CreateDoctorPayload } from "@/lib/types/api";

export function useDoctorsQuery(activeHospitalId?: string) {
  return useQuery({
    queryKey: ["doctors", activeHospitalId],
    queryFn: () =>
      doctorService.getAllDoctors(activeHospitalId ? { active_hospital: activeHospitalId } : undefined),
    enabled: Boolean(activeHospitalId),
  });
}

export function useCreateDoctorMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateDoctorPayload) => doctorService.createNew(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["doctors"] });
      void queryClient.invalidateQueries({ queryKey: ["users"] });
    },
  });
}
