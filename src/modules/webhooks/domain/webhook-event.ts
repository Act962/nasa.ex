import type { WebhookEventType } from "./event-catalog";

/**
 * O que uma funcionalidade informa ao emitir: só o tipo, o id do registro e o que mudou. O corpo completo
 * (lead, agendamento, proposta...) é montado depois pelo adaptador do assunto, fora da ação do usuário.
 */
export interface WebhookEventInput {
  type: WebhookEventType;
  /** Id do registro principal: lead, agendamento, proposta, contrato ou resposta de formulário. */
  subjectId: string;
  /** O antes e o depois. Função = só calculada quando algum destino ouve o evento. */
  change?: WebhookChange | (() => Promise<WebhookChange | null>);
  /** Usuário que fez a ação; nulo quando foi o cliente, a IA ou o sistema. */
  actorUserId?: string | null;
  /** Diferencia dois fatos do mesmo tipo no mesmo registro dentro da janela de 10 s (ex.: a tag). */
  discriminator?: string | null;
  /** Data do fato. Mais antigo que 1 h é retroativo e não sai (spec 0175, D-8). */
  occurredAt?: Date;
}

export type WebhookChange = Record<string, unknown>;

/** Corpo enviado a todo destino. `id` é o mesmo em todas as tentativas: o consumidor deduplica por ele. */
export interface WebhookEnvelope {
  id: string;
  type: WebhookEventType;
  createdAt: string;
  organization: { id: string; name: string };
  data: Record<string, unknown>;
}

/** O que o adaptador de um assunto devolve: a foto completa e o escopo para achar os destinos. */
export interface WebhookSubjectSnapshot {
  organization: { id: string; name: string };
  /** Funil do registro, para os destinos "Só o funil X". Nulo = só destinos da empresa toda recebem. */
  trackingId: string | null;
  /** Vai inteiro em `data`: ex. `{ appointment: {...}, lead: {...} }`. */
  data: Record<string, unknown>;
}
