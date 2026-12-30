"use client";

import { useEffect, useState } from "react";
import { getChosenCameraId, hasCameraFallback, listCameras, setChosenCameraId, type CameraOption } from "../../lib/camera-choice";

// Escolha da câmera do aparelho, nos ajustes do totem (spec 0211, RF-2 e RF-3). Grava na hora, só neste aparelho.

const DEFAULT_CAMERA = "";

export function CameraPicker() {
  const [cameras, setCameras] = useState<CameraOption[] | null>(null);
  const [chosenId, setChosenId] = useState(() => getChosenCameraId() ?? DEFAULT_CAMERA);
  const [hasFallenBack] = useState(() => hasCameraFallback());

  useEffect(() => {
    let isCancelled = false;
    void listCameras()
      .then((options) => !isCancelled && setCameras(options))
      .catch(() => !isCancelled && setCameras([]));
    return () => {
      isCancelled = true;
    };
  }, []);

  const isChosenMissing = Boolean(chosenId) && cameras !== null && !cameras.some((camera) => camera.id === chosenId);

  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold">Câmera deste aparelho</p>
      {cameras === null ? (
        <p className="text-xs text-slate-500">Procurando câmeras…</p>
      ) : cameras.length === 0 ? (
        <p className="text-xs text-red-600">Nenhuma câmera encontrada. Ligue uma webcam na USB e abra os ajustes de novo.</p>
      ) : (
        <select
          className="h-11 w-full rounded-md border border-slate-300 bg-white px-3 text-sm text-slate-900"
          value={isChosenMissing ? DEFAULT_CAMERA : chosenId}
          onChange={(event) => {
            setChosenId(event.target.value);
            setChosenCameraId(event.target.value || null);
          }}
        >
          <option value={DEFAULT_CAMERA}>Padrão do jogo (frontal ou traseira)</option>
          {cameras.map((camera) => (
            <option key={camera.id} value={camera.id}>
              {camera.label}
            </option>
          ))}
        </select>
      )}
      {isChosenMissing || hasFallenBack ? (
        <p className="text-xs text-amber-700">Webcam não encontrada, usando outra câmera. Confira se ela está ligada.</p>
      ) : null}
      <p className="text-xs text-slate-500">Vale só para este aparelho e já fica salvo. A próxima foto usa a câmera escolhida.</p>
    </div>
  );
}
