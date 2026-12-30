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

// Foto Totem com o celular do visitante (spec 0211): o telão pede o QR da vez e as fotos novas a cada 3 s.
const VISITOR_SCREEN_POLL_MS = 3_000;

export const useVisitorScreen = (gameId: string, deviceToken: string, since: string | null) =>
  useQuery({
    ...orpc.play.totem.visitorScreen.queryOptions({ input: { gameId, deviceToken, since } }),
    enabled: Boolean(deviceToken),
    refetchInterval: VISITOR_SCREEN_POLL_MS,
    placeholderData: (previous) => previous,
    retry: 1,
  });

export const useLiveOverallRanking = (sessionId: string | null | undefined, isEnabled = true) =>
  useQuery({ ...orpc.play.live.overallRanking.queryOptions({ input: { sessionId: sessionId ?? "" } }), enabled: Boolean(sessionId) && isEnabled, staleTime: 60_000 });

export const useCheckWordAnswers = () => useMutation(orpc.play.live.checkAnswers.mutationOptions());

// Slide do Foto Totem (spec 0213): com o slide na tela, busca no ritmo da troca de fotos (foto tirada do slide some logo); parado, a cada 2 min.
export const useTotemSlideshow = (gameId: string, deviceToken: string, isEnabled: boolean, refetchMs = 120_000) =>
  useQuery({ ...orpc.play.totem.slideshow.queryOptions({ input: { gameId, deviceToken } }), enabled: Boolean(deviceToken) && isEnabled, refetchInterval: refetchMs, retry: 1 });

export const useTotemScreenPhotos = () => useMutation(orpc.play.totem.screenPhotos.mutationOptions());

export const useSetTotemScreenStatus = () => useMutation(orpc.play.totem.setScreenStatus.mutationOptions());
