import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { casesService } from "@/lib/api/services/cases.service";

export function useCasesQuery() {
  return useQuery({
    queryKey: ["cases"],
    queryFn: () => casesService.getAllCases(),
  });
}

export function useAssignCaseMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: casesService.assignCase,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["cases"] });
    },
  });
}
