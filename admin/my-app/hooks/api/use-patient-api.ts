import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { patientService } from "@/lib/api/services/patient.service";

export function usePatientsQuery() {
  return useQuery({
    queryKey: ["patients"],
    queryFn: () => patientService.getAll(),
  });
}

export function useAddPatientMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: patientService.addNew,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["patients"] });
    },
  });
}
