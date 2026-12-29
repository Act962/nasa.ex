import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";

// Quem vê as fichas do formulário (spec 0198).

export const useFormResponsesVisibility = (formId: string) =>
  useQuery({ ...orpc.form.responsesVisibility.queryOptions({ input: { formId } }), enabled: !!formId });

export const useUpdateFormResponsesVisibility = () => {
  const queryClient = useQueryClient();
  return useMutation({
    ...orpc.form.updateResponsesVisibility.mutationOptions(),
    // Devolve a promessa: a tela só solta a escolha otimista depois de reler do servidor.
    onSettled: (_data, _error, input) =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: orpc.form.responsesVisibility.queryKey({ input: { formId: input.formId } }) }),
        queryClient.invalidateQueries({ queryKey: orpc.form.list.key() }),
      ]),
  });
};

export const useVisibilityMemberOptions = () =>
  useQuery({ ...orpc.orgs.listMembers.queryOptions({ input: { query: { userIds: undefined } } }), retry: false });
