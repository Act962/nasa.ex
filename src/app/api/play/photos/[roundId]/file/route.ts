import { readPlayPhotoFile } from "@/features/play/server/visitor-key";

// Arquivo da foto do Foto Totem pelo próprio Órbita (spec 0216, RF-13): o celular só salva ou compartilha
// imagem do mesmo endereço. Quem tem o id da foto já a via pela página /foto/<id>.

export const dynamic = "force-dynamic";

export async function GET(_request: Request, { params }: { params: Promise<{ roundId: string }> }) {
  const { roundId } = await params;
  if (!/^[a-z0-9]{10,40}$/i.test(roundId)) return new Response("Foto não encontrada", { status: 404 });
  const file = await readPlayPhotoFile(roundId).catch(() => null);
  if (!file) return new Response("Foto não encontrada", { status: 404 });
  const day = file.playedAt.toISOString().slice(0, 10);
  return new Response(file.body, {
    headers: {
      "Content-Type": "image/jpeg",
      "Content-Disposition": `inline; filename="foto-${day}.jpg"`,
      "Cache-Control": "private, max-age=300",
    },
  });
}
