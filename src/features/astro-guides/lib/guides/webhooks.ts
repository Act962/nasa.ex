import type { GuideDef } from "../types";
import { GUIDE_RESULT_KINDS } from "../result-kinds";

// Guia do App Webhooks (spec 0176).

export const WEBHOOKS_GUIDES: GuideDef[] = [
  {
    key: "webhooks.add-endpoint",
    app: "webhooks",
    title: "Enviar os eventos da empresa para o n8n",
    summary: "Cadastre a URL do webhook do n8n (ou Make, Zapier) e escolha os eventos: lead novo, mudança de etapa, tag, formulário respondido.",
    topicPattern: /\bwebhooks?\b|\b(n8n|make|zapier|integromat)\b|\b(envi\w*|mand\w*|dispar\w*)\b.*\b(eventos?|leads?)\b.*\b(sistema externo|outro sistema|automac\w* (particular|externa))\b/,
    steps: [
      {
        anchor: "webhooksAddEndpoint",
        route: "/webhooks",
        title: "Adicione um destino",
        message: "Um destino é o endereço que vai receber os eventos, como o nó Webhook do seu n8n.",
        position: "bottom",
        advanceOn: "click",
      },
      {
        anchor: "webhooksEvents",
        title: "Escolha os eventos",
        message: "Marque o que o destino deve receber: lead novo, mudança de etapa, tag, formulário respondido. Depois clique em Continuar.",
        position: "left",
        advanceOn: "next",
      },
      {
        anchor: "webhooksEndpointUrl",
        title: "Cole a URL",
        message: "No n8n, copie a URL de produção do nó Webhook (método POST) e cole aqui. Só endereços https. Depois revise e clique em Criar destino.",
        position: "bottom",
        advanceOn: "result",
        resultKind: GUIDE_RESULT_KINDS.webhookEndpointCreated,
      },
      {
        anchor: "webhooksSendTest",
        title: "Envie um evento de teste",
        message: "Confira se o n8n recebeu. Na lista de entregas você vê o corpo enviado e a resposta.",
        position: "bottom",
        advanceOn: "next",
      },
    ],
    finish: {
      title: "Destino pronto ✨",
      message: "A partir de agora, cada evento escolhido chega no seu n8n com os dados do lead. Se falhar, tentamos de novo sozinhos.",
    },
  },
];
