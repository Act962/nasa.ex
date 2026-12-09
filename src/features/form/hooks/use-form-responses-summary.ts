import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";
import { applyDashboardOrder } from "@/features/form/lib/responses-summary";

// Painel de respostas por pergunta (spec 0176).

export const useFormResponsesSummary = (formId: string) =>
  useQuery(orpc.form.responsesSummary.queryOptions({ input: { formId } }));

/** Salva ordem e ocultas já refletindo na tela; volta ao estado anterior se o servidor recusar. */
export const useUpdateResponsesDashboard = (formId: string) => {
  const queryClient = useQueryClient();
  const summaryQueryKey = orpc.form.responsesSummary.queryKey({ input: { formId } });
  type Summary = Awaited<ReturnType<typeof orpc.form.responsesSummary.call>>;

  return useMutation({
    ...orpc.form.updateResponsesDashboard.mutationOptions(),
    onMutate: async (layout) => {
      await queryClient.cancelQueries({ queryKey: summaryQueryKey });
      const previousSummary = queryClient.getQueryData<Summary>(summaryQueryKey);
      if (previousSummary) {
        const hiddenIds = new Set(layout.hidden);
        queryClient.setQueryData<Summary>(summaryQueryKey, {
          ...previousSummary,
          questions: applyDashboardOrder(previousSummary.questions, layout.order).map((question) => ({
            ...question,
            isHidden: hiddenIds.has(question.blockId),
          })),
        });
      }
      return { previousSummary };
    },
    onError: (_error, _layout, mutationContext) => {
      if (mutationContext?.previousSummary) {
        queryClient.setQueryData(summaryQueryKey, mutationContext.previousSummary);
      }
    },
    onSettled: () => queryClient.invalidateQueries({ queryKey: summaryQueryKey }),
  });
};
