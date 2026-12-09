---
id: 0176
titulo: App Webhooks — enviar eventos da plataforma para n8n, Make e outros sistemas
dominio: webhooks
status: implementada
autor: João Gabriel
criada: 2026-12-08
atualizada: 2026-12-08
branch: claude/platform-webhooks-panel-edd538
pr:
peso: completa
---

# 0176 — App Webhooks

## 1. Contexto

A equipe e os clientes montam automações particulares fora da plataforma (n8n, Make, Zapier), mas hoje a ÓRBITA não
avisa ninguém quando algo acontece. O único jeito é o passo "Requisição HTTP" dentro de um fluxo (spec 0168), que
exige montar um fluxo por funil e por gatilho e não cobre formulário respondido nem mudança de responsável.

**O que já existe e foi reaproveitado**

- `trackLeadEvent` (`src/lib/lead-journey/track.ts`): toda criação de lead grava `lead_origin` (spec 0114, 16 entradas
  diferentes), e mudança de etapa, tag, responsável e formulário respondido também passam por ele. É o ponto único de
  disparo — uma ligação cobre todas as entradas.
- `sendHttpRequest` (`src/features/workflows/lib/http-request-send.ts`, spec 0168): envio com IP conferido e preso na
  conexão (sem SSRF), 10 s de teto, sem seguir redirecionamento e com limite de tamanho.
- Cron diário `storage-daily-cleanup`: ganha um passo para apagar entregas antigas (nenhum cron novo).
- `eventBus` dos alertas: avaliado e **não usado** — só 7 pontos publicam `lead.status_changed`, contra todos os que
  passam pela Jornada.

## 2. Objetivo

Cada empresa cadastra destinos (URL) num App próprio, escolhe os eventos e recebe um POST assinado a cada ocorrência,
com histórico de entregas, reenvio e evento de teste — no estilo do painel de webhooks do Stripe.

### Não-objetivos

- Ganho/perda do lead, mensagens do chat, Agenda e Forge: entram em etapas seguintes (o registro de ganho/perda hoje
  está espalhado e não passa pela Jornada).
- Receber webhooks de fora (já existe o gatilho `WEBHOOK_EXTERNAL`).
- Fila externa (RabbitMQ etc.): ver D-2.
- Filtros por campo além do funil (ex.: "só leads com a tag X").

## 3. Requisitos

- **RF-1** App "Webhooks" no catálogo de Apps (`/webhooks`), com chave de permissão `webhooks` (ver, criar, editar,
  apagar). Por padrão só dono e admin.
- **RF-2** Destino = nome, URL, eventos escolhidos, escopo (empresa toda ou um funil) e ativo/inativo. Cada destino
  ganha um segredo `whsec_…` gerado no servidor.
- **RF-3** Eventos da etapa 1: `lead.created`, `lead.status_changed`, `lead.tracking_changed`,
  `lead.responsible_changed`, `lead.tag_added`, `lead.tag_removed`, `form.submitted`.
- **RF-4** Corpo: `{ id, type, createdAt, organization: { id, name }, data }`. `data.lead` traz a foto atual do lead
  (contato, funil, etapa, responsável, tags, temperatura, valor, UTMs, link). `data.change` traz o que mudou;
  `data.form` traz o formulário e as respostas com o rótulo de cada pergunta.
- **RF-5** Cabeçalhos: `X-Orbita-Event`, `X-Orbita-Delivery`, `X-Orbita-Signature: t=<unix>,v1=<hmac>` com
  HMAC-SHA256 de `"<t>.<corpo>"` usando o segredo.
- **RF-6** Entrega com sucesso = resposta 2xx em até 10 s. Falha: novas tentativas em 1 min, 5 min, 30 min, 2 h, 6 h e
  24 h. Depois disso a entrega fica "Falhou".
- **RF-7** 20 entregas seguidas que esgotaram as tentativas desativam o destino sozinho, com o motivo gravado e
  mostrado na tela. Qualquer sucesso zera a contagem.
- **RF-8** Tela do destino: entregas com filtro (todas/sucesso/falha) e por evento, corpo enviado, resposta recebida,
  botão Reenviar, botão "Enviar evento de teste", segredo com mostrar/copiar e trocar segredo.
- **RF-9** Lista: situação, quantidade de eventos, escopo, entregas, tempo médio e taxa de erro dos últimos 7 dias.
- **RF-10 (etapa 2)** Eventos da Agenda: `appointment.created`, `appointment.rescheduled`, `appointment.cancelled`
  (com `cancelledBy`), `appointment.completed`, `appointment.no_show`. `data.appointment` traz horário, duração,
  status, tipo, profissional e agenda (com o link de agendamento); `data.lead` quando há lead.
- **RF-11 (etapa 2)** Eventos do Forge: `proposal.created`, `proposal.sent`, `proposal.accepted` e `proposal.rejected`
  (cliente pelo link), `proposal.approved`, `proposal.paid`, `proposal.expired`, `proposal.cancelled`,
  `contract.created`, `contract.signed` (todos assinaram), `contract.ended`, `contract.cancelled`. `data.proposal`
  traz itens, totais, pagamento, link público e contratos; `data.contract` traz valor, vigência e assinantes **sem o
  token de assinatura**; `data.lead` do cliente quando há (no contrato, o lead direto ou o da proposta).
  Também `proposal.viewed` (primeira abertura do link pelo cliente). Enviada, aberta, aceita, recusada, contrato
  gerado, assinado e cancelado saem do ponto central do Forge (`applyProposalEvent`/`applyContractEvent`, spec
  [0175 do Forge](../forge/0175-proposta-move-o-lead-e-avisa.md)): uma vez por acontecimento e em todos os caminhos
  que ele cobre (tela, Astro, MCP, agente de IA, execução "Enviar contrato"). `proposal.sent` só no primeiro envio.
- **RF-12 (etapa 2)** Formulários: `form.submitted` passa a sair também para resposta sem lead; novo
  `form.response_updated` (resposta editada pela equipe). `data.form.answers` (lista com id e tipo do campo) e
  `data.form.answersByField` (mapa "pergunta → resposta").
- **RF-12b** Mais eventos de Formulários: `form.response_signed` (cliente assinou pelo link; `change.signedFieldIds`),
  `form.response_cancelled` (resposta apagada pela equipe; o corpo é montado antes de apagar e só sai se a exclusão der certo), `form.published` e
  `form.unpublished` (`data.form` com link público e a lista de perguntas, para o destino saber o que vai chegar).
- **RF-12c** A ordem de chegada entre eventos não é garantida (ex.: na venda registrada, `proposal.created` e
  `proposal.paid` saem juntos). Todo corpo traz o registro inteiro: o destino deve gravar por `data.<assunto>.id`
  (upsert) e usar `createdAt` do envelope para ordenar.
- **RF-14** App Webhooks no MCP do ÓRBITA (escopo `webhooks`, só chave criada depois dele; mesma matriz de
  Permissões), CRUD completo: listar eventos e destinos, criar, ver, editar, ligar/desligar, apagar, trocar o
  segredo, listar entregas com filtro, abrir uma entrega (corpo e resposta), testar e reenviar. Criar destino,
  trocar o endereço, incluir eventos, ampliar o escopo para a empresa toda, trocar o segredo e apagar pedem
  `confirm=true`. O segredo só vem para quem pode editar. Tela e MCP
  usam os mesmos comandos (`features/webhooks/server/endpoint-commands.ts`).
- **RF-13 (etapa 2)** Registro sem funil (proposta sem cliente, formulário solto) só vai para destinos "Toda a empresa".

### Não funcionais

- **RNF-1** Disparar um evento não pode atrasar nem derrubar a ação do usuário: roda depois, em segundo plano, com
  erros só no log.
- **RNF-2** Empresa sem destino ativo paga uma consulta leve por evento, e nenhuma execução no Inngest.
- **RNF-3** URL só https e pública (sem rede interna, conferida no cadastro e de novo no envio, trava da spec 0168).
  Porta própria é aceita (n8n sem proxy). Corpo até 100 KB; resposta guardada até 2 KB.
- **RNF-4** Entregas apagadas após 30 dias, no cron diário que já existe.

## 4. Critérios de aceite

- **CA-1** Lead criado por WhatsApp, formulário ou à mão num funil com destino ativo ouvindo `lead.created` gera uma
  entrega com o corpo de RF-4.
- **CA-2** Destino com escopo num funil não recebe eventos de leads de outro funil.
- **CA-3** Destino de outra empresa nunca é lido, alterado ou disparado (todas as procedures filtram `organizationId`).
- **CA-4** Resposta 500 do destino marca a entrega "Tentando de novo" e manda **uma** execução ao Inngest; resposta 2xx
  não usa o Inngest.
- **CA-5** Reenviar cria uma tentativa nova na mesma entrega e mostra o resultado.
- **CA-6** URL para `localhost`, IP interno ou domínio que resolve para IP interno é recusada no cadastro e no envio.
- **CA-7** A assinatura confere com `HMAC_SHA256(segredo, t + "." + corpo)`.

## 5. Decisões

- **D-1 Ponto de disparo em `trackLeadEvent`.** Um lugar só cobre as 16 entradas de lead e as mudanças de etapa, tag e
  responsável. Custo: eventos que não passam pela Jornada ficam de fora (ganho/perda), assumido na etapa 1.
- **D-2 Sem RabbitMQ.** Fila externa exige servidor novo, processo consumidor sempre ligado e monitoramento — infra
  demais para dois devs. A primeira tentativa sai direto do servidor; só a falha vai ao Inngest, numa função disparada
  por evento (sem cron), que dorme até cada nova tentativa. Na prática, quase nenhuma execução a mais.
- **D-3 Duas tabelas.** `WebhookEndpoint` (destino) e `WebhookDelivery` (entrega). Não cabem em modelo existente: não há
  nada de webhook de saída no schema. A entrega tem ciclo de vida próprio (tentativas, reenvio) e é listada sozinha.
- **D-4 Segredo guardado em texto.** Precisa ser mostrado ao usuário (como no Stripe) e serve só para assinar; quem lê o
  banco já lê os dados que ele protege. Trocar o segredo é um clique.
- **D-5 Em segundo plano sem `after()`.** `trackLeadEvent` roda também dentro de funções do Inngest e de scripts; o
  disparo é uma promessa solta com `catch`. Se o processo reiniciar entre gravar e enviar, a entrega fica "Pendente" na
  tela e pode ser reenviada (risco aceito).
- **D-6 Evento repetido vira uma entrega só.** Formulário e mudança de etapa gravam o mesmo fato duas vezes na Jornada
  (`recordLeadEvent` e o evento direto). O id do evento é derivado de tipo + lead + alvo (etapa, tag, formulário) +
  janela de 10 s, e `@@unique([endpointId, eventId])` descarta a cópia. Custo: o mesmo fato repetido de verdade dentro de
  10 s também vira um só.
- **D-7 Guia do Astro** `webhooks.add-endpoint` com âncoras nos botões (regra 21).
- **D-8 Importação e registro retroativo não disparam.** Lead com origem `IMPORT` não gera `lead.created`, e evento da
  Jornada gravado com data de mais de 1 hora atrás (backfill do ERP) é ignorado. Sem isso, importar 5 mil leads soltaria
  5 mil POSTs de uma vez no destino. Mover leads em massa ainda gera um evento por lead (é o comportamento esperado).

- **D-9 (etapa 2) Módulo `src/modules/webhooks/` (portas e adaptadores).** O disparo saiu de `trackLeadEvent` e
  virou `emitWebhookEvent({ type, subjectId, change? })`, chamado no ponto de cada funcionalidade depois do commit.
  O corpo completo é montado por um adaptador por assunto (`infra/subjects/`: lead, agendamento, proposta, contrato,
  resposta de formulário), só quando algum destino ouve o evento. Assunto novo = um adaptador + linhas no catálogo.
  A Jornada do lead segue como fonte só dos eventos `lead.*`.
- **D-10 (etapa 2) Teto de envios por destino.** No máximo 4 envios simultâneos por destino direto do servidor e 100
  na fila do processo; acima disso a entrega vai para as novas tentativas (Inngest, concorrência 5 por destino). Uma
  ação em massa não derruba o sistema do cliente. A fila é só limitador: a entrega já está gravada antes; se o servidor
  reiniciar com itens na fila, a limpeza diária marca como falha depois de 1 h (o usuário pode reenviar).
- **D-11 (etapa 2) Explícito em vez do `eventBus`.** O barramento interno publica só em alguns caminhos e depende de
  registro na subida do servidor. A chamada explícita fica visível no código de cada funcionalidade.
- **D-12 (etapa 2) Fora desta etapa.** Agendamento excluído (o registro some antes do corpo); formulário
  iniciado/abandonado.

### Dívida assumida (etapa 2)

- Propostas criadas fora dos comandos do Forge **não** emitem `proposal.created`: simulação (`forge/simulations.ts`),
  execução `send-proposal`, `nasa-command` e duplicação de modelo. Contratos estão cobertos pelo ponto central. O certo é esses caminhos usarem
  `createForgeProposalRecord`/`createForgeContractRecord`.
- Respostas criadas por execuções do funil (`open-form`, `send-form`), briefing do trafeGO e pelo passo "Preencher
  formulário pela conversa" não emitem `form.submitted`.

## 6. Modelo de dados

- `WebhookEndpoint`: `organizationId`, `name`, `url`, `secret`, `events String[]`, `trackingId?` (escopo),
  `isActive`, `disabledReason?`, `consecutiveFailures`, `createdById?`. Índice `(organizationId, isActive)`.
  `onDelete: Cascade` com a organização e com o funil.
- `WebhookDelivery`: `endpointId`, `organizationId`, `eventId`, `eventType`, `payload Json` (corpo opaco, nunca
  filtrado por dentro), `status` (`PENDING | SUCCEEDED | RETRYING | FAILED`), `attempts`, `responseStatus?`,
  `responseBody?`, `durationMs?`, `error?`, `nextRetryAt?`, `deliveredAt?`. Índices `(endpointId, createdAt)`,
  `(organizationId, createdAt)` e único `(endpointId, eventId)` (D-6). Retenção de 30 dias.

Volume esperado: uma entrega por evento por destino. Empresa com 500 leads/dia e 2 destinos ≈ 3 mil linhas/dia,
~90 mil no teto de 30 dias.

## 7. Inngest

- Função `webhook-delivery-retry`, evento `webhooks/delivery.retry`. Só roda quando a primeira tentativa falha.
  Seis `step.sleep` + seis `step.run` no pior caso. Concorrência 5 por destino.
- Execuções/dia: igual ao número de entregas que falham na primeira tentativa. Com destinos saudáveis, perto de zero.
- Retenção no cron `storage-daily-cleanup` (já roda 1x/dia).
- Depois do deploy: **Resync** no painel do Inngest.

## 8. Riscos

- Destino lento (10 s) segura uma conexão por evento em segundo plano; o teto é de 10 s.
- Payload carrega dados pessoais do lead para um sistema de fora escolhido pela empresa — é o propósito do App; só dono
  e admin cadastram por padrão.

## 9. Changelog

- 2026-12-08 — criada e implementada (etapa 1: Leads e Formulários). Na implementação: URL só https (RNF-3), D-6
  (evento repetido) e cadastro numa tela só, em vez dos 3 passos do mock (o teste fica na tela do destino).
- 2026-12-08 — etapa 2: Agenda, Forge e Formulários (RF-10 a RF-13), módulo `src/modules/webhooks/` (D-9 a D-12),
  correção do `form.submitted` repetido ao editar resposta (agora é `form.response_updated`).
- 2026-12-09 — MCP do ÓRBITA (RF-14).
- 2026-12-09 — Formulários: assinada pelo cliente, cancelada, publicado e despublicado (RF-12b). Correções da revisão:
  entrega não fica presa em "tentando de novo", recusa repetida pelo link não avisa de novo, deduplicação na virada da
  janela, venda emite `proposal.created`.
- 2026-12-09 — renumerada de 0175 para 0176 (a 0175 é do Forge). Eventos do Forge com aviso passam a sair do ponto
  central do Forge; novo `proposal.viewed`; contrato traz o lead direto.
- 2026-12-08 — cadastro e edição voltam a ter 3 passos em tela cheia (eventos, destino, revisão), no estilo do Stripe,
  em `/webhooks/new` e `/webhooks/[id]/edit`. Testado de ponta a ponta com um fluxo no n8n (teste e `lead.tag_added` real).
