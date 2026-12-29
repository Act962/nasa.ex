import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { VisitorPhotoClient } from "@/features/play/components/visitor/visitor-photo-client";

// Celular do visitante no Foto Totem (spec 0211). Público: só funciona com o passe do QR do totem.

type PageProps = { params: Promise<{ gameId: string }> };

export const metadata: Metadata = { title: "Órbita Play — sua foto", robots: { index: false, follow: false } };

export const viewport: Viewport = { width: "device-width", initialScale: 1, maximumScale: 1, themeColor: "#0f172a" };

export default async function Page({ params }: PageProps) {
  const { gameId } = await params;
  return (
    <Suspense>
      <VisitorPhotoClient gameId={gameId} />
    </Suspense>
  );
}
