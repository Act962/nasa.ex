import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { TotemClient } from "@/features/play/components/totem/totem-client";
import { loadPlayInstallInfo } from "@/features/play/server/play-install";
import { playGameIconPath } from "@/features/play/lib/play-covers";
import { PLAY_DEVICE_TOKEN_PARAM } from "@/features/play/lib/play-constants";

// Tela do totem do Órbita Play (spec 0204). Pública, mas só joga com aparelho vinculado.

type PageProps = {
  params: Promise<{ gameId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

// Ao instalar, o ícone é a capa do jogo com o logo Órbita Play e o nome é o do jogo.
export async function generateMetadata({ params, searchParams }: PageProps): Promise<Metadata> {
  const { gameId } = await params;
  const query = await searchParams;
  const deviceToken = typeof query[PLAY_DEVICE_TOKEN_PARAM] === "string" ? query[PLAY_DEVICE_TOKEN_PARAM] : null;
  const game = await loadPlayInstallInfo(gameId);
  const appName = game?.name ?? "Órbita Play";
  const manifestQuery = deviceToken ? `?${PLAY_DEVICE_TOKEN_PARAM}=${encodeURIComponent(deviceToken)}` : "";
  return {
    title: appName,
    manifest: game ? `/totem/${gameId}/app-manifest${manifestQuery}` : "/play-manifest.webmanifest",
    robots: { index: false, follow: false },
    appleWebApp: { capable: true, title: appName, statusBarStyle: "black-translucent" },
    icons: game ? { icon: playGameIconPath(game.type, 192), apple: playGameIconPath(game.type, 512) } : undefined,
  };
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, maximumScale: 1, userScalable: false, themeColor: "#0f172a" };

export default async function Page({ params }: PageProps) {
  const { gameId } = await params;
  return (
    <Suspense>
      <TotemClient gameId={gameId} />
    </Suspense>
  );
}
