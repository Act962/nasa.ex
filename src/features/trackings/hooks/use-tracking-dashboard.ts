import { orpc } from "@/lib/orpc";
import { useMutation, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { compareTrackingOrder } from "@/features/trackings/lib/tracking-order";

export const useTrackingDashboard = () => useSuspenseQuery(orpc.tracking.listDashboard.queryOptions());

/** Aplica a ordem na tela na hora e desfaz se o servidor recusar. */
export const useReorderTrackings = () => {
  const queryClient = useQueryClient();
  const dashboardKey = orpc.tracking.listDashboard.queryKey();

  return useMutation(
    orpc.tracking.reorder.mutationOptions({
      onMutate: async ({ trackingIds }) => {
        await queryClient.cancelQueries({ queryKey: dashboardKey });
        const previousDashboard = queryClient.getQueryData(dashboardKey);
        const positionById = new Map(trackingIds.map((trackingId, position) => [trackingId, position]));
        queryClient.setQueryData(dashboardKey, (dashboard) =>
          dashboard && {
            trackings: dashboard.trackings
              .map((tracking) => ({ ...tracking, position: positionById.get(tracking.id) ?? tracking.position }))
              .sort(compareTrackingOrder),
          },
        );
        return { previousDashboard };
      },
      onError: (_error, _input, snapshot) => {
        queryClient.setQueryData(dashboardKey, snapshot?.previousDashboard);
      },
    }),
  );
};

export const useJoinTracking = () => {
  const queryClient = useQueryClient();

  return useMutation(
    orpc.tracking.join.mutationOptions({
      onSuccess: () => queryClient.invalidateQueries({ queryKey: orpc.tracking.key() }),
    }),
  );
};
