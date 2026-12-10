import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { reportsService } from "@/lib/api/services/reports.service";

export function useReportsQuery() {
  return useQuery({
    queryKey: ["reports"],
    queryFn: () => reportsService.list(),
  });
}

export function useCreateReportMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: reportsService.create,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["reports"] });
    },
  });
}
