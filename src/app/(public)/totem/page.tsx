import type { Metadata, Viewport } from "next";
import { TotemLauncher } from "@/features/play/components/totem/totem-launcher";

// Porta de entrada do APK do totem (spec 0204, RF-15): abre o último jogo vinculado ou pede o link.

export const metadata: Metadata = {
  title: "Órbita Play",
  manifest: "/play-manifest.webmanifest",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, maximumScale: 1, userScalable: false, themeColor: "#0f172a" };

export default function Page() {
  return <TotemLauncher />;
}
