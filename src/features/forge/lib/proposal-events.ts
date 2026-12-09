// Acontecimentos da proposta e do contrato, e textos padrão dos avisos (spec 0175). Puro: usado na tela e no servidor.
import { z } from "zod";
import { renderVariables } from "@/utils/render-variables";

export const FORGE_EVENT_KEYS = ["SENT", "VIEWED", "ACCEPTED", "REJECTED", "CONTRACT_CREATED", "SIGNED", "CONTRACT_CANCELED"] as const;
export type ForgeEventKey = (typeof FORGE_EVENT_KEYS)[number];

export const PROPOSAL_MESSAGE_MAX_LENGTH = 1000;

export type ForgeEventGroup = "proposal" | "contract";

/** Acontecimentos que nascem do contrato: valem para qualquer contrato ligado a um lead, com ou sem proposta. */
export const CONTRACT_EVENT_KEYS = ["CONTRACT_CREATED", "SIGNED", "CONTRACT_CANCELED"] as const satisfies readonly ForgeEventKey[];
export type ContractEventKey = (typeof CONTRACT_EVENT_KEYS)[number];

interface ForgeEventMeta {
  group: ForgeEventGroup;
  label: string;
  /** Valor de `{{evento}}`: "João aceitou a proposta 42". */
  verb: string;
  hint: string;
  journeyKind:
    | "proposal_sent"
    | "proposal_viewed"
    | "proposal_accepted"
    | "proposal_rejected"
    | "contract_created"
    | "contract_signed"
    | "contract_canceled";
  defaultTeamMessage: string;
  defaultLeadMessage: string;
}

export const FORGE_EVENT_META: Record<ForgeEventKey, ForgeEventMeta> = {
  SENT: {
    group: "proposal",
    label: "Proposta enviada",
    verb: "recebeu",
    hint: "Quando a proposta sai do rascunho e vai para o cliente pela primeira vez. Quem envia pelo botão \"Enviar ao cliente\" já manda o link: nesse caso a mensagem ao cliente não sai de novo.",
    journeyKind: "proposal_sent",
    defaultTeamMessage: "Proposta {{numero}} ({{proposta}}) enviada para {{lead}}. Valor: {{valor}}.",
    defaultLeadMessage: "Olá, {{primeiro_nome}}! Segue a proposta {{proposta}} da {{empresa}}: {{link_proposta}}",
  },
  VIEWED: {
    group: "proposal",
    label: "Cliente abriu",
    verb: "abriu",
    hint: "Na primeira vez que o cliente abre o link. Aberturas suas e a pré-visualização não contam.",
    journeyKind: "proposal_viewed",
    defaultTeamMessage: "{{lead}} abriu a proposta {{numero}} ({{proposta}}).",
    defaultLeadMessage: "Olá, {{primeiro_nome}}! Vi que você abriu a proposta {{proposta}}. Ficou alguma dúvida? É só responder aqui.",
  },
  ACCEPTED: {
    group: "proposal",
    label: "Cliente aceitou",
    verb: "aceitou",
    hint: "Quando o cliente aceita pelo link e o contrato é criado.",
    journeyKind: "proposal_accepted",
    defaultTeamMessage: "{{lead}} aceitou a proposta {{numero}} ({{proposta}}) de {{valor}}. O contrato foi enviado para assinatura.",
    defaultLeadMessage:
      "Olá, {{primeiro_nome}}! Recebemos o aceite da proposta {{proposta}}. Para concluir, é só assinar o contrato: {{link_contrato}}",
  },
  REJECTED: {
    group: "proposal",
    label: "Cliente recusou",
    verb: "recusou",
    hint: "Quando o cliente recusa pelo link. Ele ainda pode aceitar depois.",
    journeyKind: "proposal_rejected",
    defaultTeamMessage: "{{lead}} recusou a proposta {{numero}} ({{proposta}}). Motivo: {{motivo}}.",
    defaultLeadMessage:
      "Olá, {{primeiro_nome}}. Recebemos sua resposta sobre a proposta {{proposta}}, obrigado pelo retorno! Se quiser conversar sobre outra opção, é só responder aqui.",
  },
  CONTRACT_CREATED: {
    group: "contract",
    label: "Contrato gerado",
    verb: "recebeu o contrato",
    hint: "Quando um contrato com cliente é criado: no aceite da proposta, no fluxo \"Enviar contrato\", pelo Astro ou à mão no Forge.",
    journeyKind: "contract_created",
    defaultTeamMessage: "Contrato {{numero_contrato}} de {{valor}} gerado para {{lead}}. Aguardando assinatura.",
    defaultLeadMessage: "Olá, {{primeiro_nome}}! Seu contrato com a {{empresa}} está pronto. Para assinar, é só abrir: {{link_contrato}}",
  },
  SIGNED: {
    group: "contract",
    label: "Contrato assinado",
    verb: "assinou",
    hint: "Quando todos os signatários assinam o contrato, venha ele de uma proposta ou não.",
    journeyKind: "contract_signed",
    defaultTeamMessage: "{{lead}} assinou o contrato {{numero_contrato}} de {{valor}}.",
    defaultLeadMessage:
      "Olá, {{primeiro_nome}}! Contrato assinado. Seja bem-vindo(a) à {{empresa}}! Em breve {{responsavel}} fala com você sobre os próximos passos.",
  },
  CONTRACT_CANCELED: {
    group: "contract",
    label: "Contrato cancelado",
    verb: "teve o contrato cancelado",
    hint: "Quando alguém da equipe muda a situação do contrato para Cancelado.",
    journeyKind: "contract_canceled",
    defaultTeamMessage: "O contrato {{numero_contrato}} de {{lead}} ({{valor}}) foi cancelado.",
    defaultLeadMessage: "Olá, {{primeiro_nome}}. O contrato {{numero_contrato}} com a {{empresa}} foi cancelado. Qualquer dúvida, é só responder aqui.",
  },
};

export const PROPOSAL_EVENT_VARIABLES = [
  { key: "lead", description: "Nome do cliente" },
  { key: "primeiro_nome", description: "Primeiro nome do cliente" },
  { key: "telefone", description: "Telefone do cliente" },
  { key: "proposta", description: "Título da proposta" },
  { key: "numero", description: "Número da proposta" },
  { key: "numero_contrato", description: "Número do contrato" },
  { key: "valor", description: "Valor da proposta ou do contrato, em reais" },
  { key: "evento", description: "O que aconteceu: recebeu, abriu, aceitou, recusou, assinou..." },
  { key: "motivo", description: "Motivo da recusa" },
  { key: "responsavel", description: "Responsável pela proposta (ou quem criou o contrato)" },
  { key: "empresa", description: "Nome da sua empresa" },
  { key: "link_proposta", description: "Link da proposta" },
  { key: "link_contrato", description: "Link para assinar o contrato" },
] as const;

export type ProposalEventVariable = (typeof PROPOSAL_EVENT_VARIABLES)[number]["key"];

export function renderProposalMessage(template: string, values: Record<ProposalEventVariable, string>): string {
  return renderVariables(template, values);
}

const templateParameterSchema = z.string().trim().min(1).max(500);

/** Template aprovado da mensagem ao cliente: mesmo formato do FlowAstro (`WorkflowTemplateSelection`). */
export const proposalLeadTemplateSchema = z.object({
  templateName: z.string().min(1).max(512),
  languageCode: z.string().min(1).max(20),
  headerText: z.string().max(2000).nullable().optional(),
  bodyText: z.string().max(4000).optional(),
  headerParameters: z.array(templateParameterSchema).max(10).optional(),
  bodyParameters: z.array(templateParameterSchema).max(20).optional(),
});

export type ProposalLeadTemplate = z.infer<typeof proposalLeadTemplateSchema>;
