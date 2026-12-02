"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";

const MEMBERS_STALE_TIME_MS = 30_000;

export function useOrgMembersDetailed() {
  return useQuery({ ...orpc.orgs.listMembersDetailed.queryOptions(), staleTime: MEMBERS_STALE_TIME_MS });
}

export function useUpdateMemberPhone() {
  const queryClient = useQueryClient();
  return useMutation({
    ...orpc.orgs.updateMemberPhone.mutationOptions(),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: orpc.orgs.listMembersDetailed.key() });
    },
  });
}
