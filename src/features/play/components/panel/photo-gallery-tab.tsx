"use client";

import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { ChevronLeftIcon, ChevronRightIcon, CopyIcon, DownloadIcon, EyeIcon, EyeOffIcon, ImageOffIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { usePlayGamePhotos, useSetRoundScreenStatus } from "../../hooks/use-play";
import { RoundsTab } from "./rounds-tab";

// Galeria das fotos do Foto Totem na aba Jogadas (spec 0215, RF-1 a RF-6).

type SlideFilter = "ALL" | "ON" | "PENDING" | "OFF" | "NO_CONSENT";
type SlideState = Exclude<SlideFilter, "ALL">;

const SLIDE_LABELS: Record<SlideState, string> = { ON: "No slide", PENDING: "Aguardando aprovação", OFF: "Fora do slide", NO_CONSENT: "Não aceitou aparecer" };
const SLIDE_BADGE: Record<SlideState, string> = {
  ON: "bg-primary text-primary-foreground",
  PENDING: "bg-secondary text-secondary-foreground",
  OFF: "bg-muted text-muted-foreground",
  NO_CONSENT: "bg-background/80 text-muted-foreground",
};
const ZIP_MAX = 200;

type GalleryPhoto = { roundId: string; playedAt: Date | string | null; imageUrl: string; photoPagePath: string; slideState: SlideState; lead: { id: string; name: string } | null };

export function PhotoRoundsSwitch({ gameId }: { gameId: string }) {
  const [view, setView] = useState<"photos" | "list">("photos");
  return (
    <div className="space-y-3">
      <div className="inline-flex rounded-full border p-0.5 text-sm">
        {(["photos", "list"] as const).map((option) => (
          <button key={option} type="button" onClick={() => setView(option)} className={`rounded-full px-4 py-1.5 font-medium ${view === option ? "bg-primary text-primary-foreground" : "text-muted-foreground"}`}>
            {option === "photos" ? "Fotos" : "Lista"}
          </button>
        ))}
      </div>
      {view === "photos" ? <PhotoGalleryTab gameId={gameId} /> : <RoundsTab gameId={gameId} />}
    </div>
  );
}

function formatPlayedAt(value: Date | string | null): string {
  return value ? new Date(value).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";
}

export function PhotoGalleryTab({ gameId }: { gameId: string }) {
  const [page, setPage] = useState(0);
  const [day, setDay] = useState("");
  const [slide, setSlide] = useState<SlideFilter>("ALL");
  const [openPhoto, setOpenPhoto] = useState<GalleryPhoto | null>(null);
  const { data, isLoading } = usePlayGamePhotos({ gameId, page, day: day || null, slide });
  const setScreen = useSetRoundScreenStatus();
  const total = data?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / (data?.pageSize ?? 24)));

  const changeFilter = (next: { day?: string; slide?: SlideFilter }) => {
    if (next.day !== undefined) setDay(next.day);
    if (next.slide !== undefined) setSlide(next.slide);
    setPage(0);
  };

  const zipHref = `/api/play/games/${gameId}/photos-zip?${new URLSearchParams({ ...(day ? { day } : {}), slide }).toString()}`;

  const changeScreen = (photo: GalleryPhoto, status: "APPROVED" | "HIDDEN") =>
    setScreen.mutate(
      { gameId, roundId: photo.roundId, status },
      {
        onSuccess: () => {
          toast.success(status === "HIDDEN" ? "Foto tirada do slide." : "Foto no slide.");
          setOpenPhoto((current) => (current && current.roundId === photo.roundId ? { ...current, slideState: status === "HIDDEN" ? "OFF" : "ON" } : current));
        },
        onError: (error) => toast.error(error.message),
      },
    );

  const copyLink = async (photo: GalleryPhoto) => {
    await navigator.clipboard.writeText(`${window.location.origin}${photo.photoPagePath}`);
    toast.success("Link da foto copiado.");
  };

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <div className="space-y-1">
          <span className="text-xs text-muted-foreground">Dia</span>
          <Input type="date" value={day} onChange={(event) => changeFilter({ day: event.target.value })} className="h-9 w-40" />
        </div>
        <div className="space-y-1">
          <span className="text-xs text-muted-foreground">Slide</span>
          <Select value={slide} onValueChange={(value) => changeFilter({ slide: value as SlideFilter })}>
            <SelectTrigger className="h-9 w-48">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="ALL">Todas</SelectItem>
              {(Object.keys(SLIDE_LABELS) as SlideState[]).map((state) => (
                <SelectItem key={state} value={state}>
                  {SLIDE_LABELS[state]}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="ml-auto flex items-center gap-2">
          <span className="text-sm text-muted-foreground">{total} foto(s)</span>
          {total === 0 ? (
            <Button size="sm" variant="outline" disabled className="gap-1.5">
              <DownloadIcon className="size-4" /> Baixar todas
            </Button>
          ) : total > ZIP_MAX ? (
            <Button size="sm" variant="outline" className="gap-1.5" onClick={() => toast.info(`São ${total} fotos. Escolha um dia para baixar até ${ZIP_MAX} de uma vez.`)}>
              <DownloadIcon className="size-4" /> Baixar todas
            </Button>
          ) : (
            <Button size="sm" variant="outline" asChild className="gap-1.5">
              <a href={zipHref} download>
                <DownloadIcon className="size-4" /> Baixar todas
              </a>
            </Button>
          )}
        </div>
      </div>

      {isLoading ? <p className="text-sm text-muted-foreground">Carregando…</p> : null}
      {!isLoading && total === 0 ? <p className="text-sm text-muted-foreground">Nenhuma foto {day || slide !== "ALL" ? "com esses filtros" : "ainda"}.</p> : null}

      <div className="grid grid-cols-3 gap-2 sm:grid-cols-4 lg:grid-cols-6">
        {(data?.photos ?? []).map((photo) => (
          <button key={photo.roundId} type="button" onClick={() => setOpenPhoto(photo)} className="group relative aspect-[9/16] overflow-hidden rounded-lg border bg-muted text-left">
            <GalleryImage src={photo.imageUrl} alt="Foto do Foto Totem" className="size-full object-cover transition-transform group-hover:scale-105" />
            <span className={`absolute left-1.5 top-1.5 rounded-full px-2 py-0.5 text-[10px] font-semibold ${SLIDE_BADGE[photo.slideState]}`}>{SLIDE_LABELS[photo.slideState]}</span>
            <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-2 pb-1.5 pt-6 text-[11px] font-medium text-white">{formatPlayedAt(photo.playedAt)}</span>
          </button>
        ))}
      </div>

      {pageCount > 1 ? (
        <div className="flex items-center justify-center gap-3">
          <Button size="icon" variant="outline" className="size-8" disabled={page === 0} onClick={() => setPage(page - 1)} aria-label="Página anterior">
            <ChevronLeftIcon className="size-4" />
          </Button>
          <span className="text-sm tabular-nums">
            {page + 1} / {pageCount}
          </span>
          <Button size="icon" variant="outline" className="size-8" disabled={page + 1 >= pageCount} onClick={() => setPage(page + 1)} aria-label="Próxima página">
            <ChevronRightIcon className="size-4" />
          </Button>
        </div>
      ) : null}

      <Dialog open={Boolean(openPhoto)} onOpenChange={(isOpen) => !isOpen && setOpenPhoto(null)}>
        <DialogContent className="max-h-[95dvh] max-w-md overflow-y-auto">
          {openPhoto ? (
            <div className="space-y-3">
              <DialogTitle className="text-base">Foto de {formatPlayedAt(openPhoto.playedAt)}</DialogTitle>
              <GalleryImage src={openPhoto.imageUrl} alt="Foto do Foto Totem" className="max-h-[65dvh] w-full rounded-lg object-contain" />
              <div className="flex flex-wrap items-center gap-2 text-sm">
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${SLIDE_BADGE[openPhoto.slideState]}`}>{SLIDE_LABELS[openPhoto.slideState]}</span>
                {openPhoto.lead ? (
                  <Link href={`/contatos/${openPhoto.lead.id}`} className="text-primary hover:underline">
                    {openPhoto.lead.name}
                  </Link>
                ) : (
                  <span className="text-muted-foreground">Sem cadastro</span>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" asChild className="gap-1.5">
                  <a href={openPhoto.imageUrl} download target="_blank" rel="noreferrer">
                    <DownloadIcon className="size-4" /> Baixar
                  </a>
                </Button>
                <Button size="sm" variant="outline" className="gap-1.5" onClick={() => void copyLink(openPhoto)}>
                  <CopyIcon className="size-4" /> Copiar link
                </Button>
                {openPhoto.slideState === "ON" ? (
                  <Button size="sm" variant="outline" className="gap-1.5" disabled={setScreen.isPending} onClick={() => changeScreen(openPhoto, "HIDDEN")}>
                    <EyeOffIcon className="size-4" /> Tirar do slide
                  </Button>
                ) : openPhoto.slideState !== "NO_CONSENT" ? (
                  <Button size="sm" variant="outline" className="gap-1.5" disabled={setScreen.isPending} onClick={() => changeScreen(openPhoto, "APPROVED")}>
                    <EyeIcon className="size-4" /> Pôr no slide
                  </Button>
                ) : null}
              </div>
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  );
}

function GalleryImage({ src, alt, className }: { src: string; alt: string; className: string }) {
  const [hasFailed, setHasFailed] = useState(false);
  if (hasFailed) {
    return (
      <div className={`grid place-items-center gap-1 text-center text-xs text-muted-foreground ${className}`}>
        <ImageOffIcon className="size-5" />
        Foto indisponível
      </div>
    );
  }
  return <img src={src} alt={alt} loading="lazy" onError={() => setHasFailed(true)} className={className} />;
}
