import type { Metadata } from "next";
import { loadPublicPlayPhoto } from "@/features/play/server/play-photo";
import { SavePhotoButton } from "@/features/play/components/visitor/save-photo-button";

// Página do QR do Foto Totem (spec 0206, RF-6): só a foto daquela jogada, enquanto não expirou.

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Sua foto", robots: { index: false, follow: false } };

export default async function PlayPhotoPage({ params }: { params: Promise<{ roundId: string }> }) {
  const { roundId } = await params;
  const photo = await loadPublicPlayPhoto(roundId).catch(() => null);

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-slate-950 p-6 text-center text-white">
      {photo ? (
        <>
          <h1 className="text-2xl font-extrabold">{photo.gameName}</h1>
          <img src={photo.imageUrl} alt="Sua foto" className="max-h-[70dvh] w-auto max-w-full rounded-2xl shadow-2xl" />
          <SavePhotoButton roundId={roundId} className="rounded-full bg-white px-8 py-3 text-lg font-bold text-slate-900" />
          <p className="max-w-sm text-sm text-white/70">No celular, você também pode tocar e segurar a foto para salvar.</p>
        </>
      ) : (
        <p className="max-w-sm text-lg">Esta foto não existe ou já expirou.</p>
      )}
    </main>
  );
}
