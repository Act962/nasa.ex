"use client";

import { useEffect, useState } from "react";
import { ChevronLeftIcon, ChevronRightIcon, EyeIcon, EyeOffIcon, Trash2Icon } from "lucide-react";
import { useDeleteMyVisitorPhoto, useMyVisitorPhotos, useSetMyVisitorPhotoSlide } from "../../hooks/use-play-visitor-photo";
import { readVisitorKey } from "../../lib/visitor-key-storage";
import { GameStage } from "../game-stage";
import { TotemMessage } from "../totem/totem-app";
import { SavePhotoButton } from "./save-photo-button";

// "Minhas fotos" no celular do visitante (spec 0216, RF-8 a RF-11): rever, salvar, tirar do slide e apagar.

const SLIDE_LABELS = { ON: "No slide", PENDING: "Aguardando aprovação", OFF: "Fora do slide", NO_CONSENT: "Só sua" } as const;

export function MyVisitorPhotos({ gameId }: { gameId: string }) {
  const [visitorKey, setVisitorKey] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    queueMicrotask(() => setVisitorKey(readVisitorKey(gameId)));
  }, [gameId]);
  const [page, setPage] = useState(0);
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const { data, isLoading } = useMyVisitorPhotos(gameId, visitorKey ?? null, page);
  const setSlide = useSetMyVisitorPhotoSlide();
  const deletePhoto = useDeleteMyVisitorPhoto();

  if (visitorKey === undefined || (visitorKey && (isLoading || !data))) return <TotemMessage title="Carregando…" />;
  if (!visitorKey) return <TotemMessage title="Nenhuma foto neste celular" subtitle="As suas fotos aparecem aqui depois que você tirar uma pelo QR do totem, neste mesmo navegador." />;
  if (!data || data.kind === "error") return <TotemMessage title="Indisponível" subtitle={data && "message" in data ? data.message : "Este jogo não está disponível."} />;

  const pageCount = Math.max(1, Math.ceil(data.total / data.pageSize));
  const buttonStyle = { backgroundColor: data.game.settings.colors.button, color: data.game.settings.colors.buttonText };

  const changeSlide = (roundId: string, isOnSlide: boolean) =>
    setSlide.mutate(
      { gameId, visitorKey, roundId, isOnSlide },
      { onSuccess: () => setFeedback(isOnSlide ? "Foto de volta ao slide." : "Foto tirada do slide."), onError: () => setFeedback("Não deu para mudar. Tente de novo.") },
    );

  const removePhoto = (roundId: string) =>
    deletePhoto.mutate(
      { gameId, visitorKey, roundId },
      {
        onSuccess: () => {
          setConfirmingDeleteId(null);
          setFeedback("Foto apagada.");
        },
        onError: () => setFeedback("Não deu para apagar. Tente de novo."),
      },
    );

  return (
    <GameStage settings={data.game.settings} className="min-h-dvh w-full" isPageScroll>
      <div className="flex w-full max-w-xl flex-1 flex-col gap-5 px-4 py-8">
        <div className="text-center">
          <h1 className="text-3xl font-extrabold">Minhas fotos</h1>
          <p className="opacity-80">{data.game.name}</p>
        </div>
        {feedback ? <p className="self-center rounded-full bg-black/40 px-4 py-1.5 text-sm font-semibold">{feedback}</p> : null}
        {data.total === 0 ? <p className="text-center text-lg opacity-80">Você ainda não tirou fotos neste celular.</p> : null}

        {data.photos.map((photo) => (
          <div key={photo.roundId} className="flex flex-col gap-3 rounded-3xl bg-black/30 p-3 backdrop-blur">
            <img src={photo.imageUrl} alt="Sua foto" className="w-full rounded-2xl object-contain" loading="lazy" />
            <div className="flex items-center justify-between gap-2 px-1 text-sm">
              <span className="opacity-80">{photo.playedAt ? new Date(photo.playedAt).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : ""}</span>
              <span className="rounded-full bg-white/20 px-3 py-1 font-semibold">{SLIDE_LABELS[photo.slideState]}</span>
            </div>
            <SavePhotoButton roundId={photo.roundId} className="w-full rounded-full px-6 py-3 text-lg font-bold" style={buttonStyle} />
            <div className="flex gap-2">
              {photo.slideState === "ON" || photo.slideState === "PENDING" ? (
                <button type="button" disabled={setSlide.isPending} onClick={() => changeSlide(photo.roundId, false)} className="flex flex-1 items-center justify-center gap-2 rounded-full bg-white/15 px-4 py-2.5 font-semibold">
                  <EyeOffIcon className="size-4" /> Tirar do slide
                </button>
              ) : photo.canPutOnSlide ? (
                <button type="button" disabled={setSlide.isPending} onClick={() => changeSlide(photo.roundId, true)} className="flex flex-1 items-center justify-center gap-2 rounded-full bg-white/15 px-4 py-2.5 font-semibold">
                  <EyeIcon className="size-4" /> Pôr no slide
                </button>
              ) : null}
              {confirmingDeleteId === photo.roundId ? (
                <button type="button" disabled={deletePhoto.isPending} onClick={() => removePhoto(photo.roundId)} className="flex flex-1 items-center justify-center gap-2 rounded-full bg-red-600 px-4 py-2.5 font-semibold text-white">
                  <Trash2Icon className="size-4" /> Confirmar: apagar
                </button>
              ) : (
                <button type="button" onClick={() => setConfirmingDeleteId(photo.roundId)} className="flex flex-1 items-center justify-center gap-2 rounded-full bg-white/15 px-4 py-2.5 font-semibold">
                  <Trash2Icon className="size-4" /> Apagar
                </button>
              )}
            </div>
            {confirmingDeleteId === photo.roundId ? <p className="text-center text-xs opacity-80">A foto some do slide, do telão e do link. Não dá para desfazer.</p> : null}
          </div>
        ))}

        {pageCount > 1 ? (
          <div className="flex items-center justify-center gap-4">
            <button type="button" disabled={page === 0} onClick={() => setPage(page - 1)} className="rounded-full bg-white/15 p-2 disabled:opacity-40" aria-label="Página anterior">
              <ChevronLeftIcon className="size-5" />
            </button>
            <span className="tabular-nums">
              {page + 1} / {pageCount}
            </span>
            <button type="button" disabled={page + 1 >= pageCount} onClick={() => setPage(page + 1)} className="rounded-full bg-white/15 p-2 disabled:opacity-40" aria-label="Próxima página">
              <ChevronRightIcon className="size-5" />
            </button>
          </div>
        ) : null}
        <p className="text-center text-xs opacity-70">As fotos ficam guardadas por 90 dias. Para tirar uma nova, leia o QR do totem.</p>
      </div>
    </GameStage>
  );
}
