// Simulador do editor (spec 0178): o que vai e volta entre o celular da tela e o motor. Sem `server-only`: a tela usa os tipos.

export const SIMULATED_LEAD_ID = "simulacao";
export const DEFAULT_SIMULATED_NAME = "Cliente teste";
/** Toque numa saída escolhida à mão (Agente de IA, promoção): o id do "botão" carrega a saída. */
export const SIMULATED_OUTPUT_PREFIX = "__saida__:";

export interface SimulatedButton {
  id: string;
  text: string;
  description?: string;
}

export type SimulationEvent =
  | {
      kind: "message";
      nodeId: string;
      text: string;
      header?: string;
      footer?: string;
      buttons?: SimulatedButton[];
      menuFormat?: "BUTTON" | "LIST";
      listButton?: string;
      link?: { text: string; url: string };
      media?: { type: "image" | "video" | "audio" | "document"; url: string; fileName?: string };
    }
  | { kind: "notice"; nodeId: string; text: string }
  | { kind: "choice"; nodeId: string; text: string; options: SimulatedButton[] }
  | { kind: "error"; nodeId: string; text: string };

export interface SimulatedTranscriptEntry {
  from: "client" | "flow";
  text: string;
}

export const MAX_TRANSCRIPT_ENTRIES = 30;

export interface SimulatedLead {
  id: typeof SIMULATED_LEAD_ID;
  isSimulated: true;
  trackingId: string;
  trackingName: string;
  statusName: string;
  responsibleName: string;
  name: string;
  phone: string;
  email: string;
  statusId: string;
  responsibleId: string | null;
  temperature: string;
  tagIds: string[];
  /** Conversa do teste, para o Agente de IA ter o histórico (as últimas mensagens). */
  transcript?: SimulatedTranscriptEntry[];
}

/** Lê o cliente fictício do contexto do motor; `null` fora da simulação. */
export function simulatedLeadOf(lead: unknown): SimulatedLead | null {
  const fields = lead && typeof lead === "object" ? (lead as Record<string, unknown>) : null;
  return fields?.isSimulated === true ? (fields as unknown as SimulatedLead) : null;
}
