"use client";

import { useCallback, useEffect, useRef } from "react";

// Salva o andamento 3 s depois da última ação, ao sair da tela e ao fechar o jogo (spec 0210, RF-1).

const SAVE_DELAY_MS = 3000;

export function useProgressAutosave(onSave?: (encodedProgress: string) => Promise<void>) {
  const pendingRef = useRef<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const saveRef = useRef(onSave);
  useEffect(() => {
    saveRef.current = onSave;
  });

  const flush = useCallback(async () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    const encoded = pendingRef.current;
    const save = saveRef.current;
    if (!encoded || !save) return;
    pendingRef.current = null;
    await save(encoded).catch(() => {
      // Falhou (sem internet, salvou há pouco): guarda e tenta de novo.
      pendingRef.current ??= encoded;
      timerRef.current = window.setTimeout(() => void flush(), SAVE_DELAY_MS);
    });
  }, []);

  const schedule = useCallback(
    (progress: object) => {
      pendingRef.current = JSON.stringify(progress);
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => void flush(), SAVE_DELAY_MS);
    },
    [flush],
  );

  useEffect(() => {
    const handleHide = () => {
      if (document.visibilityState === "hidden") void flush();
    };
    document.addEventListener("visibilitychange", handleHide);
    window.addEventListener("pagehide", handleHide);
    return () => {
      document.removeEventListener("visibilitychange", handleHide);
      window.removeEventListener("pagehide", handleHide);
      void flush();
    };
  }, [flush]);

  return { schedule, flush };
}
