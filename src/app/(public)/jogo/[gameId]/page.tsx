import type { Metadata, Viewport } from "next";
import { OnlinePlayClient } from "@/features/play/components/online/online-play-client";
import { loadPlayInstallInfo } from "@/features/play/server/play-install";
import { playGameIconPath } from "@/features/play/lib/play-covers";

// Link aberto do Órbita Play (spec 0207). Público: o servidor confere se o modo online está ligado.

type PageProps = { params: Promise<{ gameId: string }> };

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { gameId } = await params;
  const game = await loadPlayInstallInfo(gameId);
  return {
    title: game?.name ?? "Órbita Play",
    robots: { index: false, follow: false },
    icons: game ? { icon: playGameIconPath(game.type, 192), apple: playGameIconPath(game.type, 512) } : undefined,
    openGraph: game ? { title: game.name, images: [playGameIconPath(game.type, 512)] } : undefined,
  };
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, maximumScale: 1, themeColor: "#0f172a" };

export default async function Page({ params }: PageProps) {
  const { gameId } = await params;
  return <OnlinePlayClient gameId={gameId} />;
}
