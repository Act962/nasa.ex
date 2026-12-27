import type { GuideDef } from "../types";
import { GUIDE_RESULT_KINDS } from "../result-kinds";

// Guias do app Ponto (specs 0164, 0196 e 0197). Assunto mais específico (riscos, férias, escala, regra, relatório) antes de marcar.

export const TIME_CLOCK_GUIDES: GuideDef[] = [
  {
    key: "ponto.labor-risks",
    app: "ponto",
    title: "Ver os riscos trabalhistas da equipe",
    summary: "Veja quem está com férias vencidas, semana sem folga ou jornada acima do limite, a partir das batidas.",
    topicPattern: /\b(riscos? trabalhist\w*|passivo trabalhist\w*|processo trabalhist\w*|ferias vencidas)\b/,
    steps: [
      {
        anchor: "timeClockReportTab",
        route: "/ponto",
        title: "Abra a aba Relatório",
        message: "O quadro de riscos fica no topo, com o mês escolhido.",
        position: "bottom",
        advanceOn: "click",
      },
      {
        anchor: "timeClockLaborRisks",
        title: "Toque num bloco",
        message: "Férias, Folgas ou Jornada: a lista mostra cada pessoa e os dias. Tocar na pessoa abre as marcações dela.",
        position: "bottom",
        advanceOn: "next",
      },
    ],
    finish: {
      title: "Tudo à vista! 🛡️",
      message: "É um alerta para conferência, não um parecer jurídico: a convenção coletiva pode mudar os limites.",
    },
  },
  {
    key: "ponto.vacations",
    app: "ponto",
    title: "Marcar as férias de um colaborador",
    summary: "Registre a data de admissão e marque os dias de férias na escala para o Ponto controlar o prazo.",
    topicPattern: /\b(ferias|admissao|periodo aquisitivo|concessivo)\b/,
    steps: [
      {
        anchor: "timeClockScheduleTab",
        route: "/ponto",
        title: "Abra a aba Escala",
        message: "As férias ficam na escala, junto dos turnos e folgas.",
        position: "bottom",
        advanceOn: "click",
      },
      {
        anchor: "timeClockMarkVacation",
        title: "Clique em Marcar férias",
        message: "Escolha a pessoa, o primeiro dia e quantos dias. O saldo aparece antes de gravar.",
        position: "bottom",
        advanceOn: "result",
        resultKind: GUIDE_RESULT_KINDS.timeClockVacationMarked,
      },
    ],
    finish: {
      title: "Férias marcadas! 🏖️",
      message: "Lembre de preencher a data de admissão em Equipe → Configurar para o prazo de férias ser calculado.",
    },
  },
  {
    key: "ponto.schedule",
    app: "ponto",
    title: "Montar a escala de trabalho 5x2",
    summary: "Gere o mês com turnos e folgas de cada colaborador e ajuste dia a dia, com os avisos da CLT.",
    topicPattern: /\b(escala|5x2|6x1|folgas?|turnos?)\b/,
    steps: [
      {
        anchor: "timeClockScheduleTab",
        route: "/ponto",
        title: "Abra a aba Escala",
        message: "O calendário mostra o turno ou a folga de cada pessoa em cada dia do mês.",
        position: "bottom",
        advanceOn: "click",
      },
      {
        anchor: "timeClockGenerateSchedule",
        title: "Clique em Gerar mês 5x2",
        message: "Escolha a jornada, o intervalo, as 2 folgas da semana e os colaboradores. Depois toque num dia para ajustar.",
        position: "bottom",
        advanceOn: "result",
        resultKind: GUIDE_RESULT_KINDS.timeClockScheduleGenerated,
      },
    ],
    finish: {
      title: "Escala pronta! 📅",
      message: "O relatório já usa a escala de cada dia. Os avisos em amarelo mostram o que passa dos limites da CLT.",
    },
  },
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
