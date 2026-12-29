"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";

// Hooks da Escala de trabalho e da ficha do colaborador (spec 0196). Mutations invalidam
// todo o Ponto: a escala muda o calendário, o relatório e a ficha.

function useInvalidateTimeClock() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: orpc.timeClock.key() });
}

export const useTimeClockSchedule = (monthKey: string, options: { enabled?: boolean } = {}) =>
  useQuery({ ...orpc.timeClock.listSchedule.queryOptions({ input: { monthKey } }), enabled: options.enabled ?? true });

export const useSaveShift = () => {
  const invalidate = useInvalidateTimeClock();
  return useMutation(orpc.timeClock.saveShift.mutationOptions({ onSuccess: invalidate }));
};

export const useClearShift = () => {
  const invalidate = useInvalidateTimeClock();
  return useMutation(orpc.timeClock.clearShift.mutationOptions({ onSuccess: invalidate }));
};

export const useGenerateScheduleMonth = () => {
  const invalidate = useInvalidateTimeClock();
  return useMutation(orpc.timeClock.generateMonth.mutationOptions({ onSuccess: invalidate }));
};

export const useMySchedule = () => useQuery(orpc.timeClock.listMySchedule.queryOptions());

export const useMemberHistory = (memberId: string, options: { enabled?: boolean } = {}) =>
  useQuery({ ...orpc.timeClock.memberHistory.queryOptions({ input: { memberId } }), enabled: options.enabled ?? true });
