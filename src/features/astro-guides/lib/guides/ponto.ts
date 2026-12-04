import type { GuideDef } from "../types";
import { GUIDE_RESULT_KINDS } from "../result-kinds";

// Guias do app Ponto (spec 0164). Assunto mais específico (regra, relatório) antes de marcar.

export const TIME_CLOCK_GUIDES: GuideDef[] = [
  {
    key: "ponto.overtime-rule",
    app: "ponto",
    title: "Configurar diária e hora extra de um colaborador",
    summary: "Defina a diária, a jornada e quanto a pessoa recebe a mais em sábado, domingo, feriado ou depois de um horário.",
    topicPattern: /\b(hora extra|horas extras|diaria|jornada)\b|\b(regra|adicional)\b.*\b(ponto|hora extra|sabado|domingo|feriado|colaborador)\b/,
    steps: [
      {
        anchor: "timeClockTeamTab",
        route: "/ponto",
        title: "Abra a aba Equipe",
        message: "Aqui ficam todos da empresa e quem participa do ponto.",
        position: "bottom",
        advanceOn: "click",
      },
      {
        anchor: "timeClockConfigureMember",
        title: "Clique em Configurar",
        message: "Escolha o colaborador que vai receber a regra.",
        position: "bottom",
        advanceOn: "click",
      },
      {
        anchor: "timeClockDailyRate",
        title: "Informe a diária e a jornada",
        message: "A diária é a base das regras em %. A jornada diz quantas horas são normais em cada dia; o que passar é hora extra. Salve.",
        position: "left",
        advanceOn: "next",
      },
      {
        anchor: "timeClockRules",
        title: "Crie a regra de adicional",
        message: "Clique em Nova regra: escolha o dia, a faixa de horário se quiser, e se paga % da diária ou um valor fixo.",
        position: "top",
        advanceOn: "result",
        resultKind: GUIDE_RESULT_KINDS.timeClockRuleSaved,
      },
    ],
    finish: {
      title: "Regra salva! ⏱️",
      message: "As horas extras desse colaborador já aparecem com valor no Relatório do mês.",
    },
  },
  {
    key: "ponto.report",
    app: "ponto",
    title: "Tirar o relatório do ponto do mês",
    summary: "Veja horas normais, horas extras e o valor de cada colaborador, e baixe em planilha ou PDF.",
    topicPattern: /\b(relatorio|fechamento|folha|resumo|planilha|pdf)\b.*\b(ponto|horas|mes|extras?)\b/,
    steps: [
      {
        anchor: "timeClockReportTab",
        route: "/ponto",
        title: "Abra a aba Relatório",
        message: "O relatório é calculado na hora, pelas regras de cada pessoa.",
        position: "bottom",
        advanceOn: "click",
      },
      {
        anchor: "timeClockReportExport",
        title: "Baixe a planilha ou o PDF",
        message: "Escolha o mês nas setas e clique em Planilha (abre no Excel) ou PDF.",
        position: "bottom",
        advanceOn: "next",
      },
    ],
    finish: {
      title: "Pronto! 📄",
      message: "Confira os avisos de dias com marcação faltando antes de pagar.",
    },
  },
  {
    key: "ponto.punch",
    app: "ponto",
    title: "Marcar o ponto pelo celular",
    summary: "Um toque registra a entrada ou a saída, com a hora do sistema e a localização.",
    topicPattern: /\b(marc\w*|bat\w*|registr\w*)\b.*\b(ponto|entrada|saida)\b/,
    steps: [
      {
        anchor: "timeClockPunchButton",
        route: "/ponto",
        title: "Toque em Marcar ponto",
        message: "A primeira marcação do dia é a entrada, a próxima é a saída. Permita a localização quando o celular pedir.",
        position: "top",
        advanceOn: "result",
        resultKind: GUIDE_RESULT_KINDS.timeClockPunched,
      },
    ],
    finish: {
      title: "Ponto marcado! ✅",
      message: "Veja suas marcações na aba Minhas marcações.",
    },
  },
];
