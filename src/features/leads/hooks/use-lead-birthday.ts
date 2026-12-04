import { orpc } from "@/lib/orpc";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

// Aniversário do lead (spec 0163).

export function useLeadBirthdays(range: { from: string; to: string }, enabled = true) {
  return useQuery({ ...orpc.leads.listBirthdays.queryOptions({ input: range }), enabled });
}

export function useUpdateLeadBirthDate() {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.leads.updateBirthDate.mutationOptions({
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: orpc.leads.get.key() });
        queryClient.invalidateQueries({ queryKey: orpc.leads.listBirthdays.key() });
      },
    }),
  );
}
