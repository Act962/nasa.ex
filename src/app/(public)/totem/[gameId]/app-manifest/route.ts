import { NextResponse } from "next/server";
import { loadPlayInstallInfo } from "@/features/play/server/play-install";
import { playGameIconPath } from "@/features/play/lib/play-covers";
import { PLAY_DEVICE_TOKEN_PARAM } from "@/features/play/lib/play-constants";

// Manifesto de instalação de um jogo: nome do jogo embaixo do ícone (capa + logo Órbita Play).
export async function GET(request: Request, { params }: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await params;
  const game = await loadPlayInstallInfo(gameId);
  if (!game) return NextResponse.json({ error: "not_found" }, { status: 404 });

  const deviceToken = new URL(request.url).searchParams.get(PLAY_DEVICE_TOKEN_PARAM);
  const gamePath = `/totem/${gameId}`;
  const startUrl = deviceToken ? `${gamePath}?${PLAY_DEVICE_TOKEN_PARAM}=${encodeURIComponent(deviceToken)}` : gamePath;

  const manifest = {
    id: gamePath,
    name: game.name,
    short_name: game.name.slice(0, 30),
    description: "Jogo do Órbita Play",
    start_url: startUrl,
    scope: gamePath,
    display: "fullscreen",
    orientation: "any",
    background_color: "#0f172a",
    theme_color: "#0f172a",
    icons: [
      { src: playGameIconPath(game.type, 192), sizes: "192x192", type: "image/png", purpose: "any" },
      { src: playGameIconPath(game.type, 512), sizes: "512x512", type: "image/png", purpose: "any" },
      { src: playGameIconPath(game.type, 512), sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
  return new NextResponse(JSON.stringify(manifest), {
    headers: { "Content-Type": "application/manifest+json", "Cache-Control": "private, no-store" },
  });
}
