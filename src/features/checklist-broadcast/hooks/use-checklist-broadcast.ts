import { orpc } from "@/lib/orpc";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

const CHECKLIST_QUERY_KEY = orpc.checklistBroadcast.key();

export function useChecklistInstances() {
  return useQuery(orpc.checklistBroadcast.listInstances.queryOptions());
}

export function useChecklistGroups(params: {
  instanceId: string | null;
  search?: string;
  enabled?: boolean;
}) {
  return useQuery(
    orpc.checklistBroadcast.listGroups.queryOptions({
      input: { instanceId: params.instanceId ?? "", search: params.search },
      enabled: !!params.instanceId && (params.enabled ?? true),
      staleTime: 60_000,
      retry: false,
    }),
  );
}

export function useWorkspaceChecklistSettings(workspaceId: string) {
  return useQuery(
    orpc.checklistBroadcast.getWorkspaceSettings.queryOptions({
      input: { workspaceId },
      enabled: !!workspaceId,
    }),
  );
}

export function useUpdateWorkspaceChecklistSettings() {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.checklistBroadcast.updateWorkspaceSettings.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: CHECKLIST_QUERY_KEY }),
    }),
  );
}

export function useActionChecklistBroadcast(actionId: string) {
  return useQuery(
    orpc.checklistBroadcast.getActionChecklist.queryOptions({
      input: { actionId },
      enabled: !!actionId,
    }),
  );
}

export function useUpdateActionChecklistGroup() {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.checklistBroadcast.updateActionGroup.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: CHECKLIST_QUERY_KEY }),
    }),
  );
}

export function useSendActionChecklist() {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.checklistBroadcast.sendActionChecklist.mutationOptions({
      onSuccess: () =>
        queryClient.invalidateQueries({ queryKey: CHECKLIST_QUERY_KEY }),
    }),
  );
}
