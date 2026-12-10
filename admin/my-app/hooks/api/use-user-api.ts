import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

import { userService } from "@/lib/api/services/user.service";
import type { CreateUserPayload } from "@/lib/types/api";

export function useUsersQuery(activeHospitalId?: string) {
  return useQuery({
    queryKey: ["users", activeHospitalId],
    queryFn: () => userService.getAllUsers(activeHospitalId ? { active_hospital: activeHospitalId } : undefined),
    enabled: Boolean(activeHospitalId),
  });
}

export function useCreateUserMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateUserPayload) => userService.createUser(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["users"] });
    },
  });
}

export function useDeleteUserMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (userId: string) => userService.deleteUser(userId),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["users"] });
      void queryClient.invalidateQueries({ queryKey: ["doctors"] });
    },
  });
}
