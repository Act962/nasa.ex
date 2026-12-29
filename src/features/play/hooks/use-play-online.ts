"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { orpc } from "@/lib/orpc";

// Hooks do modo online (spec 0207): públicos, sem aparelho; cada jogada tem o segredo do navegador.

export const useOnlineGame = (gameId: string) => useQuery({ ...orpc.play.online.getGame.queryOptions({ input: { gameId } }), retry: 1 });

export const useOnlineStart = () => useMutation(orpc.play.online.start.mutationOptions());

export const useOnlineSendCode = () => useMutation(orpc.play.online.sendCode.mutationOptions());

export const useOnlineVerifyCode = () => useMutation(orpc.play.online.verifyCode.mutationOptions());

export const useOnlineDraw = () => useMutation(orpc.play.online.draw.mutationOptions());

export const useOnlineAnswerQuiz = () => useMutation(orpc.play.online.answerQuiz.mutationOptions());

export const useOnlineSavePuzzle = () => useMutation(orpc.play.online.savePuzzle.mutationOptions());

export const useOnlineLoadPuzzle = () => useMutation(orpc.play.online.loadPuzzle.mutationOptions());
