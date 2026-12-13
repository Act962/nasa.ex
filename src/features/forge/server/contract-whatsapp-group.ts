import "server-only";
import { z } from "zod";
import prisma from "@/lib/prisma";
import type { LeadAction } from "@/generated/prisma/enums";
import { isWebhookSignatureValid } from "@/modules/webhooks";
import { createNotification } from "@/features/admin/lib/notification-service";
import { notifyInternalLeadChannel } from "@/features/leads/lib/history";

// O n8n cria o grupo do WhatsApp do cliente e avisa aqui, assinado com o segredo do destino de webhook
// que recebeu o `contract.signed` (spec 0179, F2). A empresa sai do destino, nunca do corpo.

const CONTRACT_SIGNED_EVENT = "contract.signed";
const ERROR_MAX_LENGTH = 500;
const GROUP_NAME_MAX_LENGTH = 100;
// Comparar pelos últimos 8 dígitos evita a diferença do nono dígito entre o número salvo e o enviado.
const PHONE_MATCH_DIGITS = 8;

const groupNoticeSchema = z.discriminatedUnion("status", [
  z.object({
    status: z.literal("created"),
    contractId: z.string().min(1),
    groupJid: z.string().trim().regex(/@g\.us$/, "groupJid precisa terminar em @g.us"),
    groupName: z.string().trim().min(1).max(GROUP_NAME_MAX_LENGTH),
    inviteLink: z.string().trim().url().nullish(),
    isClientAdded: z.boolean().nullish(),
    instancePhone: z.string().nullish(),
  }),
  z.object({
    status: z.literal("failed"),
    contractId: z.string().min(1),
    error: z.string().trim().min(1),
  }),
]);

export type GroupNotice = z.infer<typeof groupNoticeSchema>;

export interface GroupNoticeResult {
  httpStatus: 200 | 400 | 401 | 404;
  body: Record<string, unknown>;
}

const lastDigits = (value: string) => value.replace(/\D/g, "").slice(-PHONE_MATCH_DIGITS);

function readClientName(clientData: unknown, leadName: string | null): string {
  if (clientData && typeof clientData === "object") {
    const clientName = (clientData as Record<string, unknown>).name;
    if (typeof clientName === "string" && clientName.trim()) return clientName.trim();
  }
  return leadName ?? "cliente";
}

async function findInstanceIdByPhone(organizationId: string, instancePhone: string | null | undefined) {
  const wantedDigits = instancePhone ? lastDigits(instancePhone) : "";
  if (wantedDigits.length < PHONE_MATCH_DIGITS) return null;
  const instances = await prisma.whatsAppInstance.findMany({
    where: { organizationId, phoneNumber: { not: null } },
    select: { id: true, phoneNumber: true },
  });
  return instances.find((instance) => lastDigits(instance.phoneNumber ?? "") === wantedDigits)?.id ?? null;
}

export async function recordContractWhatsappGroup(params: {
  endpointId: string | null;
  signatureHeader: string | null;
  rawBody: string;
  now?: Date;
}): Promise<GroupNoticeResult> {
  const unauthorized: GroupNoticeResult = { httpStatus: 401, body: { error: "Assinatura inválida" } };
  if (!params.endpointId || !params.signatureHeader) return unauthorized;

  const endpoint = await prisma.webhookEndpoint.findUnique({
    where: { id: params.endpointId },
    select: { organizationId: true, secret: true, isActive: true, events: true },
  });
  const now = params.now ?? new Date();
  const isSignatureValid =
    !!endpoint &&
    endpoint.isActive &&
    endpoint.events.includes(CONTRACT_SIGNED_EVENT) &&
    isWebhookSignatureValid({
      secret: endpoint.secret,
      signatureHeader: params.signatureHeader,
      body: params.rawBody,
      nowSeconds: Math.floor(now.getTime() / 1000),
    });
  if (!endpoint || !isSignatureValid) return unauthorized;

  let payload: GroupNotice;
  try {
    const parsed = groupNoticeSchema.safeParse(JSON.parse(params.rawBody));
    if (!parsed.success) {
      return { httpStatus: 400, body: { error: parsed.error.issues[0]?.message ?? "Corpo inválido" } };
    }
    payload = parsed.data;
  } catch {
    return { httpStatus: 400, body: { error: "Corpo precisa ser JSON" } };
  }

  const contract = await prisma.forgeContract.findFirst({
    where: { id: payload.contractId, organizationId: endpoint.organizationId },
    select: {
      id: true,
      leadId: true,
      createdById: true,
      clientData: true,
      whatsappGroupStatus: true,
      whatsappGroupJid: true,
      lead: { select: { name: true, currentAction: true } },
    },
  });
  if (!contract) return { httpStatus: 404, body: { error: "Contrato não encontrado" } };

  if (payload.status === "created") {
    const instanceId = await findInstanceIdByPhone(endpoint.organizationId, payload.instancePhone);
    const isSameGroupAgain = contract.whatsappGroupStatus === "CREATED" && contract.whatsappGroupJid === payload.groupJid;
    await prisma.forgeContract.update({
      where: { id: contract.id },
      data: {
        whatsappGroupJid: payload.groupJid,
        whatsappGroupName: payload.groupName,
        whatsappGroupInviteLink: payload.inviteLink ?? null,
        whatsappGroupStatus: "CREATED",
        whatsappGroupError: null,
        isClientInWhatsappGroup: payload.isClientAdded ?? null,
        whatsappGroupInstanceId: instanceId,
        whatsappGroupUpdatedAt: now,
      },
    });

    if (!isSameGroupAgain && contract.leadId && contract.lead) {
      await recordLeadGroupNote({
        leadId: contract.leadId,
        currentAction: contract.lead.currentAction,
        groupName: payload.groupName,
        inviteLink: payload.inviteLink ?? null,
        isClientAdded: payload.isClientAdded ?? null,
      });
    }
    return { httpStatus: 200, body: { ok: true, isDuplicate: isSameGroupAgain } };
  }

  // Grupo que já existe vale mais que uma falha que chegue depois (ex.: reenvio do aviso).
  if (contract.whatsappGroupStatus === "CREATED") {
    return { httpStatus: 200, body: { ok: true, ignored: "group_already_created" } };
  }

  const errorMessage = payload.error.slice(0, ERROR_MAX_LENGTH);
  const isNewFailure = contract.whatsappGroupStatus !== "FAILED";
  await prisma.forgeContract.update({
    where: { id: contract.id },
    data: { whatsappGroupStatus: "FAILED", whatsappGroupError: errorMessage, whatsappGroupUpdatedAt: now },
  });

  if (isNewFailure) {
    const clientName = readClientName(contract.clientData, contract.lead?.name ?? null);
    await createNotification({
      userId: contract.createdById,
      organizationId: endpoint.organizationId,
      type: "CUSTOM",
      appKey: "forge",
      title: `Grupo do WhatsApp não foi criado — ${clientName}`,
      body: errorMessage,
      actionUrl: "/forge?tab=contracts",
      severity: "warning",
      metadata: { kind: "contract_whatsapp_group", contractId: contract.id },
    }).catch((error: unknown) => console.warn("[contract-whatsapp-group] aviso não enviado", contract.id, error));
  }
  return { httpStatus: 200, body: { ok: true } };
}

async function recordLeadGroupNote(params: {
  leadId: string;
  currentAction: LeadAction;
  groupName: string;
  inviteLink: string | null;
  isClientAdded: boolean | null;
}) {
  try {
    const clientNote = params.isClientAdded === false ? " O cliente recebeu o link para entrar." : "";
    await prisma.leadHistory.create({
      data: {
        leadId: params.leadId,
        action: params.currentAction,
        eventType: "NOTE",
        notes: `Grupo do WhatsApp criado: ${params.groupName}${params.inviteLink ? ` (${params.inviteLink})` : ""}.${clientNote}`,
      },
    });
    await notifyInternalLeadChannel(params.leadId, "NOTE");
  } catch (error) {
    console.warn("[contract-whatsapp-group] nota no lead não gravada", params.leadId, error);
  }
}
