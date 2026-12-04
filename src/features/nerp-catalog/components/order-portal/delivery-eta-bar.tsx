"use client";

import { Bike, Home } from "lucide-react";
import { useEffect, useState } from "react";
import { deliveryEta } from "../../lib/delivery-eta";

const TICK_MS = 15_000;

export function DeliveryEtaBar({ startedAt, etaMinutes }: { startedAt: Date | string; etaMinutes: number }) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), TICK_MS);
    return () => clearInterval(timer);
  }, []);

  const { progress, minutesLeft } = deliveryEta(new Date(startedAt), etaMinutes, now);
  const percent = Math.round(progress * 100);

  return (
    <div className="flex flex-col gap-2 rounded-xl bg-primary/10 p-3">
      <div className="flex items-baseline justify-between">
        <span className="text-sm font-semibold text-primary">Saiu para entrega</span>
        <span className="text-sm font-semibold">
          {minutesLeft > 0 ? `chega em ~${minutesLeft} min` : "chegando"}
        </span>
      </div>
      <div
        role="progressbar"
        aria-label="Tempo até a entrega"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="relative flex h-8 items-center"
      >
        <div className="h-2 w-full rounded-full bg-primary/20" />
        <div
          className="absolute left-0 h-2 rounded-full bg-primary transition-[width] duration-1000"
          style={{ width: `${percent}%` }}
        />
        <span
          className="absolute flex size-8 -translate-x-1/2 items-center justify-center rounded-full bg-primary text-primary-foreground shadow transition-[left] duration-1000"
          style={{ left: `${percent}%` }}
        >
          <Bike className="size-4" />
        </span>
        <Home className="absolute right-0 size-5 translate-x-1/2 text-primary" />
      </div>
    </div>
  );
}
