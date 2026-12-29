import { createHash } from "node:crypto";
import { PutObjectCommand } from "@aws-sdk/client-s3";
import { inngest } from "@/inngest/client";
import prisma from "@/lib/prisma";
import { S3 } from "@/lib/s3-client";
import { downloadInboundMedia } from "@/http/whats-oficial/get-media";
import { buildNboxObjectKey } from "@/features/nbox/server/storage-objects";
import { callMessageIdFor, mergeCallMessage } from "@/features/tracking-chat/server/human-call/call-message";
import {
  loadOfficialCallInstance,
  readHumanCallState,
} from "@/features/tracking-chat/server/human-call/human-call-service";

// Gravação pronta na Meta vira arquivo no N-Box e tocador na conversa do lead (spec 0202, RF-21 a RF-23).
// Uma execução por ligação gravada, sem cron. A Meta guarda o áudio por 7 dias, então novas tentativas são seguras.

const RECORDINGS_FOLDER_KEY = "whatsapp-call-recordings";

/** Uma ligação, um arquivo: a nova tentativa reaproveita o que a anterior já guardou, em vez de duplicar. */
function recordingIdFor(metaCallId: string): string {
  return `ligacao-${createHash("sha256").update(metaCallId).digest("hex").slice(0, 32)}`;
}

export const storeCallRecording = inngest.createFunction(
  { id: "chat-store-call-recording", retries: 4, concurrency: { limit: 5 }, idempotency: "event.data.metaCallId" },
  { event: "calls/recording.available" },
  async ({ event, step }) => {
    const { metaCallId, mediaId, mimeType, trackingId } = event.data as {
      metaCallId: string;
      mediaId: string;
      mimeType: string;
      trackingId: string;
    };

    return step.run("baixar-e-guardar", async () => {
      const messageId = callMessageIdFor(metaCallId);
      const recordingId = recordingIdFor(metaCallId);
      const message = await prisma.message.findUnique({
        where: { messageId },
        select: {
          metadata: true,
          createdAt: true,
          conversation: { select: { lead: { select: { id: true, name: true } } } },
        },
      });
      if (!message) return { stored: false, reason: "call_message_not_found" };
      const metadata = (message.metadata ?? {}) as Record<string, unknown>;
      if ((metadata.recording as { nboxItemId?: string } | undefined)?.nboxItemId) return { stored: false, reason: "already_stored" };

      const instance = await loadOfficialCallInstance(trackingId);
      if (!instance) return { stored: false, reason: "instance_not_found" };

      const humanCall = readHumanCallState(metadata);
      const ownerId =
        humanCall?.answeredByUserId ??
        (await prisma.member.findFirst({ where: { organizationId: instance.organizationId, role: "owner" }, select: { userId: true } }))?.userId;
      if (!ownerId) return { stored: false, reason: "no_owner" };

      const audio = await downloadInboundMedia(instance.accessToken, mediaId);
      const leadName = message.conversation.lead?.name ?? "Cliente";
      const startedAt = message.createdAt.toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }).replace(/[/:]/g, "-");
      const fileName = `Ligação – ${leadName} – ${startedAt}.ogg`;
      const fileKey = buildNboxObjectKey(instance.organizationId, fileName, "stored", recordingId);
      await S3.send(
        new PutObjectCommand({
          Bucket: process.env.NEXT_PUBLIC_S3_BUCKET_NAME_IMAGES!,
          Key: fileKey,
          Body: audio.buffer,
          ContentType: audio.mimetype || mimeType,
        }),
      );

      const folder = await prisma.nBoxFolder.upsert({
        where: { organizationId_systemKey: { organizationId: instance.organizationId, systemKey: RECORDINGS_FOLDER_KEY } },
        create: {
          organizationId: instance.organizationId,
          systemKey: RECORDINGS_FOLDER_KEY,
          name: "Ligações gravadas",
          isRestricted: true,
          createdById: ownerId,
        },
        update: {},
        select: { id: true },
      });
      const item = await prisma.nBoxItem.upsert({
        where: { id: recordingId },
        create: {
          id: recordingId,
          organizationId: instance.organizationId,
          folderId: folder.id,
          type: "FILE",
          name: fileName,
          url: fileKey,
          mimeType: audio.mimetype || mimeType,
          size: BigInt(audio.fileSize || audio.buffer.byteLength),
          tags: ["ligacao", ...(message.conversation.lead ? [`lead:${message.conversation.lead.id}`] : [])],
          createdById: ownerId,
        },
        update: {},
        select: { id: true },
      });
      await mergeCallMessage(messageId, { recording: { nboxItemId: item.id, mimeType: audio.mimetype || mimeType } });
      return { stored: true, nboxItemId: item.id };
    });
  },
);
