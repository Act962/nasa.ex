import { readMetaError } from "@/http/whats-oficial/meta-error";

// Recusas da Meta nas ligações viram aviso com o que aconteceu, como resolver e quem resolve (spec 0202, RF-15 a RF-17).

export type MetaCallIssueOwner = "empresa" | "orbita" | "meta" | "equipe" | "espera";

export type MetaCallIssueAction = "reconnect_number" | "enable_calling" | null;

export interface MetaCallIssue {
  key: string;
  title: string;
  howToFix: string;
  owner: MetaCallIssueOwner;
  action: MetaCallIssueAction;
  metaCode: number | null;
  fbtraceId: string | null;
}

export const META_CALL_ISSUE_OWNER_LABEL: Record<MetaCallIssueOwner, string> = {
  empresa: "A sua empresa (Master ou Moderador)",
  orbita: "A equipe da Órbita",
  meta: "A Meta, sozinha",
  equipe: "Quem está atendendo",
  espera: "Ninguém: é só esperar",
};

interface CatalogEntry {
  key: string;
  codes: number[];
  matchDetail?: RegExp;
  title: string;
  howToFix: string;
  owner: MetaCallIssueOwner;
  action: MetaCallIssueAction;
}

const CATALOG: CatalogEntry[] = [
  {
    key: "token_expired",
    codes: [190],
    title: "A conexão deste número com a Meta expirou.",
    howToFix: "Reconecte o número em Configurações › WhatsApp e tente de novo.",
    owner: "empresa",
    action: "reconnect_number",
  },
  {
    key: "app_permission",
    codes: [10, 200],
    title: "A Órbita ainda não tem a permissão da Meta para configurar ligações neste número.",
    howToFix: "Não há nada a fazer pela empresa: a Órbita pede essa permissão na revisão do app da Meta.",
    owner: "orbita",
    action: null,
  },
  {
    key: "messaging_limit",
    codes: [],
    matchDetail: /messaging limit|\b2,?000\b|\btier\b/i,
    title: "Este número ainda não pode receber ligações: a Meta libera a partir do limite de 2.000 conversas.",
    howToFix: "O limite sobe sozinho com volume de conversas e boa qualidade das mensagens.",
    owner: "meta",
    action: null,
  },
  {
    key: "calling_disabled",
    codes: [],
    matchDetail: /calling (is )?(not enabled|disabled)/i,
    title: "As ligações estão desligadas neste número.",
    howToFix: "Toque em “Ativar ligações neste número” na configuração do número oficial.",
    owner: "empresa",
    action: "enable_calling",
  },
  {
    key: "number_restricted",
    codes: [131031],
    title: "A Meta restringiu este número. Ligações e mensagens podem estar bloqueadas.",
    howToFix: "Veja a qualidade e o status do número no Gerenciador do WhatsApp e, se preciso, abra um recurso na Meta.",
    owner: "empresa",
    action: null,
  },
  {
    key: "rate_limited",
    codes: [4, 80007, 130429],
    title: "A Meta pediu para esperar um pouco antes de tentar de novo.",
    howToFix: "Tente de novo em alguns minutos.",
    owner: "espera",
    action: null,
  },
  {
    key: "call_ended",
    codes: [],
    matchDetail: /call (has )?(already )?(ended|terminated)|invalid call/i,
    title: "O cliente desligou antes de a ligação ser atendida.",
    howToFix: "Responda o cliente por mensagem na conversa.",
    owner: "equipe",
    action: null,
  },
  {
    key: "sdp_rejected",
    codes: [],
    matchDetail: /\bsdp\b|session description|\bice\b/i,
    title: "Não foi possível conectar o áudio desta ligação.",
    howToFix: "Confira o microfone e a internet. Em rede de empresa, o firewall pode estar bloqueando o áudio.",
    owner: "equipe",
    action: null,
  },
];

export function describeMetaCallError(error: unknown): MetaCallIssue {
  const metaError = readMetaError(error);
  const detail = metaError?.detail ?? (error instanceof Error ? error.message : "");
  const entry = CATALOG.find(
    (candidate) =>
      (metaError?.code !== null && metaError?.code !== undefined && candidate.codes.includes(metaError.code)) ||
      (candidate.matchDetail?.test(detail) ?? false),
  );
  if (entry) {
    return {
      key: entry.key,
      title: entry.title,
      howToFix: entry.howToFix,
      owner: entry.owner,
      action: entry.action,
      metaCode: metaError?.code ?? null,
      fbtraceId: metaError?.fbtraceId ?? null,
    };
  }
  console.warn("[ligacao] recusa da Meta fora do catálogo:", metaError?.code ?? "sem código", detail.slice(0, 200));
  return {
    key: "unknown",
    title: `A Meta recusou: ${detail.slice(0, 160) || "sem descrição"}`,
    howToFix: "Se o problema continuar, envie ao suporte o código abaixo.",
    owner: "orbita",
    action: null,
    metaCode: metaError?.code ?? null,
    fbtraceId: metaError?.fbtraceId ?? null,
  };
}

/** Texto único do aviso, para toast, sino e erro do servidor. */
export function formatMetaCallIssue(issue: MetaCallIssue): string {
  const support = issue.key === "unknown" ? ` (código ${issue.metaCode ?? "?"}, ref. ${issue.fbtraceId ?? "?"})` : "";
  return `${issue.title} Como resolver: ${issue.howToFix} Quem resolve: ${META_CALL_ISSUE_OWNER_LABEL[issue.owner]}.${support}`;
}
