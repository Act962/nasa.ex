"use client";

import { useCallback, useEffect, useState } from "react";

// Posição do celular para a marcação (spec 0164, RF-4). Negar a permissão não impede
// marcar: a marcação vai sem localização (CB-4).

export interface CurrentPosition {
  latitude: number;
  longitude: number;
  accuracyMeters: number;
}

type PositionStatus = "loading" | "ready" | "denied" | "unavailable";

const POSITION_TIMEOUT_MS = 15000;

function isGeolocationSupported(): boolean {
  return typeof navigator !== "undefined" && !!navigator.geolocation;
}

export function useCurrentPosition() {
  const [position, setPosition] = useState<CurrentPosition | null>(null);
  const [status, setStatus] = useState<PositionStatus>(() => (isGeolocationSupported() ? "loading" : "unavailable"));

  const requestPosition = useCallback(() => {
    if (!isGeolocationSupported()) return;
    navigator.geolocation.getCurrentPosition(
      (geoPosition) => {
        setPosition({
          latitude: geoPosition.coords.latitude,
          longitude: geoPosition.coords.longitude,
          accuracyMeters: geoPosition.coords.accuracy,
        });
        setStatus("ready");
      },
      (error) => setStatus(error.code === error.PERMISSION_DENIED ? "denied" : "unavailable"),
      { enableHighAccuracy: true, timeout: POSITION_TIMEOUT_MS, maximumAge: 30000 },
    );
  }, []);

  useEffect(() => {
    requestPosition();
  }, [requestPosition]);

  const refresh = useCallback(() => {
    if (!isGeolocationSupported()) return;
    setStatus("loading");
    requestPosition();
  }, [requestPosition]);

  return { position, status, refresh };
}
