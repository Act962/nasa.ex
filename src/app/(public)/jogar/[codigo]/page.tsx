import type { Metadata, Viewport } from "next";
import { LivePlayerClient } from "@/features/play/components/live/live-player-client";

// Celular do jogador no Bingo e na Adedonha (spec 0205). Pública: entra pelo QR do telão.

export const metadata: Metadata = { title: "Órbita Play", robots: { index: false, follow: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, maximumScale: 1, themeColor: "#0f172a" };

export default async function Page({ params }: { params: Promise<{ codigo: string }> }) {
  const { codigo } = await params;
  return <LivePlayerClient code={codigo} />;
}
