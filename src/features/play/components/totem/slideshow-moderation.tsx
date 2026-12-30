"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useSetTotemScreenStatus, useTotemScreenPhotos } from "../../hooks/use-play-totem";

// Moderação do slide pela engrenagem do totem (spec 0213, RF-8 e RF-9), já com a senha digitada.

type ScreenPhoto = { roundId: string; imageUrl: string; screenStatus: "PENDING" | "APPROVED" | "HIDDEN" | null };

export function SlideshowModeration({ gameId, deviceToken, unlockToken }: { gameId: string; deviceToken: string; unlockToken: string }) {
  const loadPhotos = useTotemScreenPhotos();
  const setStatus = useSetTotemScreenStatus();
  const [photos, setPhotos] = useState<ScreenPhoto[] | null>(null);
  const { mutate: loadPhotosMutate } = loadPhotos;

  useEffect(() => {
    loadPhotosMutate({ gameId, deviceToken, unlockToken }, { onSuccess: (data) => setPhotos(data.photos as ScreenPhoto[]) });
  }, [gameId, deviceToken, unlockToken, loadPhotosMutate]);

  const change = (roundId: string, status: "APPROVED" | "HIDDEN") =>
    setStatus.mutate(
      { gameId, deviceToken, unlockToken, roundId, status },
      {
        onSuccess: () => {
          setPhotos((current) => current?.map((photo) => (photo.roundId === roundId ? { ...photo, screenStatus: status } : photo)) ?? null);
          toast.success(status === "HIDDEN" ? "Foto tirada do slide" : "Foto aprovada para o slide");
        },
        onError: (error) => toast.error(error.message),
      },
    );

  if (!photos) return <p className="text-sm text-slate-500">Carregando fotos do slide…</p>;
  return (
    <div className="space-y-2">
      <p className="text-sm font-semibold">Fotos do slide</p>
      {photos.length === 0 ? <p className="text-sm text-slate-500">Nenhuma foto com aceite no período.</p> : null}
      <div className="grid grid-cols-3 gap-2">
        {photos.map((photo) => (
          <div key={photo.roundId} className={`space-y-1 rounded-xl border p-1 ${photo.screenStatus === "HIDDEN" ? "opacity-50" : ""}`}>
            <img src={photo.imageUrl} alt="" className="aspect-[9/16] w-full rounded-lg object-cover" />
            <p className="text-center text-[11px] text-slate-500">{photo.screenStatus === "APPROVED" ? "No slide" : photo.screenStatus === "PENDING" ? "Esperando" : "Tirada"}</p>
            {photo.screenStatus === "APPROVED" ? (
              <button type="button" disabled={setStatus.isPending} onClick={() => change(photo.roundId, "HIDDEN")} className="w-full rounded-lg bg-red-600 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
                Tirar do slide
              </button>
            ) : (
              <button type="button" disabled={setStatus.isPending} onClick={() => change(photo.roundId, "APPROVED")} className="w-full rounded-lg bg-emerald-600 py-1.5 text-xs font-semibold text-white disabled:opacity-50">
                {photo.screenStatus === "PENDING" ? "Aprovar" : "Voltar ao slide"}
              </button>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
