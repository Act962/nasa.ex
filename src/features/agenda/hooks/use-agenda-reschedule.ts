"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { orpc } from "@/lib/orpc";

// Lista "A reagendar" (spec 0192, RF-10 a RF-15).

export type ReschedulePeriodDays = 7 | 30 | 60 | 90;

export const useRescheduleList = ({ periodDays, enabled = true }: { periodDays: ReschedulePeriodDays; enabled?: boolean }) => {
  const { data, isLoading, isFetching } = useQuery({
    ...orpc.agenda.appointments.listToReschedule.queryOptions({ input: { periodDays } }),
    enabled,
  });
  return { items: data?.items ?? [], isLoading, isFetching };
};

export const useDismissReschedule = () => {
  const queryClient = useQueryClient();
  return useMutation(
    orpc.agenda.appointments.dismissReschedule.mutationOptions({
      onSuccess: () => {
        queryClient.invalidateQueries({ queryKey: orpc.agenda.key() });
        toast.success("Saiu da lista");
      },
      onError: (error) => toast.error(error.message),
    }),
  );
};
