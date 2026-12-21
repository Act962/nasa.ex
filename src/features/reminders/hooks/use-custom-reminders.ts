import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";

// Lembretes personalizados do FlowAstro (spec 0188).

const LIST_REFRESH_MS = 60_000;

function useInvalidateReminders() {
  const queryClient = useQueryClient();
  return () => {
    queryClient.invalidateQueries({
      queryKey: orpc.reminder.custom.list.key(),
    });
    queryClient.invalidateQueries({
      queryKey: orpc.attendanceFlow.sendSchedule.key(),
    });
  };
}

export const useCustomReminders = () =>
  useQuery({
    ...orpc.reminder.custom.list.queryOptions(),
    refetchInterval: LIST_REFRESH_MS,
  });

export const useCustomReminderOptions = (options?: { enabled?: boolean }) =>
  useQuery({
    ...orpc.reminder.custom.options.queryOptions(),
    enabled: options?.enabled ?? true,
  });

export const useReminderLeadSearch = (
  query: string,
  options?: { enabled?: boolean },
) =>
  useQuery({
    ...orpc.reminder.custom.searchLeads.queryOptions({ input: { query } }),
    enabled: options?.enabled ?? true,
  });

export const useReminderTemplates = (
  trackingId: string | null,
  options?: { enabled?: boolean },
) =>
  useQuery({
    ...orpc.reminder.custom.templates.queryOptions({
      input: { trackingId: trackingId ?? "" },
    }),
    enabled: Boolean(trackingId) && (options?.enabled ?? true),
  });

export const useSaveCustomReminder = () => {
  const invalidate = useInvalidateReminders();
  return useMutation(
    orpc.reminder.custom.save.mutationOptions({ onSuccess: invalidate }),
  );
};

export const useSetCustomReminderActive = () => {
  const invalidate = useInvalidateReminders();
  return useMutation(
    orpc.reminder.custom.setActive.mutationOptions({ onSuccess: invalidate }),
  );
};

export const useDeleteCustomReminder = () => {
  const invalidate = useInvalidateReminders();
  return useMutation(
    orpc.reminder.custom.remove.mutationOptions({ onSuccess: invalidate }),
  );
};

export const useSendReminderOccurrenceNow = () => {
  const invalidate = useInvalidateReminders();
  return useMutation(
    orpc.reminder.custom.sendNow.mutationOptions({ onSuccess: invalidate }),
  );
};
