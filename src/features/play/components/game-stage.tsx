"use client";

import type { ReactNode } from "react";
import { mediaUrl } from "../lib/media-url";
import type { PlayGameSettings } from "../lib/play-settings";

// Fundo e moldura com a marca do cliente (spec 0204, RF-3a). Usado no totem e na prévia.
// `isPageScroll`: tela do celular do jogador, que cresce com o conteúdo e rola a página. A medida por
// tamanho do contêiner ([container-type:size]) prende a altura na tela e cortava o fim (último campo no iPhone).
export function GameStage({ settings, children, className, isPageScroll = false }: { settings: PlayGameSettings; children: ReactNode; className?: string; isPageScroll?: boolean }) {
  const { background } = settings;
  const logo = mediaUrl(settings.logoUrl);
  const image = mediaUrl(background.imageUrl);
  const video = mediaUrl(background.videoUrl);
  const backgroundStyle =
    background.kind === "gradient"
      ? { backgroundImage: `linear-gradient(160deg, ${background.color}, ${background.gradientTo})` }
      : { backgroundColor: background.color };
  return (
    <div className={`relative flex flex-col items-center ${isPageScroll ? "overflow-x-hidden" : "overflow-hidden"} ${className ?? ""}`} style={{ ...backgroundStyle, color: settings.colors.text, fontFamily: settings.fontFamily ?? undefined }}>
      {background.kind === "image" && image ? <img src={image} alt="" className={`${isPageScroll ? "fixed" : "absolute"} inset-0 size-full object-cover`} /> : null}
      {/* Vídeo sem som e em loop; se não carregar, fica a cor de fundo (CA-10). */}
      {background.kind === "video" && video ? <video src={video} autoPlay muted loop playsInline className={`${isPageScroll ? "fixed" : "absolute"} inset-0 size-full object-cover`} /> : null}
      <div className={`relative z-10 flex w-full flex-col items-center ${isPageScroll ? "min-h-dvh flex-1 [container-type:inline-size]" : "size-full [container-type:size]"}`}>
        {logo ? <img src={logo} alt="" className="mt-6 h-16 max-w-[60%] object-contain md:h-20" /> : null}
        {children}
      </div>
    </div>
  );
}
