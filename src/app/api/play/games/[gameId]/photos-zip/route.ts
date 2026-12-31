import { GetObjectCommand } from "@aws-sdk/client-s3";
import { headers } from "next/headers";
import { auth } from "@/lib/auth";
import prisma from "@/lib/prisma";
import { S3 } from "@/lib/s3-client";
import { hasAppPermission } from "@/features/permissions/server/app-permission";
import { PLAY_APP_KEY } from "@/features/play/lib/play-constants";
import { galleryWhere, PHOTO_SLIDE_FILTERS, PHOTO_ZIP_MAX, type PhotoSlideFilter } from "@/features/play/server/photo-gallery";
import { createZipStream } from "@/features/play/server/zip-stream";

// "Baixar todas" da galeria do Foto Totem (spec 0215, RF-4): logado, jogo da empresa ativa e permissão de ver o Play.

export async function GET(request: Request, { params }: { params: Promise<{ gameId: string }> }) {
  const { gameId } = await params;
  const session = await auth.api.getSession({ headers: await headers() });
  const organizationId = session?.session.activeOrganizationId;
  if (!session || !organizationId) return new Response("Não autorizado", { status: 401 });
  if (!(await hasAppPermission(organizationId, session.user.id, PLAY_APP_KEY, "canView"))) return new Response("Sem permissão", { status: 403 });

  const game = await prisma.playGame.findFirst({ where: { id: gameId, organizationId }, select: { id: true, name: true } });
  if (!game) return new Response("Jogo não encontrado", { status: 404 });

  const url = new URL(request.url);
  const slideParam = url.searchParams.get("slide");
  const slide: PhotoSlideFilter = (PHOTO_SLIDE_FILTERS as readonly string[]).includes(slideParam ?? "") ? (slideParam as PhotoSlideFilter) : "ALL";
  const where = galleryWhere(game.id, { day: url.searchParams.get("day"), slide });
  const total = await prisma.playRound.count({ where });
  if (total === 0) return new Response("Nenhuma foto neste filtro", { status: 404 });
  if (total > PHOTO_ZIP_MAX) return new Response(`São ${total} fotos. Filtre por dia para baixar até ${PHOTO_ZIP_MAX} de uma vez.`, { status: 413 });

  const rounds = await prisma.playRound.findMany({ where, orderBy: { playedAt: "asc" }, select: { id: true, photoKey: true, playedAt: true } });
  const bucket = process.env.NEXT_PUBLIC_S3_BUCKET_NAME_IMAGES;
  const stream = createZipStream(
    rounds.map((round, index) => ({
      name: `foto-${String(index + 1).padStart(3, "0")}.jpg`,
      date: round.playedAt ?? new Date(),
      open: async () => {
        try {
          const object = await S3.send(new GetObjectCommand({ Bucket: bucket, Key: round.photoKey as string }));
          return (object.Body as AsyncIterable<Uint8Array> | undefined) ?? null;
        } catch {
          return null;
        }
      },
    })),
  );
  const fileName = `fotos-${game.name.normalize("NFD").replace(/[^\w-]+/g, "-").toLowerCase()}.zip`;
  return new Response(stream, { headers: { "Content-Type": "application/zip", "Content-Disposition": `attachment; filename="${fileName}"`, "Cache-Control": "no-store" } });
}
