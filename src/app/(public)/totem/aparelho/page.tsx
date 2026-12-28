import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { DeviceHomeClient } from "@/features/play/components/totem/device-home-client";

// Tela do aparelho com vários jogos (spec 0208). Pública, mas só funciona com a chave do aparelho.

export const metadata: Metadata = {
  title: "Órbita Play",
  manifest: "/play-manifest.webmanifest",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Órbita Play", statusBarStyle: "black-translucent" },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, maximumScale: 1, userScalable: false, themeColor: "#0f172a" };

export default function Page() {
  return (
    <Suspense>
      <DeviceHomeClient />
    </Suspense>
  );
}
