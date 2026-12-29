import type { Metadata, Viewport } from "next";
import { LivePlayerClient } from "@/features/play/components/live/live-player-client";

// Entrada pelo código da sala, para quem não leu o QR (spec 0205).

export const metadata: Metadata = { title: "Órbita Play", robots: { index: false, follow: false } };
export const viewport: Viewport = { width: "device-width", initialScale: 1, maximumScale: 1, themeColor: "#0f172a" };

export default function Page() {
  return <LivePlayerClient code="" />;
}
