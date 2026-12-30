"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";

// Celular do visitante no Foto Totem (spec 0211): página aberta pelo QR do telão.

export const useVisitorPhotoGame = (gameId: string, pass: string) =>
  useQuery({ ...orpc.play.visitorPhoto.getGame.queryOptions({ input: { gameId, pass } }), enabled: pass.length >= 10, retry: false, staleTime: Infinity, refetchOnWindowFocus: false, refetchOnReconnect: false });

export const useVisitorPhotoStart = () => useMutation(orpc.play.visitorPhoto.start.mutationOptions());

export const useVisitorPhotoUpload = () => useMutation(orpc.play.visitorPhoto.upload.mutationOptions());
