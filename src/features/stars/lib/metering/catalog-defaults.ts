// Padrões de catálogo em tempo de compilação — última camada antes de "sem preço".
//
// Estes valores NÃO definem preço novo. Eles definem apenas a FORMA da cobrança
// (unidade, divisor, teto) de ações que cobram por quantidade, para que a linha
// cadastrada no banco só precise informar o valor.
//
// O preço em si é decisão de negócio e mora no banco, editável sem deploy.
// Por isso todo `baseCost`/`unitCost` aqui é 0: enquanto o admin não cadastrar,
// a ação não cobra — mas agora ela aparece no relatório de ações sem preço em
// vez de sumir em silêncio.

import type { MeterUnit, VariantMode } from "./types";

export interface CatalogDefault {
  unit: MeterUnit;
  unitDivisor?: number;
  minCharge?: number;
  /** Teto obrigatório em cobrança por quantidade (D-5 da spec 0020). */
  maxCharge?: number;
  variantMode?: VariantMode;
  allowBonus?: boolean;
  displayName?: string;
}

/**
 * Forma da cobrança por ação. A ausência de entrada aqui significa custo fixo
 * (`unit: "call"`), que é o comportamento de todas as ações existentes hoje.
 */
export const CATALOG_DEFAULTS: Record<string, CatalogDefault> = {
  astro_tokens: {
    unit: "token",
    unitDivisor: 1000,
    minCharge: 1,
    maxCharge: 500,
    displayName: "ASTRO — consumo por tokens",
  },
  astro_command_run: {
    unit: "call",
    maxCharge: 200,
    displayName: "ASTRO Commander — execução de comando",
  },
  planner_image: {
    unit: "image",
    maxCharge: 50,
    variantMode: "absolute",
    displayName: "ÓRBITA Planner — geração de imagem",
  },
  planner_video: {
    unit: "second",
    maxCharge: 300,
    variantMode: "absolute",
    displayName: "ÓRBITA Planner — geração de vídeo",
  },
  astro_bot_transcription: {
    unit: "minute",
    minCharge: 1,
    maxCharge: 100,
    displayName: "ASTRO no WhatsApp — transcrição de áudio",
  },
  astro_bot_speech: {
    unit: "minute",
    minCharge: 1,
    maxCharge: 10,
    displayName: "ASTRO no WhatsApp — resposta em áudio",
  },
  astro_whatsapp_call_minute: {
    unit: "minute",
    minCharge: 1,
    maxCharge: 4,
    displayName: "ASTRO no WhatsApp — chamada de voz (por minuto)",
  },
  astro_voice_minute: {
    unit: "minute",
    minCharge: 1,
    maxCharge: 50,
    displayName: "ASTRO — conversa por voz (por minuto)",
  },
  planner_transcription: {
    unit: "minute",
    minCharge: 1,
    maxCharge: 200,
    displayName: "ÓRBITA Planner — transcrição de áudio",
  },
  workspace_action_transcription: {
    unit: "minute",
    minCharge: 1,
    maxCharge: 30,
    displayName: "Workspace — transcrição de áudio na descrição da ação",
  },
  route_video_upload: {
    unit: "mb",
    minCharge: 1,
    maxCharge: 5000,
    displayName: "ÓRBITA Route — upload de vídeo",
  },
};

/**
 * Ações que o código cobra e que seguem sem preço. Enquanto estiverem aqui,
 * continuam gratuitas — mas visíveis no relatório de ações sem preço.
 *
 * Definir o valor de cada uma é decisão de negócio (RF-9 da spec 0020): estas
 * nunca tiveram valor decidido em lugar nenhum, nem em `DEFAULT_STAR_RULES` nem
 * no seed. A decisão espera a medição de custo da spec 0021.
 *
 * Fora desta lista, mas ainda sem linha no banco, estão `astro_prompt` (5★) e
 * `calendar_share_enable` (5★): têm valor decidido em `prisma/seed-star-rules.ts`
 * e dependem apenas de alguém rodar `scripts/seed-star-prices.ts`. `astro_prompt`
 * é o caso sensível — cadastrá-lo passa a cobrar cada prompt do ASTRO.
 *
 * Ver docs/relatorios/inventario-stars-2026-09-18.md §3.1.
 */
export const ACTIONS_WITHOUT_PRICE = [
  // ASTRO COMMANDER (spec 0028): a taxa por execução espera a decisão de
  // preço do plano. Até lá, só os tokens são cobrados.
  "astro_command_run",
  // ASTRO por voz (spec 0054): preço por minuto espera a medição do custo real.
  "astro_voice_minute",
  "check_payment_query",
  "form_publish",
  "linnker_page_create",
  "linnker_scan_capture",
  "nasa_planner_post_create",
  "page_publish",
  "send_email_transactional",
  "tracking_preset_apply",
  "workspace_action_create",
] as const;
