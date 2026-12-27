import type { GuideDef } from "../types";
import { GUIDE_RESULT_KINDS } from "../result-kinds";

const BUILDER_PATH = "^/form/builder/[^/]+";

const RESPONSES_PATH = "^/form/responses/[^/]+";

export const FORM_GUIDES: GuideDef[] = [
  {
    key: "form.records.closing",
    app: "form",
    title: "Fechar o período das fichas",
    summary: "Some as fichas do mês por cliente, rateie os custos e gere as contas a receber.",
    topicPattern: /\b(fech\w*|rate\w*)\b.*\b(periodo|mes|fichas?|custos?)\b|\bfechamento por cliente\b/,
    steps: [
      {
        anchor: "formList",
        route: "/form",
        skipWhenPath: RESPONSES_PATH,
        title: "Abra o formulário das fichas",
        message: "Clique no formulário para ver as respostas e a lista de fichas.",
        position: "top",
        advanceOn: "click",
        missingMessage: "Você ainda não tem formulário. Me peça: \"como crio um formulário?\"",
      },
      {
        anchor: "formRecordsDateFilter",
        title: "Confira o período",
        message: "O painel acima da lista mostra os números do filtro: fichas, total dos itens e os clientes com maior valor. Clique para escolher as datas.",
        position: "bottom",
        advanceOn: "click",
        missingMessage: "A lista de fichas aparece em formulários que têm lista de itens ou campos com nome-chave.",
      },
      {
        anchor: "formRecordsClosingButton",
        title: "Clique em Fechamento por cliente",
        message: "Lá você lança os custos do mês, vê o total de cada cliente e gera as contas a receber.",
        position: "bottom",
        advanceOn: "click",
      },
    ],
    finish: {
      title: "Fechamento aberto! 🧾",
      message: "Salve os custos compartilhados, clique em \"Fechar período\" e depois em \"Gerar contas a receber\". Fechar trava as fichas do mês.",
    },
  },
  {
    key: "form.publish",
    app: "form",
    title: "Publicar um formulário",
    summary: "Coloque o formulário no ar e pegue o link.",
    topicPattern: /\b(public\w*|coloc\w* no ar|ativ\w*|compartilh\w*|divulg\w*)\b.*\b(formularios?|forms?)\b/,
    spaceHelp: { categorySlug: "cosmic", featureSlug: "publicar-formulario" },
    steps: [
      {
        anchor: "formList",
        route: "/form",
        skipWhenPath: BUILDER_PATH,
        title: "Abra o formulário",
        message: "Clique no formulário que você quer colocar no ar.",
        position: "top",
        advanceOn: "click",
        missingMessage: "Você ainda não tem formulário. Me peça: \"como crio um formulário?\"",
      },
      {
        anchor: "formPublishButton",
        title: "Clique em Publicar",
        message: "Eu salvo as últimas mudanças antes. Depois de publicado, o link aparece embaixo da tela.",
        position: "left",
        advanceOn: "result",
        resultKind: GUIDE_RESULT_KINDS.formPublished,
      },
    ],
    finish: {
      title: "Formulário no ar! 🚀",
      message: "Use o botão \"Compartilhar Link\" embaixo da tela. Cada resposta vira lead no tracking do formulário.",
      resultLabel: "Ver como o cliente vê",
    },
  },
  {
    key: "form.asset-control",
    app: "form",
    title: "Montar o controle de patrimônio",
    summary: "Crie o formulário de bens da empresa e escolha quem vê as fichas.",
    topicPattern: /\b(patrimonio|patrimonial|bens da empresa|inventario de bens|ativo imobilizado)\b/,
    steps: [
      {
        anchor: "formStarterTemplates",
        route: "/form",
        title: "Escolha \"Controle de patrimônio\"",
        message: "Nos modelos prontos, clique em Controle de patrimônio. Ele já vem com número, valor, onde está e com quem está.",
        position: "top",
        advanceOn: "click",
      },
      {
        anchor: "formBuilderSettingsTab",
        title: "Abra as Configurações",
        message: "Aqui você escolhe quem da empresa pode ver as fichas dos bens.",
        position: "bottom",
        advanceOn: "click",
      },
      {
        anchor: "formResponsesVisibility",
        title: "Escolha quem vê as fichas",
        message: "Só administradores, ou pessoas escolhidas. Quem não puder ver todas continua vendo as fichas que cadastrou.",
        position: "left",
        advanceOn: "next",
      },
    ],
    finish: {
      title: "Controle de patrimônio pronto! 🏷️",
      message: "Publique o formulário e cadastre cada bem. A lista de fichas mostra número, item, onde está e com quem está.",
    },
  },
  {
    key: "form.create",
    app: "form",
    title: "Criar um formulário",
    summary: "Crie o formulário e caia direto no editor.",
    topicPattern: /\b(cri\w*|mont\w*|fac\w*|novos?|cadastr\w*)\b.*\b(formularios?|forms?|questionarios?|pesquisas?)\b/,
    spaceHelp: { categorySlug: "cosmic", featureSlug: "criar-formulario" },
    steps: [
      {
        anchor: "formCreateButton",
        route: "/form",
        title: "Clique em Criar formulário",
        message: "Cada formulário tem o seu link e o tracking onde as respostas viram leads.",
        position: "bottom",
        advanceOn: "click",
      },
      {
        anchor: "formCreateTitle",
        title: "Dê um nome ao formulário",
        message: "Ex.: \"Orçamento rápido\". Depois clique em Continuar.",
        position: "left",
        advanceOn: "input",
      },
      {
        anchor: "formCreateSubmit",
        title: "Clique em Criar",
        message: "Eu te levo para o editor, onde você arrasta os campos.",
        position: "top",
        advanceOn: "result",
        resultKind: GUIDE_RESULT_KINDS.formCreated,
      },
    ],
    finish: {
      title: "Formulário criado! 📝",
      message: "Arraste os campos da esquerda para montar. Quando terminar, me peça: \"como publico o formulário?\"",
    },
  },
];
