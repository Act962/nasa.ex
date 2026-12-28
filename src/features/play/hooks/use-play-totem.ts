"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";

// Hooks do totem (spec 0204): públicos, sempre com o token do aparelho.

export const useTotemGame = (gameId: string, deviceToken: string) =>
  useQuery({ ...orpc.play.totem.getGame.queryOptions({ input: { gameId, deviceToken } }), enabled: Boolean(deviceToken), retry: 1, refetchInterval: 60_000 });

export const useTotemRegister = () => useMutation(orpc.play.totem.register.mutationOptions());

export const useTotemDraw = () => useMutation(orpc.play.totem.draw.mutationOptions());
export const useTotemPhotoUpload = () => useMutation(orpc.play.totem.photo.mutationOptions());
export const useTotemSavePuzzle = () => useMutation(orpc.play.totem.savePuzzle.mutationOptions());

export const useTotemUnlock = () => useMutation(orpc.play.totem.unlock.mutationOptions());

export const useTotemAdminData = () => useMutation(orpc.play.totem.adminData.mutationOptions());

export const useTotemQuickEdit = () => useMutation(orpc.play.totem.quickEdit.mutationOptions());

export const useTotemAnswerQuiz = () => useMutation(orpc.play.totem.answerQuiz.mutationOptions());

/** Telão: atualiza o ranking a cada 5 s (consulta leve, só os 10 primeiros). */
export const useTotemQuizRanking = (gameId: string, deviceToken: string) =>
  useQuery({ ...orpc.play.totem.ranking.queryOptions({ input: { gameId, deviceToken } }), enabled: Boolean(deviceToken), refetchInterval: 5_000, retry: 1 });

// Partida ao vivo (spec 0205): o telão e o celular também consultam a cada poucos segundos, caso o canal ao vivo falhe.
const LIVE_POLL_MS = 4_000;

export const useLiveTelao = (gameId: string, deviceToken: string, unlockToken: string | null) =>
  useQuery({ ...orpc.play.live.telao.queryOptions({ input: { gameId, deviceToken, unlockToken } }), enabled: Boolean(deviceToken), refetchInterval: LIVE_POLL_MS, retry: 1 });

export const useLiveCommand = () => useMutation(orpc.play.live.command.mutationOptions());

export const useLiveRoom = (code: string) => useQuery({ ...orpc.play.live.room.queryOptions({ input: { code } }), enabled: code.length === 4, retry: false });

export const useLiveJoin = () => useMutation(orpc.play.live.join.mutationOptions());

export const useLivePlayer = (input: { sessionId: string; roundId: string; playerToken: string } | null) =>
  useQuery({
    ...orpc.play.live.player.queryOptions({ input: input ?? { sessionId: "", roundId: "", playerToken: "" } }),
    enabled: Boolean(input),
    refetchInterval: LIVE_POLL_MS,
    retry: 1,
  });

export const useLivePlayerAction = () => useMutation(orpc.play.live.playerAction.mutationOptions());

// Aparelho com vários jogos (spec 0208): o totem consulta a cada 30 s para seguir a troca feita no painel (RF-2).
const DEVICE_HOME_POLL_MS = 30_000;

export const useDeviceHome = (deviceToken: string) =>
  useQuery({ ...orpc.play.device.home.queryOptions({ input: { deviceToken } }), enabled: Boolean(deviceToken), refetchInterval: DEVICE_HOME_POLL_MS, retry: 1 });

export const useDeviceUnlock = () => useMutation(orpc.play.device.unlock.mutationOptions());

export const useDeviceSwitchGame = () => useMutation(orpc.play.device.switchGame.mutationOptions());
