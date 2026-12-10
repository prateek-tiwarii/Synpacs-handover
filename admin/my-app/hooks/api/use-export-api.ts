import { useMutation, useQuery } from "@tanstack/react-query";

import { exportService } from "@/lib/api/services/export.service";

export function useExportSearchQuery(payload: Record<string, unknown> = {}) {
  return useQuery({
    queryKey: ["exports", payload],
    queryFn: () => exportService.search(payload),
  });
}

export function useCreateExportMutation() {
  return useMutation({
    mutationFn: exportService.create,
  });
}
