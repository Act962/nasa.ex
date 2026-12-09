import "server-only";
import prisma from "@/lib/prisma";
import { uazapiFetch } from "@/http/uazapi/client";
import { normalizeWhatsappPhoneBr } from "@/utils/format-phone";
import { notifyInternalLeadChannel } from "@/features/leads/lib/history";
import { resolveOutboundProvider } from "@/features/tracking-chat/lib/providers";
import { firstNameOf } from "@/features/tracking-executions/lib/interpolate-message";

// Grupo do WhatsApp com o cliente, criado pela Uazapi. Processo SÓ da ÓRBITA HUB (spec 0159, RF-11/RF-12, D-5):
// nada daqui aparece no produto. Para desligar, apague a env `CLIENT_GROUP_SECRET`; para remover, apague esta pasta e a rota.

const GROUP_NOTE_PREFIX = "Grupo do WhatsApp criado";
const GROUP_NAME_SUFFIX = " | ÓRBITA HUB";
const GROUP_NAME_MAX_LENGTH = 100;
// Comparar pelos últimos 8 dígitos evita a diferença do nono dígito entre o telefone salvo e o JID devolvido.
const PHONE_MATCH_DIGITS = 8;

export interface ClientGroupConfig {
  secret: string;
  trackingId: string;
  teamPhones: string[];
}

/** Configuração pelas envs; `null` = desligado (o endereço responde 404). */
export function readClientGroupConfig(): ClientGroupConfig | null {
  const secret = process.env.CLIENT_GROUP_SECRET?.trim();
  const trackingId = process.env.CLIENT_GROUP_TRACKING_ID?.trim();
  if (!secret || !trackingId) return null;
  const teamPhones = (process.env.CLIENT_GROUP_TEAM_PHONES ?? "")
    .split(",")
    .map((phone) => normalizeWhatsappPhoneBr(phone))
    .filter((phone): phone is string => !!phone);
  return { secret, trackingId, teamPhones };
}

export class ClientGroupError extends Error {
  constructor(
    message: string,
    readonly status: 404 | 422 | 502,
  ) {
    super(message);
  }
}

interface UazapiCreateGroupResponse {
  group?: { JID?: string };
  failed?: string[];
}

interface UazapiInviteLinkResponse {
  inviteLink?: string;
}

export interface ClientGroupResult {
  groupJid: string;
  inviteLink: string | null;
  isReused: boolean;
  isLeadAdded: boolean;
}

const lastDigits = (value: string) => value.replace(/\D/g, "").slice(-PHONE_MATCH_DIGITS);

/** Nome enviado por quem chama (ex.: automação do n8n) vale como está; sem ele, `<nome do lead> | ÓRBITA HUB`. */
function buildGroupName(leadName: string, requestedName?: string | null): string {
  const customName = requestedName?.trim();
  if (customName) return customName.slice(0, GROUP_NAME_MAX_LENGTH);
  const maxNameLength = GROUP_NAME_MAX_LENGTH - GROUP_NAME_SUFFIX.length;
  return `${leadName.trim().slice(0, maxNameLength)}${GROUP_NAME_SUFFIX}`;
}

export async function createClientGroup(params: {
  config: ClientGroupConfig;
  leadId: string;
  groupName?: string | null;
}): Promise<ClientGroupResult> {
  const { config } = params;
  const resolved = await resolveOutboundProvider(config.trackingId);
  if (resolved.providerId !== "uazapi" || !resolved.uazapiToken) {
    throw new ClientGroupError("O número configurado para criar grupos não é da Uazapi.", 422);
  }

  // Só leads da empresa do número que cria os grupos (RNF-2): um id de outra empresa responde como inexistente.
  const lead = await prisma.lead.findFirst({
    where: { id: params.leadId, tracking: { organizationId: resolved.organizationId } },
    select: { id: true, name: true, phone: true, currentAction: true },
  });
  if (!lead) throw new ClientGroupError("Lead não encontrado.", 404);

  const previous = await prisma.leadHistory.findFirst({
    where: { leadId: lead.id, eventType: "NOTE", notes: { startsWith: GROUP_NOTE_PREFIX } },
    select: { metadata: true },
  });
  if (previous) {
    const metadata = (previous.metadata ?? {}) as { groupJid?: string; inviteLink?: string | null };
    return { groupJid: metadata.groupJid ?? "", inviteLink: metadata.inviteLink ?? null, isReused: true, isLeadAdded: true };
  }

  const leadPhone = normalizeWhatsappPhoneBr(lead.phone);
  if (!leadPhone) throw new ClientGroupError("O lead não tem telefone válido.", 422);

  const auth = { token: resolved.uazapiToken, baseUrl: resolved.uazapiBaseUrl };
  const participants = [...new Set([leadPhone, ...config.teamPhones])];
  let created: UazapiCreateGroupResponse;
  try {
    created = await uazapiFetch<UazapiCreateGroupResponse>("/group/create", {
      ...auth,
      method: "POST",
      body: { name: buildGroupName(lead.name, params.groupName), participants },
    });
  } catch (error) {
    throw new ClientGroupError(`A Uazapi não criou o grupo: ${error instanceof Error ? error.message : "erro desconhecido"}`, 502);
  }
  const groupJid = created.group?.JID;
  if (!groupJid) throw new ClientGroupError("A Uazapi não devolveu o grupo criado.", 502);

  let inviteLink: string | null = null;
  try {
    const invite = await uazapiFetch<UazapiInviteLinkResponse>(`/group/invitelink/${encodeURIComponent(groupJid)}`, {
      ...auth,
      method: "GET",
    });
    inviteLink = invite.inviteLink ?? null;
  } catch (error) {
    console.warn("[client-group] grupo criado, mas sem link de convite", groupJid, error);
  }

  // Privacidade do WhatsApp pode impedir adicionar o cliente direto: aí ele recebe o link.
  const leadDigits = lastDigits(leadPhone);
  const isLeadAdded = !(created.failed ?? []).some((jid) => lastDigits(jid) === leadDigits);
  if (!isLeadAdded && inviteLink) {
    const greeting = firstNameOf(lead.name) ? `Olá, ${firstNameOf(lead.name)}!` : "Olá!";
    try {
      await resolved.provider.sendText({
        kind: "text",
        to: leadPhone,
        body: `${greeting} Criamos o grupo da sua implantação com a equipe da ÓRBITA. Entre por aqui: ${inviteLink}`,
      });
    } catch (error) {
      console.warn("[client-group] não enviou o link ao cliente", lead.id, error);
    }
  }

  await prisma.leadHistory.create({
    data: {
      leadId: lead.id,
      action: lead.currentAction,
      eventType: "NOTE",
      notes: `${GROUP_NOTE_PREFIX}${inviteLink ? `: ${inviteLink}` : "."}${isLeadAdded ? "" : " O cliente recebeu o link para entrar."}`,
      metadata: { groupJid, inviteLink, isLeadAdded },
    },
  });
  await notifyInternalLeadChannel(lead.id, "NOTE");

  return { groupJid, inviteLink, isReused: false, isLeadAdded };
}
