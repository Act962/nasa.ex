import type { Metadata, Viewport } from "next";
import { MyVisitorPhotos } from "@/features/play/components/visitor/my-visitor-photos";

// "Minhas fotos" do Foto Totem (spec 0216, RF-8): só funciona no navegador que tirou as fotos.

type PageProps = { params: Promise<{ gameId: string }> };

export const metadata: Metadata = { title: "Órbita Play — minhas fotos", robots: { index: false, follow: false } };

export const viewport: Viewport = { width: "device-width", initialScale: 1, maximumScale: 1, themeColor: "#0f172a" };

export default async function Page({ params }: PageProps) {
  const { gameId } = await params;
  return <MyVisitorPhotos gameId={gameId} />;
}
