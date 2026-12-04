"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";

// Hooks do app Ponto (spec 0164). Mutations invalidam todo o domínio: as telas
// são pequenas e uma marcação muda a lista, o relatório e a situação do dia.

function useInvalidateTimeClock() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: orpc.timeClock.key() });
}

export const useTimeClockMe = () => useQuery(orpc.timeClock.getMe.queryOptions());

export const usePunch = () => {
  const invalidate = useInvalidateTimeClock();
  return useMutation(orpc.timeClock.punch.mutationOptions({ onSuccess: invalidate }));
};

export const useMyPunches = (range: { fromDateKey: string; toDateKey: string }) =>
  useQuery(orpc.timeClock.listMine.queryOptions({ input: range }));

export const useTimeClockTeam = (options: { enabled?: boolean } = {}) =>
  useQuery({ ...orpc.timeClock.listTeam.queryOptions(), enabled: options.enabled ?? true });

export const useSaveTimeClockProfile = () => {
  const invalidate = useInvalidateTimeClock();
  return useMutation(orpc.timeClock.saveProfile.mutationOptions({ onSuccess: invalidate }));
};

export const useSaveTimeClockRule = () => {
  const invalidate = useInvalidateTimeClock();
  return useMutation(orpc.timeClock.saveRule.mutationOptions({ onSuccess: invalidate }));
};

export const useDeleteTimeClockRule = () => {
  const invalidate = useInvalidateTimeClock();
  return useMutation(orpc.timeClock.deleteRule.mutationOptions({ onSuccess: invalidate }));
};

export const useMemberPunches = (
  input: { memberId: string; fromDateKey: string; toDateKey: string },
  options: { enabled?: boolean } = {},
) => useQuery({ ...orpc.timeClock.listMemberPunches.queryOptions({ input }), enabled: options.enabled ?? true });

export const useAddManualPunch = () => {
  const invalidate = useInvalidateTimeClock();
  return useMutation(orpc.timeClock.addManualPunch.mutationOptions({ onSuccess: invalidate }));
};

export const useVoidPunch = () => {
  const invalidate = useInvalidateTimeClock();
  return useMutation(orpc.timeClock.voidPunch.mutationOptions({ onSuccess: invalidate }));
};

export const useTimeClockReport = (monthKey: string, options: { enabled?: boolean } = {}) =>
  useQuery({ ...orpc.timeClock.monthReport.queryOptions({ input: { monthKey } }), enabled: options.enabled ?? true });
