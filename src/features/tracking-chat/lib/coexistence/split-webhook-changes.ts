/**
 * Separa, no corpo do webhook oficial, os avisos da coexistência (spec 0182) dos avisos de sempre.
 * Os ecos do celular (`smb_message_echoes`) viram mensagens comuns, para seguirem o mesmo caminho de gravação;
 * histórico, agenda, `account_update` e os avisos da conta (modelo, limite, alertas) saem do corpo e são tratados à parte.
 */

type RawObject = Record<string, unknown>;

/** Tipos de eco que o schema do webhook já entende; outro tipo derrubaria o parse do corpo inteiro. */
const SUPPORTED_ECHO_TYPES = new Set([
  "text",
  "image",
  "video",
  "document",
  "audio",
  "sticker",
  "location",
  "contacts",
  "reaction",
]);

export interface CoexistenceAccountUpdate {
  wabaId: string;
  event: string;
}

/** Avisos da conta inteira (sem número): modelo aprovado ou recusado, limite do número e alertas da Meta. */
export const WABA_ALERT_FIELDS = new Set(["message_template_status_update", "phone_number_quality_update", "account_alerts"]);

export interface WabaAlertEvent {
  wabaId: string;
  field: string;
  value: RawObject;
  /** `entry.time` da Meta: entra na chave de dedupe, porque a Meta reentrega o mesmo aviso. */
  time: number | null;
}

export interface CoexistenceWebhookSplit {
  /** Corpo sem os avisos da coexistência, com os ecos reescritos como `messages`. */
  liveBody: RawObject;
  /** Ids (`wamid`) das mensagens que vieram de eco: são da empresa, digitadas no celular. */
  echoMessageIds: Set<string>;
  /** Mensagens apagadas pelo celular (`revoke`): id da mensagem original. */
  echoRevokedMessageIds: string[];
  historyValues: RawObject[];
  stateSyncValues: RawObject[];
  accountUpdates: CoexistenceAccountUpdate[];
  /** Avisos que viram notificação para os admins; inclui os `account_update` de bloqueio e violação. */
  wabaAlerts: WabaAlertEvent[];
  hasLiveChanges: boolean;
}

function isObject(value: unknown): value is RawObject {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function toDigits(phone: string): string {
  return phone.replace(/\D/g, "");
}

function rewriteEchoChange(value: RawObject, split: CoexistenceWebhookSplit): RawObject | null {
  const echoes = Array.isArray(value.message_echoes) ? value.message_echoes : [];
  const messages: RawObject[] = [];
  for (const echo of echoes) {
    if (!isObject(echo) || typeof echo.id !== "string" || typeof echo.type !== "string") continue;
    if (echo.type === "revoke") {
      const revoke = isObject(echo.revoke) ? echo.revoke : null;
      if (typeof revoke?.original_message_id === "string") split.echoRevokedMessageIds.push(revoke.original_message_id);
      continue;
    }
    // Sem telefone do cliente (só o id de usuário da Meta) não há lead no modelo atual (CB-6).
    if (typeof echo.to !== "string" || !SUPPORTED_ECHO_TYPES.has(echo.type)) {
      console.log("[coexistence] echo_skipped", { type: echo.type, hasPhone: typeof echo.to === "string" });
      continue;
    }
    const { to, to_user_id: _toUserId, to_parent_user_id: _toParentUserId, ...rest } = echo;
    messages.push({ ...rest, from: toDigits(to) });
    split.echoMessageIds.add(echo.id);
  }
  if (messages.length === 0) return null;
  const contacts = Array.isArray(value.contacts)
    ? value.contacts.filter((contact) => isObject(contact) && typeof contact.wa_id === "string")
    : undefined;
  return {
    messaging_product: value.messaging_product,
    metadata: value.metadata,
    ...(contacts && contacts.length > 0 ? { contacts } : {}),
    messages,
  };
}

export function splitCoexistenceWebhookChanges(body: unknown): CoexistenceWebhookSplit {
  const split: CoexistenceWebhookSplit = {
    liveBody: isObject(body) ? body : {},
    echoMessageIds: new Set(),
    echoRevokedMessageIds: [],
    historyValues: [],
    stateSyncValues: [],
    accountUpdates: [],
    wabaAlerts: [],
    hasLiveChanges: false,
  };
  if (!isObject(body) || !Array.isArray(body.entry)) return split;

  const liveEntries: RawObject[] = [];
  for (const entry of body.entry) {
    if (!isObject(entry) || !Array.isArray(entry.changes)) continue;
    const entryTime = typeof entry.time === "number" ? entry.time : null;
    const liveChanges: RawObject[] = [];
    for (const change of entry.changes) {
      if (!isObject(change) || !isObject(change.value)) continue;
      const value = change.value;
      switch (change.field) {
        case "smb_message_echoes": {
          const rewritten = rewriteEchoChange(value, split);
          if (rewritten) liveChanges.push({ field: "messages", value: rewritten });
          break;
        }
        case "history":
          split.historyValues.push(value);
          break;
        case "smb_app_state_sync":
          split.stateSyncValues.push(value);
          break;
        case "account_update": {
          // Nos eventos PARTNER_* o `entry.id` é o portfólio do parceiro; a conta do cliente vem em `waba_info.waba_id`.
          const wabaInfo = isObject(value.waba_info) ? value.waba_info : null;
          const wabaId = typeof wabaInfo?.waba_id === "string" ? wabaInfo.waba_id : entry.id;
          if (typeof wabaId === "string" && typeof value.event === "string") {
            split.accountUpdates.push({ wabaId, event: value.event });
            split.wabaAlerts.push({ wabaId, field: "account_update", value, time: entryTime });
          }
          break;
        }
        default:
          if (typeof change.field === "string" && WABA_ALERT_FIELDS.has(change.field)) {
            if (typeof entry.id === "string") split.wabaAlerts.push({ wabaId: entry.id, field: change.field, value, time: entryTime });
            break;
          }
          liveChanges.push(change);
      }
    }
    if (liveChanges.length > 0) liveEntries.push({ ...entry, changes: liveChanges });
  }

  split.liveBody = { ...body, entry: liveEntries };
  split.hasLiveChanges = liveEntries.length > 0;
  return split;
}
