import type { GuideDef } from "../types";
import { GUIDE_RESULT_KINDS } from "../result-kinds";

export const CAMPANHAS_GUIDES: GuideDef[] = [
  {
    key: "campanhas.email-template.create",
    app: "campanhas",
    title: "Criar um modelo de email",
    summary: "Monte o assunto e o texto do email com o nome do cliente e envie um teste para você.",
    topicPattern: /\b(cri\w*|mont\w*|fa[cz]\w*|nov\w*)\b.*\b(modelos?|templates?)\b.*\b(e-?mails?)\b/,
    steps: [
      {
        anchor: "emailTemplateSaveButton",
        route: "/flowastro/campanhas/email-templates",
        title: "Preencha e clique em Salvar modelo",
        message: "Use {{primeiro_nome}} para o nome do cliente. \"Enviar teste para mim\" mostra como o email chega.",
        position: "top",
        advanceOn: "click",
      },
    ],
    finish: {
      title: "Modelo salvo! 📝",
      message: "Agora é só marcar os contatos em Contatos e usar Disparar email.",
    },
  },
  {
    key: "campanhas.whatsapp-template.create",
    app: "campanhas",
    title: "Criar um modelo do WhatsApp",
    summary: "Escreva a mensagem com formatação e variáveis e mande para a aprovação da Meta.",
    topicPattern:
      /\b(cri\w*|mont\w*|fa[cz]\w*|nov\w*|edit\w*|corrig\w*)\b.*\b(modelos?|templates?)\b.*\b(whats\w*|meta|mensage\w*)\b/,
    steps: [
      {
        anchor: "whatsappTemplateNewButton",
        route: "/flowastro/campanhas/templates",
        skipWhenVisible: "whatsappTemplateName",
        title: "Clique em Novo modelo",
        message: "Para corrigir um que já existe, use os três pontos do modelo e escolha Editar.",
        position: "bottom",
        advanceOn: "click",
        missingMessage: "Modelo só existe em número oficial do WhatsApp, e ainda não há um conectado nesta empresa.",
      },
      {
        anchor: "whatsappTemplateName",
        title: "Dê um nome ao modelo",
        message: "Só a equipe vê. Ex.: lembrete_reuniao.",
        position: "bottom",
        advanceOn: "input",
      },
      {
        anchor: "whatsappTemplateBody",
        title: "Escreva a mensagem",
        message: "Use a barra para negrito, itálico e emoji. \"Variável\" marca onde entra o nome ou a data do cliente.",
        position: "top",
        advanceOn: "next",
      },
      {
        anchor: "whatsappTemplateSubmit",
        title: "Envie para análise",
        message: "Se algo estiver fora das regras da Meta, o aviso aparece embaixo do campo.",
        position: "top",
        advanceOn: "result",
        resultKind: GUIDE_RESULT_KINDS.whatsappTemplateSubmitted,
      },
    ],
    finish: {
      title: "Modelo enviado! 📨",
      message: "A Meta analisa em minutos ou dias. O status aparece na lista de modelos.",
    },
  },
  {
    key: "whatsapp-oficial.connect-number",
    app: "campanhas",
    title: "Conectar um número na API oficial do WhatsApp",
    summary: "Traga seu número ou compre um, conecte à Meta e cadastre o cartão.",
    topicPattern:
      /\b(api|conta|numeros?|whats\w*)\b.*\b(oficia\w*|meta|cloud|business)\b|\b(oficia\w*|meta)\b.*\b(whats\w*|numeros?)\b/,
    steps: [
      {
        anchor: "officialNumberBanner",
        route: "/flowastro/campanhas",
        skipWhenVisible: "officialNumberWizard",
        title: "Comece por aqui",
        message:
          "Escolha o funil (tracking) onde as respostas vão chegar e clique em \"Conectar número oficial\" — ou em \"Começar\", se ainda não tiver funil.",
        position: "bottom",
        advanceOn: "next",
        missingMessage:
          "Esta empresa já tem número oficial. O painel do número, em Campanhas, mostra o status da conexão e o que falta.",
      },
      {
        anchor: "officialNumberWizard",
        title: "Siga o assistente",
        message:
          "Você traz o seu número ou compra um aqui, conecta à Meta e cadastra o cartão. Cada tela mostra onde clicar; dá para pausar e voltar depois.",
        position: "left",
        advanceOn: "next",
        padding: 4,
        missingMessage: "O assistente não abriu. Volte um passo e clique em \"Conectar número oficial\".",
      },
    ],
    finish: {
      title: "No caminho certo! ✅",
      message:
        "Quando a Meta aprovar, o número aparece no painel de Campanhas e passa a servir para disparos e para o Chat.",
    },
  },
  {
    key: "campanhas.create",
    app: "campanhas",
    title: "Criar um disparo em massa",
    summary: "Crie a campanha; depois escolha o modelo e os destinatários.",
    topicPattern:
      /\b(cri\w*|mont\w*|fac\w*|faz\w*|dispar\w*|envi\w*|mand\w*|novas?)\b.*\b(campanhas?|disparos?|em massa|broadcasts?|lista de transmissao)\b|\bdisparo em massa\b/,
    steps: [
      {
        anchor: "campaignNewButton",
        route: "/flowastro/campanhas",
        title: "Clique em Nova campanha",
        message: "O disparo sai pelo número oficial do WhatsApp da empresa.",
        position: "bottom",
        advanceOn: "click",
      },
      {
        anchor: "campaignName",
        title: "Dê um nome à campanha",
        message: "Só a equipe vê. Ex.: \"Promoção de Outubro\". Depois clique em Continuar.",
        position: "left",
        advanceOn: "input",
        missingMessage:
          "Campanha só sai por número oficial do WhatsApp, e ainda não há um conectado. Clique em Encerrar e depois em \"Conectar meu WhatsApp\", na janela da campanha.",
      },
      {
        anchor: "campaignSendingNumber",
        title: "Escolha o número de origem",
        message: "É o número oficial que vai enviar as mensagens.",
        position: "left",
        advanceOn: "input",
      },
      {
        anchor: "campaignCreateSubmit",
        title: "Clique em Criar campanha",
        message: "Ela nasce como rascunho — nada é enviado ainda.",
        position: "top",
        advanceOn: "result",
        resultKind: GUIDE_RESULT_KINDS.broadcastCreated,
      },
    ],
    finish: {
      title: "Campanha criada! 📣",
      message:
        "Agora, na própria campanha: escolha o modelo aprovado na aba Modelo e os destinatários em Contatos. Depois é só agendar ou disparar.",
    },
  },
];
