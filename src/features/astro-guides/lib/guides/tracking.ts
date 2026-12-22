import type { GuideDef } from "../types";
import { GUIDE_RESULT_KINDS } from "../result-kinds";

const BOARD_PATH = "^/tracking/[^/]+$";

/** Passos de fluxo cujo pedido fala em "enviar mensagem": ficam antes do Chat no registro, senão o Chat responde. */
export const TRACKING_FLOW_MESSAGE_GUIDES: GuideDef[] = [
  {
    key: "tracking.group-message-step",
    app: "tracking",
    title: "Enviar mensagem para um grupo de WhatsApp",
    summary: "Um passo do fluxo manda um texto para um grupo, com os números do dia da empresa se você quiser. Com o gatilho Agendado, vira um resumo diário.",
    topicPattern: /\b(envi\w*|mand\w*|dispar\w*|resumo|aviso|mensagem)\b.*\bgrupos? (de|do|no) (whatsapp|zap)\b|\bgrupos? (de|do|no) (whatsapp|zap)\b.*\b(fluxo|gatilho|automa\w*|todo dia|diari\w*|resumo)\b|\bresumo (do dia|diario)\b.*\bgrupo\b/,
    steps: [
      {
        anchor: "workflowGroupMessageStep",
        title: "Escolha o grupo e escreva o texto",
        message: "Digite parte do nome do grupo e toque nele. No texto, toque nos botões para inserir os números do dia: leads, agendamentos, conversas esperando e demandas.",
        position: "left",
        advanceOn: "next",
        missingMessage: "No editor de um fluxo em modo agente, adicione o passo \"Enviar para grupo\" e abra a configuração dele. O número do funil precisa estar conectado por QR code e participar do grupo.",
      },
    ],
    finish: {
      title: "Envio para grupo configurado ✨",
      message: "Para mandar todo dia, comece o fluxo com o gatilho Agendado e escolha o horário e os dias. Todos no grupo veem a mensagem.",
    },
  },
  // Aviso à equipe com o que o cliente escolheu nos botões (spec 0156). Vem antes do fluxo isolado: é mais específico.
  {
    key: "flowastro.notify-team",
    app: "tracking",
    title: "Avisar a equipe com o que o cliente escolheu",
    summary: "No FlowAstro, o bloco de botões guarda a escolha do cliente numa variável, e o bloco Avisar a equipe manda um aviso com ela para quem vai atender.",
    topicPattern: /\bavis\w*\b.*\b(equipe|atendentes?|usuarios?|responsave\w*|vendedor\w*)\b|\b(guard\w*|salv\w*)\b.*\b(respostas?|botao|botoes|escolha)\b.*\bvariave\w*\b/,
    steps: [
      {
        anchor: "flowAstroSaveReply",
        title: "Guarde a escolha do cliente",
        message: "No bloco com botões, preencha \"Guardar a resposta em\" com um nome, como ramo. O botão que o cliente tocar fica em {{vars.ramo}}.",
        position: "left",
        advanceOn: "next",
        missingMessage: "Abra um fluxo no FlowAstro e toque num bloco Enviar mensagem que tenha botões.",
      },
      {
        anchor: "flowAstroNotifyTeam",
        title: "Avise quem vai atender",
        message: "Escolha para quem vai: o responsável, membros da equipe ou um número de WhatsApp. Escreva o aviso com as variáveis, como \"{{nome}} quer falar sobre {{vars.ramo}}\".",
        position: "left",
        advanceOn: "next",
        missingMessage: "Adicione o bloco \"Avisar a equipe\" pelo + e abra a configuração dele.",
      },
    ],
    finish: {
      title: "Aviso configurado ✨",
      message: "O aviso sai pelo WhatsApp deste fluxo e, para os membros, também no sino da plataforma. No número oficial, use um template reserva para quem não escreveu nas últimas 24h.",
    },
  },
  // Fluxo do FlowAstro só para a equipe ou para leads marcados, e o aviso por automação (spec 0154).
  {
    key: "flowastro.isolated-flow",
    app: "tracking",
    title: "Fluxo só para a equipe ou para leads marcados",
    summary: "No FlowAstro, o bloco Início escolhe quem entra no fluxo. Quem está nesse público nunca cai no fluxo padrão. O bloco Acionar automação dispara uma automação para o lead.",
    topicPattern: /\bfluxos?\b.*\b(so|apenas|isolad\w*|separad\w*|exclusiv\w*)\b.*\b(equipe|membros?|usuarios?|atendentes?|etiquetas?|leads? especific\w*)\b|\b(isol\w*|separ\w*)\b.*\bfluxos?\b/,
    steps: [
      {
        anchor: "flowAstroAudience",
        title: "Escolha quem entra",
        message: "Em \"Quem entra neste fluxo\", escolha \"Só membros da equipe\" ou \"Só leads com etiqueta\" e marque quem. O membro é reconhecido pelo telefone do cadastro.",
        position: "left",
        advanceOn: "next",
        missingMessage: "Abra um fluxo no FlowAstro e toque no bloco Início.",
      },
      {
        anchor: "flowAstroRunAutomation",
        title: "Acione uma automação",
        message: "Escolha a automação dos Gatilhos Automáticos que roda para este lead. Para só avisar alguém da equipe, use o bloco \"Avisar a equipe\".",
        position: "left",
        advanceOn: "next",
        missingMessage: "No fluxo do cliente, adicione o bloco \"Acionar automação\" pelo + e abra a configuração dele.",
      },
    ],
    finish: {
      title: "Fluxo isolado configurado ✨",
      message: "Ligue o fluxo. A pessoa do público passa a ser atendida só por ele.",
    },
  },
];

export const TRACKING_GUIDES: GuideDef[] = [
  {
    key: "tracking.create-lead",
    app: "tracking",
    title: "Criar um lead",
    summary: "Do tracking até o lead salvo, com o link da ficha no fim.",
    topicPattern: /\b(cri\w*|cadastr\w*|adicion\w*|coloc\w*|inclu\w*|inser\w*|novos?|novas?)\b.*\bleads?\b|\bleads? novos?\b/,
    steps: [
      {
        anchor: "trackingList",
        route: "/tracking",
        skipWhenPath: BOARD_PATH,
        title: "Escolha o tracking",
        message: "Cada tracking é um funil de vendas. Clique no tracking onde o lead vai entrar.",
        position: "top",
        advanceOn: "click",
      },
      {
        anchor: "boardNewLeadButton",
        title: "Clique em Novo Lead",
        message: "É por aqui que todo lead entra no funil.",
        position: "bottom",
        advanceOn: "click",
      },
      {
        anchor: "leadSheetName",
        title: "Digite o nome do lead aqui",
        message: "Pode ser o nome da pessoa ou da empresa. Quando terminar, clique em Continuar.",
        position: "left",
        advanceOn: "input",
      },
      {
        anchor: "leadSheetPhone",
        title: "Agora o WhatsApp",
        message: "Com o número certo, as conversas desse lead aparecem no Chat automaticamente.",
        position: "left",
        advanceOn: "input",
      },
      {
        anchor: "leadSheetSubmit",
        title: "Clique em Criar lead",
        message: "Assim que ele for salvo, eu te mando o link da ficha.",
        position: "top",
        advanceOn: "result",
        resultKind: GUIDE_RESULT_KINDS.leadCreated,
      },
    ],
    finish: {
      title: "Lead criado! 🎉",
      message: "Ele já está na primeira etapa do funil. Quer abrir a ficha dele?",
      resultLabel: "Abrir lead",
    },
  },
  {
    key: "tracking.reorder-trackings",
    app: "tracking",
    title: "Mudar a ordem dos trackings",
    summary: "Na página Tracking, arraste os cards para deixar na ordem que você preferir. A ordem é só sua.",
    topicPattern: /\b(orden\w*|reorden\w*|organiz\w*|ordem|posicao)\b.*\b(trackings?|funil|funis|pipelines?)\b/,
    steps: [
      {
        route: "/tracking",
        anchor: "trackingReorder",
        title: "Arraste pela alça",
        message: "Segure os pontinhos no canto do card e solte na posição que quiser. A ordem é salva na hora.",
        position: "bottom",
        advanceOn: "next",
        missingMessage: "A alça aparece quando você participa de dois ou mais trackings e a busca está vazia.",
      },
    ],
    finish: { title: "Ordem salva ✨", message: "Ela vale só para você: os colegas continuam com a deles." },
  },
  {
    key: "tracking.join-tracking",
    app: "tracking",
    title: "Entrar em um tracking da organização",
    summary: "Master, administrador e moderador veem todos os trackings da empresa e podem entrar nos que não participam.",
    topicPattern: /\b(entr\w*|particip\w*)\b.*\b(trackings?|funil|funis)\b/,
    steps: [
      {
        route: "/tracking",
        anchor: "trackingJoin",
        title: "Toque em Participar",
        message: "Em \"Outros trackings da organização\" ficam os que você ainda não participa. Ao entrar, você passa a ver os leads.",
        position: "bottom",
        advanceOn: "next",
        missingMessage: "Você já participa de todos os trackings, ou seu papel na empresa não permite entrar sozinho. Peça a um gestor.",
      },
    ],
    finish: { title: "Pronto ✨", message: "O tracking passa para a sua lista e já pode ser aberto." },
  },
  {
    key: "tracking.create-tracking",
    app: "tracking",
    title: "Criar um tracking",
    summary: "Monte um funil novo e caia direto no board dele.",
    topicPattern: /\b(cri\w*|mont\w*|novos?|novas?|fac\w*)\b.*\b(trackings?|funil|funis|pipelines?)\b/,
    spaceHelp: { categorySlug: "tracking", featureSlug: "criar-novo-tracking" },
    steps: [
      {
        anchor: "trackingNewButton",
        route: "/tracking",
        title: "Clique em Novo tracking",
        message: "Um tracking é um funil: as colunas são as etapas e os cards são os leads.",
        position: "bottom",
        advanceOn: "click",
      },
      {
        anchor: "trackingCreateName",
        title: "Dê um nome ao tracking",
        message: "Algo que a equipe reconheça, como Vendas ou Pós-venda. Depois clique em Continuar.",
        position: "bottom",
        advanceOn: "input",
      },
      {
        anchor: "trackingCreateSubmit",
        title: "Clique em Criar",
        message: "Eu te levo para o board novo assim que ele for criado.",
        position: "top",
        advanceOn: "result",
        resultKind: GUIDE_RESULT_KINDS.trackingCreated,
      },
    ],
    finish: {
      title: "Tracking criado! 🚀",
      message: "Agora é só colocar os leads. Se quiser, me peça: \"como crio um lead?\"",
      resultLabel: "Abrir tracking",
    },
  },
  {
    key: "tracking.move-lead",
    app: "tracking",
    title: "Mover um lead de etapa",
    summary: "Arraste o card entre as colunas do board.",
    topicPattern: /\b(mov\w*|arrast\w*|mud\w*|pass\w*|avanc\w*|trocar?)\b.*\b(leads?|cards?|etapas?|colunas?)\b/,
    spaceHelp: { categorySlug: "tracking", featureSlug: "mover-leads-pelo-kanban" },
    steps: [
      {
        anchor: "trackingList",
        route: "/tracking",
        skipWhenPath: BOARD_PATH,
        title: "Escolha o tracking",
        message: "Clique no tracking onde está o lead.",
        position: "top",
        advanceOn: "click",
      },
      {
        anchor: "boardColumns",
        title: "Segure o card e arraste",
        message: "Cada coluna é uma etapa do funil. Arraste o card do lead até a coluna da nova etapa. Pode testar agora e depois clicar em Próximo.",
        position: "top",
        advanceOn: "next",
        padding: 0,
      },
    ],
    finish: {
      title: "Pronto! ✅",
      message: "Sempre que a negociação avançar, arraste o card. A mudança fica registrada no histórico do lead.",
    },
  },
  {
    key: "tracking.customize-board",
    app: "tracking",
    title: "Personalizar o board",
    summary: "Escolha quais campos aparecem nos cards e nas colunas.",
    topicPattern: /\b(personaliz\w*|escond\w*|ocult\w*|mostr\w*|exib\w*|configur\w*|tir\w*)\b.*\b(board|cards?|campos?|kanban|colunas?)\b/,
    steps: [
      {
        anchor: "trackingList",
        route: "/tracking",
        skipWhenPath: BOARD_PATH,
        title: "Escolha o tracking",
        message: "Clique no tracking que você quer personalizar.",
        position: "top",
        advanceOn: "click",
      },
      {
        anchor: "boardCustomizeButton",
        title: "Clique em Personalizar",
        message: "Só aparece para quem pode editar o tracking.",
        position: "bottom",
        advanceOn: "click",
      },
      {
        anchor: "boardCustomizeSheet",
        title: "Ligue e desligue os campos",
        message: "Cada chave mostra ou esconde um campo do card ou da coluna, para toda a equipe desse tracking.",
        position: "left",
        advanceOn: "next",
      },
    ],
    finish: {
      title: "Board do seu jeito ✨",
      message: "Dá para voltar aqui e mudar quando quiser.",
    },
  },
  {
    key: "tracking.form-chat-step",
    app: "tracking",
    title: "Cadastrar o cliente pela conversa",
    summary: "Um passo do fluxo pergunta os campos de um formulário do Órbita Forms no WhatsApp, valida as respostas e grava a ficha no lead.",
    topicPattern: /\b(cadastr\w*|formulario|ficha|cpf|dados)\b.*\b(conversa|whatsapp|chat|fluxo)\b|\b(pergunt\w*|ped\w*|colet\w*)\b.*\b(cpf|dados|nome|nascimento|convenio)\b/,
    steps: [
      {
        anchor: "workflowFormChatStep",
        title: "Escolha o formulário e os campos",
        message: "As perguntas saem na ordem do formulário, uma por vez. CPF, telefone, e-mail e data são conferidos antes de seguir.",
        position: "left",
        advanceOn: "next",
        missingMessage: "No editor de um fluxo em modo agente, adicione o passo \"Preencher formulário pela conversa\" e abra a configuração dele.",
      },
    ],
    finish: {
      title: "Cadastro configurado ✨",
      message: "Ligue as três saídas do passo: Concluído, Desistiu e Pediu atendente. Antes dele, use o passo Pedir aceite.",
    },
  },
  {
    key: "tracking.consent-step",
    app: "tracking",
    title: "Pedir o aceite dos termos",
    summary: "Um passo do fluxo mostra os termos, espera o cliente tocar em aceitar e registra o aceite no lead, com data.",
    topicPattern: /\b(lgpd|aceite|consentimento|termos|privacidade)\b/,
    steps: [
      {
        anchor: "workflowConsentStep",
        title: "Escreva os termos",
        message: "Informe o texto, o link da política de privacidade e os dois botões. Quem já aceitou o mesmo texto não é perguntado de novo.",
        position: "left",
        advanceOn: "next",
        missingMessage: "No editor de um fluxo em modo agente, adicione o passo \"Pedir aceite\" e abra a configuração dele.",
      },
    ],
    finish: {
      title: "Aceite configurado ✨",
      message: "O passo tem duas saídas: Aceitou e Recusou. O registro aparece na jornada do lead.",
    },
  },
  {
    key: "tracking.menu-option-outputs",
    app: "tracking",
    title: "Ligar um passo a uma opção do menu",
    summary: "No fluxo que envia um menu de perguntas, cada pergunta tem um ponto de saída. O que você ligar ali roda quando o cliente tocar naquela pergunta.",
    topicPattern: /\b(lig\w*|conect\w*|inser\w*|adicion\w*|coloc\w*)\b.*\b(passo|no|acao|tag)\b.*\b(opcao|opcoes|resposta|respostas|pergunta|perguntas)\b.*\bmenu\b|\bsaida\b.*\b(opcao|pergunta|resposta)\b/,
    steps: [
      {
        anchor: "workflowMenuOptionOutputs",
        title: "Puxe uma linha da pergunta",
        message: "Cada pergunta tem um ponto à direita. Arraste dele até um passo, como Tag ou Mover lead. A resposta do menu continua saindo; o passo roda em seguida.",
        position: "right",
        advanceOn: "next",
        missingMessage: "Abra, na visão Visual, um fluxo que envia um menu de perguntas. Os pontos só aparecem com a opção de botões em fluxo ligada.",
      },
    ],
    finish: {
      title: "Passo ligado ✨",
      message: "Só as perguntas que você ligar fazem algo a mais. As outras respondem como sempre.",
    },
  },
  // Mais específico que criar um fluxo: "modelo de atendimento" vem antes.
  {
    key: "tracking.attendance-template",
    app: "tracking",
    title: "Criar o modelo de atendimento",
    summary: "Um exemplo pronto de atendimento por menu, desligado, para você trocar os textos pelos da sua empresa.",
    topicPattern: /\b(modelo|exemplo)\b.*\b(atendimento|menu)\b|\b(atendimento|menu)\b.*\b(modelo|exemplo|pronto)\b/,
    steps: [
      {
        anchor: "trackingFlowsAttendanceTemplate",
        title: "Clique em Criar modelo de atendimento",
        message: "Cria um menu inicial, três fluxos e três menus de perguntas. Tudo vem desligado.",
        position: "bottom",
        advanceOn: "click",
        missingMessage: "Abra Gatilhos Automáticos dentro de um funil para ver este botão. Ele só aparece para quem pode criar Automações.",
      },
    ],
    finish: {
      title: "Modelo criado ✨",
      message: "Abra cada fluxo e cada menu e troque os textos entre colchetes. Enquanto houver texto de exemplo, nada liga.",
    },
  },
  // Mais específico que criar: vem antes, para "como altero um fluxo" não cair no guia de criar.
  {
    key: "tracking.astro-flow-edit",
    app: "tracking",
    title: "Alterar um fluxo com o Astro",
    summary: "Com o fluxo aberto, diga o que inserir, tirar ou trocar. O Astro pergunta o que faltar e mostra a mudança antes de gravar.",
    topicPattern: /\b(como|onde|ensin\w*|mostr\w*)\b.*\b(alter\w*|edit\w*|mud\w*|inser\w*|adicion\w*|tir\w*|troc\w*)\b.*\b(fluxos?(?! de caixa)|gatilhos?|automac\w*)\b/,
    steps: [
      {
        anchor: "astroFlowEditButton",
        title: "Clique em Pedir ao ASTRO",
        message: "Fica na barra do editor do fluxo e abre um campo na base da tela.",
        position: "bottom",
        advanceOn: "click",
        missingMessage: "Abra um fluxo em Gatilhos Automáticos para ver este botão. Ele só aparece para quem pode editar Automações.",
      },
      {
        anchor: "astroFlowEditField",
        title: "Diga o que mudar",
        message: "Por exemplo: insira o envio da agenda depois das boas-vindas. Se faltar uma escolha, o Astro pergunta com opções para tocar.",
        position: "top",
        advanceOn: "next",
      },
    ],
    finish: {
      title: "Mudança pedida ✨",
      message: "O Astro mostra o que vai mudar e só grava depois do seu sim. Ele nunca liga um fluxo sozinho.",
    },
  },
  {
    key: "tracking.astro-flow",
    app: "tracking",
    title: "Criar um fluxo com o Astro",
    summary: "Descreva a automação e o Astro monta o fluxo, desligado, para você revisar.",
    topicPattern: /\b(como|onde|ensin\w*|mostr\w*)\b.*\b(cri\w*|mont\w*|faz\w*|faco)\b.*\b(fluxos?(?! de caixa)|gatilhos?|automac\w*)\b/,
    steps: [
      {
        anchor: "astroFlowButton",
        route: "/gatilhos",
        title: "Clique em Criar fluxo com ASTRO",
        message: "Abre um campo na base da página para você descrever a automação.",
        position: "bottom",
        advanceOn: "click",
        missingMessage: "Criar fluxos pede a permissão de Automações do Tracking. Peça a quem administra a empresa.",
      },
      {
        anchor: "astroFlowField",
        title: "Descreva o fluxo",
        message: "Diga quando começa, o que envia ou muda, e os prazos. O Astro mostra o roteiro e só cria depois do seu sim.",
        position: "top",
        advanceOn: "next",
      },
    ],
    finish: {
      title: "Pronto para pedir ✨",
      message: "O fluxo nasce desligado. Revise no editor e ligue quando estiver certo.",
    },
  },
];
