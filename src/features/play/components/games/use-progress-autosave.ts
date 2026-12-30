"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { createOrderedSaver, type SaveProgress } from "../../lib/ordered-saver";

// Salva o andamento 3 s depois da última ação, ao sair da tela e ao fechar o jogo (spec 0210, RF-1).

const SAVE_DELAY_MS = 3000;

export function useProgressAutosave(onSave?: SaveProgress) {
  const [saver] = useState(createOrderedSaver);
  const timerRef = useRef<number | null>(null);
  const saveRef = useRef(onSave);
  useEffect(() => {
    saveRef.current = onSave;
  });

  const flush = useCallback(async () => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    timerRef.current = null;
    const save = saveRef.current;
    if (!save) return;
    const isSaved = await saver.flush(save);
    // Falhou (sem internet, salvou há pouco): tenta de novo, se outra tentativa já não estiver marcada.
    if (!isSaved) timerRef.current ??= window.setTimeout(() => void flush(), SAVE_DELAY_MS);
  }, [saver]);

  const schedule = useCallback(
    (progress: object) => {
      saver.setLatest(JSON.stringify(progress));
      if (timerRef.current) window.clearTimeout(timerRef.current);
      timerRef.current = window.setTimeout(() => void flush(), SAVE_DELAY_MS);
    },
    [flush, saver],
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
