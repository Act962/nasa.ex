"use client";

import { useRef, useState } from "react";
import type { PlayResult } from "../../lib/play-types";

/** Pede o prêmio uma vez só; se falhar, libera uma nova tentativa sem repetir o jogo. */
export function usePrizeDraw({ requestPrize, onFinished, revealDelayMs }: { requestPrize: () => Promise<PlayResult | null>; onFinished: (result: PlayResult) => void; revealDelayMs: number }) {
  const [isDrawing, setIsDrawing] = useState(false);
  const [hasFailed, setHasFailed] = useState(false);
  const isRequestedRef = useRef(false);

  const drawPrize = () => {
    if (isRequestedRef.current) return;
    isRequestedRef.current = true;
    setHasFailed(false);
    setIsDrawing(true);
    void requestPrize()
      .catch(() => null)
      .then((played) => {
        setIsDrawing(false);
        if (played) {
          window.setTimeout(() => onFinished(played), revealDelayMs);
          return;
        }
        isRequestedRef.current = false;
        setHasFailed(true);
      });
  };

  return { isDrawing, hasFailed, drawPrize };
}
