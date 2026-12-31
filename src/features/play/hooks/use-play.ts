"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";

// Hooks do Órbita Play (spec 0204). Painel logado; o totem tem os seus em use-play-totem.ts.

function useInvalidatePlay() {
  const queryClient = useQueryClient();
  return () => queryClient.invalidateQueries({ queryKey: orpc.play.key() });
}

export const usePlayGames = () => useQuery(orpc.play.listGames.queryOptions());

export const usePlayGame = (gameId: string) => useQuery(orpc.play.getGame.queryOptions({ input: { gameId } }));

export const usePlayGameOptions = () => useQuery(orpc.play.listGameOptions.queryOptions());

export const usePlayRounds = (gameId: string) => useQuery(orpc.play.listRounds.queryOptions({ input: { gameId } }));
export const usePlayGamePhotos = (input: { gameId: string; page: number; day: string | null; slide: "ALL" | "ON" | "PENDING" | "OFF" | "NO_CONSENT" }) =>
  useQuery({ ...orpc.play.listGamePhotos.queryOptions({ input }), placeholderData: (previous) => previous });

export const useCreatePlayGame = () => {
  const invalidate = useInvalidatePlay();
  return useMutation(orpc.play.createGame.mutationOptions({ onSuccess: invalidate }));
};

export const useUpdatePlayGame = () => {
  const invalidate = useInvalidatePlay();
  return useMutation(orpc.play.updateGame.mutationOptions({ onSuccess: invalidate }));
};

export const useDuplicatePlayGame = () => {
  const invalidate = useInvalidatePlay();
  return useMutation(orpc.play.duplicateGame.mutationOptions({ onSuccess: invalidate }));
};

export const useSetPlayAdminPin = () => {
  const invalidate = useInvalidatePlay();
  return useMutation(orpc.play.setAdminPin.mutationOptions({ onSuccess: invalidate }));
};

export const useDeletePlayGame = () => {
  const invalidate = useInvalidatePlay();
  return useMutation(orpc.play.deleteGame.mutationOptions({ onSuccess: invalidate }));
};

export const useSavePlayPrize = () => {
  const invalidate = useInvalidatePlay();
  return useMutation(orpc.play.savePrize.mutationOptions({ onSuccess: invalidate }));
};

export const useDeletePlayPrize = () => {
  const invalidate = useInvalidatePlay();
  return useMutation(orpc.play.deletePrize.mutationOptions({ onSuccess: invalidate }));
};

export const useCreatePlayDevice = () => {
  const invalidate = useInvalidatePlay();
  return useMutation(orpc.play.createDevice.mutationOptions({ onSuccess: invalidate }));
};

export const useRevokePlayDevice = () => {
  const invalidate = useInvalidatePlay();
  return useMutation(orpc.play.revokeDevice.mutationOptions({ onSuccess: invalidate }));
};

export const useRotatePlayDeviceLink = () => {
  const invalidate = useInvalidatePlay();
  return useMutation(orpc.play.rotateDeviceLink.mutationOptions({ onSuccess: invalidate }));
};

export const useReorderPlayPrizes = () => {
  const invalidate = useInvalidatePlay();
  return useMutation(orpc.play.reorderPrizes.mutationOptions({ onSuccess: invalidate }));
};

export const useSetRoundScreenStatus = () => {
  const invalidate = useInvalidatePlay();
  return useMutation(orpc.play.setRoundScreenStatus.mutationOptions({ onSuccess: invalidate }));
};
