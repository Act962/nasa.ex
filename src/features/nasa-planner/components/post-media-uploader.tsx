"use client";

import { useRef, useState, useSyncExternalStore } from "react";
import {
  ImageIcon,
  VideoIcon,
  UploadIcon,
  Trash2Icon,
  CircleDotIcon,
  FileVideoIcon,
  LayersIcon,
} from "lucide-react";
import { OrbitaSpinner } from "@/components/orbita-spinner";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  useUploadPlannerPostImage, useAttachVideo,
  useRemovePostMedia, useRemovePostSlide, useAddSlidesBatch,
} from "../hooks/use-nasa-planner";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { TeleprompterRecorder } from "./teleprompter/teleprompter-recorder";
import { VideoCaptionsEditor } from "./teleprompter/video-captions-editor";
import { canRecordInThisBrowser } from "./teleprompter/use-camera-recorder";
import { getPlannerMediaUrl } from "../lib/post-media";

interface Slide {
  id: string;
  order: number;
  imageKey?: string | null;
  videoKey?: string | null;
}

interface Props {
  postId: string;
  postType: string;
  hasImage: boolean;
  hasVideo: boolean;
  thumbnailUrl?: string | null;
  slides?: Slide[];
  onDone?: () => void;
  /** Texto do teleprompter do "Gravar vídeo" (spec 0177): a Legenda do post. */
  teleprompterText?: string;
  onSaveTeleprompterText?: (text: string) => void;
  /** `videoTranscriptionData` do post: legenda com tempo. */
  videoCaptions?: unknown;
}

const subscribeNoop = () => () => undefined;

export function PostMediaUploader({
  postId, postType, hasImage, hasVideo, thumbnailUrl, slides = [], onDone,
  teleprompterText = "", onSaveTeleprompterText, videoCaptions,
}: Props) {
  const isCarousel = postType === "CAROUSEL";
  const isReel = postType === "REEL";

  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const carouselInputRef = useRef<HTMLInputElement>(null);

  const [uploading, setUploading] = useState(false);
  const [uploadingIdx, setUploadingIdx] = useState<number | null>(null);
  const [isRecorderOpen, setIsRecorderOpen] = useState(false);
  const canRecord = useSyncExternalStore(subscribeNoop, canRecordInThisBrowser, () => false);

  const uploadImage = useUploadPlannerPostImage();
  const addSlidesBatch = useAddSlidesBatch();
  const attachVideo = useAttachVideo();
  const removeMedia = useRemovePostMedia();
  const removeSlide = useRemovePostSlide();

  async function uploadSingleImage(file: File, slideOrder: number) {
    const res = await fetch("/api/s3/upload", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ filename: file.name, contentType: file.type, size: file.size, isImage: true }),
    });
    if (!res.ok) { const err = await res.json(); throw new Error(err.error ?? "Erro ao obter URL de upload"); }
    const { presignedUrl, key } = await res.json();
    await fetch(presignedUrl, { method: "PUT", body: file, headers: { "Content-Type": file.type } });
    await uploadImage.mutateAsync({ postId, imageKey: key, slideOrder });
    return key;
  }

  async function handleImageFile(file: File) {
    setUploading(true);
    try {
      await uploadSingleImage(file, 1);
      toast.success("Imagem adicionada!");
      onDone?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao fazer upload");
    } finally {
      setUploading(false);
    }
  }

  async function handleCarouselFiles(files: FileList) {
    setUploading(true);
    try {
      const keys = await Promise.all(
        Array.from(files).map(async (file, i) => {
          setUploadingIdx(i + 1);
          const res = await fetch("/api/s3/upload", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ filename: file.name, contentType: file.type, size: file.size, isImage: true }),
          });
          if (!res.ok) { const err = await res.json(); throw new Error(err.error ?? "Erro ao obter URL de upload"); }
          const { presignedUrl, key } = await res.json();
          await fetch(presignedUrl, { method: "PUT", body: file, headers: { "Content-Type": file.type } });
          return key as string;
        })
      );
      await addSlidesBatch.mutateAsync({ postId, imageKeys: keys });
      toast.success(`${keys.length} slide${keys.length !== 1 ? "s" : ""} adicionado${keys.length !== 1 ? "s" : ""}!`);
      onDone?.();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao fazer upload");
    } finally {
      setUploading(false);
      setUploadingIdx(null);
    }
  }

  async function uploadVideo(file: File, videoDuration?: number) {
    const response = await fetch("/api/s3/upload-video", {
      method: "POST",
      headers: { "Content-Type": file.type, "Content-Length": String(file.size), "x-filename": file.name },
      body: file,
    });
    if (!response.ok) { const responseBody = await response.json(); throw new Error(responseBody.error ?? "Erro ao fazer upload do vídeo"); }
    const { key } = await response.json();
    await attachVideo.mutateAsync({ postId, videoKey: key, videoDuration });
    toast.success("Vídeo adicionado!");
    onDone?.();
  }

  async function handleVideoFile(file: File) {
    setUploading(true);
    try {
      await uploadVideo(file);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao fazer upload do vídeo");
    } finally {
      setUploading(false);
    }
  }

  // Tomada escolhida no gravador. Erro sobe para o gravador manter a tomada (CB-10).
  async function handleRecordedVideo(file: File, durationSeconds: number) {
    if (hasVideo && !window.confirm("Este post já tem vídeo. Substituir pela gravação?")) {
      throw new Error("Substituição cancelada");
    }
    setUploading(true);
    try {
      await uploadVideo(file, durationSeconds);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Erro ao fazer upload do vídeo");
      throw error;
    } finally {
      setUploading(false);
    }
  }

  async function handleRemoveImage() {
    await removeMedia.mutateAsync({ postId, type: "image" });
    toast.success("Imagem removida!");
    onDone?.();
  }

  async function handleRemoveVideo() {
    await removeMedia.mutateAsync({ postId, type: "video" });
    toast.success("Vídeo removido!");
    onDone?.();
  }

  async function handleRemoveSlide(slideId: string) {
    await removeSlide.mutateAsync({ postId, slideId });
    onDone?.();
  }

  // ── CARROSSEL ─────────────────────────────────────────────────────────────
  if (isCarousel) {
    return (
      <div className="space-y-3">
        <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground flex items-center gap-1.5">
          <LayersIcon className="size-3.5" /> Slides do carrossel
          {slides.length > 0 && (
            <Badge variant="secondary" className="ml-1">{slides.length}</Badge>
          )}
        </Label>

        {/* Slide grid */}
        {slides.length > 0 && (
          <div className="grid grid-cols-3 gap-2">
            {slides.map((slide, idx) => (
              <div key={slide.id} className="relative group aspect-square rounded-lg overflow-hidden bg-muted border">
                {slide.imageKey ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img
                    src={getPlannerMediaUrl(slide.imageKey)}
                    alt={`Slide ${idx + 1}`}
                    className="w-full h-full object-cover"
                    onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }}
                  />
                ) : slide.videoKey ? (
                  <div className="w-full h-full flex items-center justify-center">
                    <FileVideoIcon className="size-6 text-muted-foreground" />
                  </div>
                ) : (
                  <div className="w-full h-full flex items-center justify-center">
                    <ImageIcon className="size-6 text-muted-foreground/40" />
                  </div>
                )}

                {/* Order badge */}
                <div className="absolute top-1 left-1 bg-black/60 text-white text-[10px] font-medium rounded px-1 py-0.5">
                  {idx + 1}
                </div>

                {/* Remover slide — alvo próprio no canto. Antes era um
                    `inset-0` invisível: em touch, tocar no slide apagava. */}
                <button
                  type="button"
                  onClick={() => handleRemoveSlide(slide.id)}
                  disabled={
                    removeSlide.isPending &&
                    removeSlide.variables?.slideId === slide.id
                  }
                  className="absolute top-1 right-1 size-6 rounded-full bg-destructive text-destructive-foreground flex items-center justify-center shadow-md disabled:opacity-50"
                  title="Remover slide"
                  aria-label="Remover slide"
                >
                  {removeSlide.isPending &&
                  removeSlide.variables?.slideId === slide.id
                    ? <OrbitaSpinner className="size-3 " />
                    : <Trash2Icon className="size-3" />}
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Multi-file upload */}
        <input
          ref={carouselInputRef}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            if (e.target.files?.length) handleCarouselFiles(e.target.files);
            e.target.value = "";
          }}
        />
        <button
          type="button"
          disabled={uploading}
          onClick={() => carouselInputRef.current?.click()}
          className="w-full border-2 border-dashed rounded-lg p-5 flex flex-col items-center gap-2 text-muted-foreground hover:border-primary hover:text-primary transition-colors disabled:opacity-50"
        >
          {uploading
            ? <OrbitaSpinner className="size-5 " />
            : <UploadIcon className="size-5" />}
          <span className="text-sm font-medium">
            {uploading
              ? uploadingIdx !== null ? `Enviando slide ${uploadingIdx}...` : "Enviando..."
              : slides.length > 0 ? "Adicionar mais slides" : "Selecionar imagens"}
          </span>
          <span className="text-xs">Selecione múltiplas imagens • PNG, JPG, WEBP até 20 MB cada</span>
        </button>
      </div>
    );
  }

  // ── SINGLE (STATIC / STORY / REEL) ────────────────────────────────────────
  return (
    <div className="space-y-3">
      {(hasImage || hasVideo) && (
        <div className="space-y-2">
          <Label className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Mídia atual
          </Label>

          {hasImage && (
            <div className="flex items-center gap-3 p-2 rounded-lg border bg-muted/30">
              {thumbnailUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={getPlannerMediaUrl(thumbnailUrl)}
                  alt="thumbnail"
                  className="size-12 rounded object-cover shrink-0"
                  onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = "none"; }}
                />
              ) : (
                <div className="size-12 rounded bg-muted flex items-center justify-center shrink-0">
                  <ImageIcon className="size-5 text-muted-foreground" />
                </div>
              )}
              <span className="text-sm flex-1 truncate text-muted-foreground">Imagem do post</span>
              <Button
                variant="destructive"
                size="sm"
                className="gap-1.5 shrink-0"
                onClick={handleRemoveImage}
                disabled={removeMedia.isPending}
              >
                {removeMedia.isPending ? <OrbitaSpinner className="size-3.5 " /> : <Trash2Icon className="size-3.5" />}
                Excluir
              </Button>
            </div>
          )}

          {hasVideo && (
            <div className="space-y-2">
              <div className="flex items-center gap-3 p-2 rounded-lg border bg-muted/30">
                <div className="size-12 rounded bg-muted flex items-center justify-center shrink-0">
                  <FileVideoIcon className="size-5 text-muted-foreground" />
                </div>
                <span className="text-sm flex-1 truncate text-muted-foreground">Vídeo do post</span>
                <Button
                  variant="destructive"
                  size="sm"
                  className="gap-1.5 shrink-0"
                  onClick={handleRemoveVideo}
                  disabled={removeMedia.isPending}
                >
                  {removeMedia.isPending ? <OrbitaSpinner className="size-3.5 " /> : <Trash2Icon className="size-3.5" />}
                  Excluir
                </Button>
              </div>

              <VideoCaptionsEditor postId={postId} savedCaptions={videoCaptions} />
            </div>
          )}
          <Separator />
        </div>
      )}

      <Tabs defaultValue={isReel ? "video" : "image"}>
        <TabsList className="w-full">
          <TabsTrigger value="image" className="flex-1 gap-1.5">
            <ImageIcon className="size-3.5" /> {hasImage ? "Trocar imagem" : "Adicionar imagem"}
          </TabsTrigger>
          <TabsTrigger value="video" className="flex-1 gap-1.5">
            <VideoIcon className="size-3.5" /> {hasVideo ? "Trocar vídeo" : "Adicionar vídeo"}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="image" className="mt-3">
          <input
            ref={imageInputRef}
            type="file"
            accept="image/*"
            multiple
            className="hidden"
            onChange={(e) => {
              const files = e.target.files;
              if (!files?.length) return;
              if (files.length === 1) {
                handleImageFile(files[0]);
              } else {
                handleCarouselFiles(files);
              }
              e.target.value = "";
            }}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => imageInputRef.current?.click()}
            className="w-full border-2 border-dashed rounded-lg p-5 flex flex-col items-center gap-2 text-muted-foreground hover:border-primary hover:text-primary transition-colors disabled:opacity-50"
          >
            {uploading ? <OrbitaSpinner className="size-5 " /> : <UploadIcon className="size-5" />}
            <span className="text-sm font-medium">{uploading ? "Enviando..." : "Clique para selecionar imagem"}</span>
            <span className="text-xs">PNG, JPG, WEBP até 20 MB</span>
          </button>
        </TabsContent>

        <TabsContent value="video" className="mt-3">
          <input
            ref={videoInputRef}
            type="file"
            accept="video/*"
            className="hidden"
            onChange={(e) => { const f = e.target.files?.[0]; if (f) handleVideoFile(f); e.target.value = ""; }}
          />
          <button
            type="button"
            disabled={uploading}
            onClick={() => videoInputRef.current?.click()}
            className="w-full border-2 border-dashed rounded-lg p-5 flex flex-col items-center gap-2 text-muted-foreground hover:border-primary hover:text-primary transition-colors disabled:opacity-50"
          >
            {uploading ? <OrbitaSpinner className="size-5 " /> : <VideoIcon className="size-5" />}
            <span className="text-sm font-medium">{uploading ? "Enviando..." : "Clique para selecionar vídeo"}</span>
            <span className="text-xs">MP4, MOV, WEBM até 500 MB</span>
          </button>
          {canRecord && (
            <>
              <Button
                type="button"
                variant="outline"
                disabled={uploading}
                onClick={() => setIsRecorderOpen(true)}
                data-guide={GUIDE_ANCHORS.plannerRecordVideo.id}
                className="mt-2 w-full gap-2 rounded-lg"
              >
                <CircleDotIcon className="size-4 text-destructive" /> Gravar vídeo com teleprompter
              </Button>
              <TeleprompterRecorder
                open={isRecorderOpen}
                onOpenChange={setIsRecorderOpen}
                text={teleprompterText}
                onSaveText={onSaveTeleprompterText}
                onUseVideo={handleRecordedVideo}
              />
            </>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
