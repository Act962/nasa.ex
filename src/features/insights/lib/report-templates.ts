import {
  endOfDay,
  endOfMonth,
  startOfDay,
  startOfMonth,
  subDays,
  subMonths,
} from "date-fns";
import type { AppModule, DateRange } from "../types";
import type {
  CrossBucket,
  CrossChartConfig,
  CrossSeriesChartType,
} from "./cross-chart-catalog";

export type TemplatePeriod =
  | "last-7-days"
  | "last-30-days"
  | "this-month"
  | "last-month";

export interface ReportTemplateSeries {
  datasetId: string;
  chartType: CrossSeriesChartType;
}

export interface ReportTemplate {
  id: string;
  title: string;
  description: string;
  /** "geral" junta vários apps; os demais aparecem no filtro do app. */
  group: "geral" | AppModule;
  modules: AppModule[];
  period: TemplatePeriod;
  series: ReportTemplateSeries[];
  bucket?: CrossBucket;
}

export const TEMPLATE_PERIOD_LABELS: Record<TemplatePeriod, string> = {
  "last-7-days": "Últimos 7 dias",
  "last-30-days": "Últimos 30 dias",
  "this-month": "Este mês",
  "last-month": "Mês passado",
};

const SERIES_COLORS = [
  "var(--chart-1)",
  "var(--chart-2)",
  "var(--chart-3)",
  "var(--chart-4)",
  "var(--chart-5)",
];

/** Modelos da Visão Geral: apps, período e Gráfico Cruzado prontos. Sem tabela: é só um ponto de partida. */
export const REPORT_TEMPLATES: ReportTemplate[] = [
  {
    id: "resumo-do-mes",
    title: "Resumo do mês",
    description:
      "Leads, vendas, atendimento e receita do mês em uma tela só. Bom para a reunião de fechamento.",
    group: "geral",
    modules: ["tracking", "chat", "forge", "payment"],
    period: "this-month",
    series: [
      { datasetId: "ts-leads-created", chartType: "bar" },
      { datasetId: "ts-leads-won", chartType: "line" },
      { datasetId: "ts-revenue", chartType: "line" },
    ],
  },
  {
    id: "fechamento-mes-passado",
    title: "Fechamento do mês passado",
    description:
      "O mesmo resumo, travado no mês anterior completo, para comparar com o mês atual.",
    group: "geral",
    modules: ["tracking", "chat", "forge", "payment"],
    period: "last-month",
    series: [
      { datasetId: "ts-leads-created", chartType: "bar" },
      { datasetId: "ts-leads-won", chartType: "line" },
      { datasetId: "ts-revenue", chartType: "line" },
    ],
  },
  {
    id: "funil-comercial",
    title: "Funil comercial",
    description:
      "Do lead que chega à proposta paga: criados, ganhos, perdidos e propostas fechadas.",
    group: "geral",
    modules: ["tracking", "forge"],
    period: "last-30-days",
    series: [
      { datasetId: "ts-leads-created", chartType: "bar" },
      { datasetId: "ts-leads-won", chartType: "line" },
      { datasetId: "ts-leads-lost", chartType: "line" },
      { datasetId: "ts-proposals-paid", chartType: "area" },
    ],
  },
  {
    id: "atendimento-semana",
    title: "Atendimento da semana",
    description:
      "Mensagens que chegaram, respostas da equipe e leads ganhos nos últimos 7 dias.",
    group: "geral",
    modules: ["chat", "tracking"],
    period: "last-7-days",
    bucket: "day",
    series: [
      { datasetId: "ts-messages-in", chartType: "bar" },
      { datasetId: "ts-messages-out", chartType: "bar" },
      { datasetId: "ts-leads-won", chartType: "line" },
    ],
  },
  {
    id: "marketing-aquisicao",
    title: "Marketing e aquisição",
    description:
      "De onde vêm os contatos: leads criados, disparos de campanha, acessos ao Linnker e formulários.",
    group: "geral",
    modules: ["tracking", "campanhas", "linnker", "forms", "integrations"],
    period: "last-30-days",
    series: [
      { datasetId: "ts-leads-created", chartType: "bar" },
      { datasetId: "ts-campaign-sent", chartType: "line" },
      { datasetId: "ts-linnker-scans", chartType: "line" },
      { datasetId: "ts-form-responses", chartType: "line" },
    ],
  },
  {
    id: "financeiro-do-mes",
    title: "Financeiro do mês",
    description:
      "Receita recebida, despesa paga, propostas pagas e vendas do catálogo online.",
    group: "geral",
    modules: ["payment", "forge", "nerp"],
    period: "this-month",
    series: [
      { datasetId: "ts-revenue", chartType: "bar" },
      { datasetId: "ts-expense", chartType: "bar" },
      { datasetId: "ts-nerp-revenue", chartType: "line" },
    ],
  },
  {
    id: "tracking-leads-conversao",
    title: "Leads e conversão",
    description: "Leads criados, ganhos, perdidos e valor ganho no funil.",
    group: "tracking",
    modules: ["tracking"],
    period: "last-30-days",
    series: [
      { datasetId: "ts-leads-created", chartType: "bar" },
      { datasetId: "ts-leads-won", chartType: "line" },
      { datasetId: "ts-leads-lost", chartType: "line" },
      { datasetId: "ts-won-amount", chartType: "area" },
    ],
  },
  {
    id: "tracking-origem-leads",
    title: "Origem dos leads",
    description:
      "Quantos leads e quantas vendas vieram de cada origem (WhatsApp, formulário, anúncio…).",
    group: "tracking",
    modules: ["tracking"],
    period: "last-30-days",
    series: [
      { datasetId: "dim-source-leads", chartType: "bar" },
      { datasetId: "dim-source-won", chartType: "bar" },
    ],
  },
  {
    id: "tracking-motivos-perda",
    title: "Motivos de perda",
    description:
      "Por que os leads foram perdidos e quanto dinheiro ficou na mesa em cada motivo.",
    group: "tracking",
    modules: ["tracking"],
    period: "last-30-days",
    series: [
      { datasetId: "dim-loss-count", chartType: "bar" },
      { datasetId: "dim-loss-amount", chartType: "line" },
    ],
  },
  {
    id: "tracking-desempenho-atendentes",
    title: "Desempenho por atendente",
    description: "Leads, vendas e valor ganho por pessoa da equipe.",
    group: "tracking",
    modules: ["tracking", "chat"],
    period: "this-month",
    series: [
      { datasetId: "dim-attendant-leads", chartType: "bar" },
      { datasetId: "dim-attendant-won", chartType: "bar" },
      { datasetId: "dim-attendant-won-amount", chartType: "line" },
    ],
  },
  {
    id: "chat-atendimento-whatsapp",
    title: "Atendimento no WhatsApp",
    description: "Volume de mensagens recebidas e enviadas, dia a dia.",
    group: "chat",
    modules: ["chat"],
    period: "last-30-days",
    bucket: "day",
    series: [
      { datasetId: "ts-messages-in", chartType: "bar" },
      { datasetId: "ts-messages-out", chartType: "line" },
    ],
  },
  {
    id: "chat-tempo-resposta",
    title: "Tempo de resposta da equipe",
    description:
      "Quanto cada atendente demora para dar a primeira resposta e quantas mensagens enviou.",
    group: "chat",
    modules: ["chat"],
    period: "last-30-days",
    series: [
      { datasetId: "dim-attendant-first-response", chartType: "bar" },
      { datasetId: "dim-attendant-messages", chartType: "line" },
    ],
  },
  {
    id: "forge-propostas",
    title: "Propostas e vendas",
    description: "Propostas criadas e pagas no período.",
    group: "forge",
    modules: ["forge"],
    period: "last-30-days",
    series: [
      { datasetId: "ts-proposals-created", chartType: "bar" },
      { datasetId: "ts-proposals-paid", chartType: "line" },
    ],
  },
  {
    id: "spacetime-agendamentos",
    title: "Agendamentos",
    description:
      "Agendamentos marcados no período, com comparecimento e faltas.",
    group: "spacetime",
    modules: ["spacetime"],
    period: "this-month",
    bucket: "day",
    series: [{ datasetId: "ts-appointments", chartType: "bar" }],
  },
  {
    id: "forms-respostas",
    title: "Respostas de formulários",
    description: "Quantas respostas os formulários receberam no período.",
    group: "forms",
    modules: ["forms"],
    period: "last-30-days",
    series: [{ datasetId: "ts-form-responses", chartType: "bar" }],
  },
  {
    id: "payment-receitas-despesas",
    title: "Receitas e despesas",
    description: "O que entrou e o que saiu do caixa, mês a mês.",
    group: "payment",
    modules: ["payment"],
    period: "this-month",
    series: [
      { datasetId: "ts-revenue", chartType: "bar" },
      { datasetId: "ts-expense", chartType: "bar" },
    ],
  },
  {
    id: "campanhas-disparos",
    title: "Disparos de campanhas",
    description: "Mensagens de campanha enviadas e lidas.",
    group: "campanhas",
    modules: ["campanhas"],
    period: "last-30-days",
    series: [
      { datasetId: "ts-campaign-sent", chartType: "bar" },
      { datasetId: "ts-campaign-read", chartType: "line" },
    ],
  },
  {
    id: "workspace-produtividade",
    title: "Produtividade da equipe",
    description: "Ações concluídas no Workspace ao longo do período.",
    group: "workspace",
    modules: ["workspace"],
    period: "last-30-days",
    series: [{ datasetId: "ts-actions-done", chartType: "bar" }],
  },
  {
    id: "planner-posts",
    title: "Posts publicados",
    description: "Quantos posts saíram nas redes sociais pelo Planner.",
    group: "nasa-planner",
    modules: ["nasa-planner"],
    period: "this-month",
    series: [{ datasetId: "ts-posts-published", chartType: "bar" }],
  },
  {
    id: "linnker-acessos",
    title: "Acessos do Linnker",
    description: "Quantas pessoas abriram as páginas do Linnker.",
    group: "linnker",
    modules: ["linnker"],
    period: "last-30-days",
    series: [{ datasetId: "ts-linnker-scans", chartType: "area" }],
  },
  {
    id: "nerp-catalogo",
    title: "Vendas do catálogo online",
    description: "Pedidos pagos e receita do catálogo do NERP.",
    group: "nerp",
    modules: ["nerp"],
    period: "this-month",
    series: [
      { datasetId: "ts-nerp-paid", chartType: "bar" },
      { datasetId: "ts-nerp-revenue", chartType: "line" },
    ],
  },
  {
    id: "trafego-verba",
    title: "Verba do trafeGO",
    description: "Verba contratada nos pedidos de tráfego pago.",
    group: "trafego",
    modules: ["trafego"],
    period: "this-month",
    series: [{ datasetId: "ts-trafego-budget", chartType: "bar" }],
  },
  {
    id: "star-friends-fidelidade",
    title: "Programa de fidelidade",
    description: "Estrelas ganhas pelos clientes e resgates de prêmios.",
    group: "star-friends",
    modules: ["star-friends"],
    period: "last-30-days",
    series: [
      { datasetId: "ts-loyalty-earned", chartType: "bar" },
      { datasetId: "ts-loyalty-redemptions", chartType: "line" },
    ],
  },
  {
    id: "stars-consumo",
    title: "Consumo de Stars",
    description: "Quantas Stars a empresa gastou no período.",
    group: "stars",
    modules: ["stars"],
    period: "this-month",
    series: [{ datasetId: "ts-stars-consumed", chartType: "area" }],
  },
];

export function findReportTemplate(templateId: string | null | undefined) {
  return REPORT_TEMPLATES.find((template) => template.id === templateId);
}

export function resolveTemplatePeriod(
  period: TemplatePeriod,
  now = new Date(),
): DateRange {
  switch (period) {
    case "last-7-days":
      return { from: startOfDay(subDays(now, 6)), to: endOfDay(now) };
    case "last-30-days":
      return { from: startOfDay(subDays(now, 29)), to: endOfDay(now) };
    case "this-month":
      return { from: startOfMonth(now), to: endOfMonth(now) };
    case "last-month": {
      const lastMonth = subMonths(now, 1);
      return { from: startOfMonth(lastMonth), to: endOfMonth(lastMonth) };
    }
  }
}

export function buildTemplateCrossChart(
  template: ReportTemplate,
  range: DateRange,
): CrossChartConfig {
  return {
    series: template.series.map((series, index) => ({
      id: `${template.id}-${index}`,
      datasetId: series.datasetId,
      chartType: series.chartType,
      color: SERIES_COLORS[index % SERIES_COLORS.length],
      filters: {
        startDate: range.from?.toISOString(),
        endDate: range.to?.toISOString(),
      },
    })),
    globalType: "composed",
    bucket: template.bucket ?? "auto",
    alignPeriods: false,
  };
}
