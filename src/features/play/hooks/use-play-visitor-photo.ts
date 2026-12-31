"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";

// Celular do visitante no Foto Totem (spec 0211): página aberta pelo QR do telão. "Minhas fotos" (spec 0216).

export const useVisitorPhotoGame = (gameId: string, pass: string, visitorKey: string | null) =>
  useQuery({
    ...orpc.play.visitorPhoto.getGame.queryOptions({ input: { gameId, pass, visitorKey: visitorKey ?? undefined } }),
    enabled: pass.length >= 10 && Boolean(visitorKey),
    retry: false,
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    refetchOnReconnect: false,
  });

export const useVisitorPhotoStart = () => useMutation(orpc.play.visitorPhoto.start.mutationOptions());

export const useVisitorPhotoUpload = () => useMutation(orpc.play.visitorPhoto.upload.mutationOptions());

export const useMyVisitorPhotos = (gameId: string, visitorKey: string | null, page: number) =>
  useQuery({
    ...orpc.play.visitorPhoto.listMine.queryOptions({ input: { gameId, visitorKey: visitorKey ?? "", page } }),
    enabled: Boolean(visitorKey),
    retry: false,
    placeholderData: (previous) => previous,
  });

export const useSetMyVisitorPhotoSlide = () => {
  const queryClient = useQueryClient();
  return useMutation({ ...orpc.play.visitorPhoto.setMySlide.mutationOptions(), onSuccess: () => queryClient.invalidateQueries({ queryKey: orpc.play.visitorPhoto.listMine.key() }) });
};

export const useDeleteMyVisitorPhoto = () => {
  const queryClient = useQueryClient();
  return useMutation({ ...orpc.play.visitorPhoto.deleteMine.mutationOptions(), onSuccess: () => queryClient.invalidateQueries({ queryKey: orpc.play.visitorPhoto.listMine.key() }) });
};
