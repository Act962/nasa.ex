---
id: 0160
titulo: Chat de atendimento unificado entre empresas
dominio: tracking-chat
status: aprovada
autor: João Gabriel (com Claude)
criada: 2026-12-03
atualizada: 2026-12-03
branch: claude/unified-multi-org-support-8b79b7
pr:
peso: completa
---

# 0160 — Chat de atendimento unificado entre empresas

## 1. Contexto

Quem acompanha o atendimento de várias empresas (agência, gestor de rede de lojas) precisa trocar a
empresa ativa, abrir o chat e escolher o funil, uma empresa por vez, para ver se alguém está sem
resposta. Não existe uma visão única.

Estado do código (levantado em 2026-12-03):

- A lista de conversas (`conversation.list`) filtra por **funil** (`trackingId`), não por empresa. A
  empresa aparece só de forma indireta: o seletor de funil usa `tracking.list`, que filtra pela empresa
  ativa e por `TrackingParticipant`.
- `Conversation` e `Lead` não têm `organizationId`; a empresa vem de `conversation.tracking.organizationId`.
- Abrir a conversa (`conversation.get`) já confere a empresa **da conversa** via `canAccessTracking`,
  sem depender da empresa ativa.
- 9 ações de mensagem (`message.list`, `markRead`, `edit`, `delete`, `forward`, `export`,
  `customerWindow`, `syncFromUazapi`, `conversation.getInChatStatus`) e várias de lead, tags, figurinhas
  e templates usam `requireOrgMiddleware` + `context.org.id`, isto é, **só funcionam para a empresa
  ativa**. São elas que impedem a visão unificada.
- **Falhas de acesso existentes** (confirmadas):
  - `conversation.list` usa só `requiredAuthMiddleware`: qualquer usuário logado com o id de um funil
    lê as conversas dele, de qualquer empresa.
  - `message.create` e todas as variantes `create*` (áudio, imagem, vídeo, arquivo, figurinha,
    contato, localização, botões, template) não conferem se a pessoa é membro da empresa da conversa:
    dá para enviar mensagem pelo WhatsApp de outra empresa.
- Tempo real: canais Pusher públicos com o id do funil (`conversation:new`, `message:new`,
  `lead:updated`) e o id da conversa. Parte dos handlers usa `pusherClient.bind` **global**, que recebe
  eventos de todos os canais assinados.
- Padrão pronto para "todas as empresas": `resolveInsightsOrganizationIds`
  (`src/app/router/insights/resolve-insights-organizations.ts`).

## 2. Objetivo

Quem é membro de 2 ou mais empresas pode ver e responder, numa única lista do chat, as conversas de
todos os funis a que tem acesso em todas essas empresas, sabendo de qual empresa é cada contato.

### Não-objetivos

- Tabela, coluna ou migration nova. A empresa da conversa vem pelo funil.
- Painéis da lateral do lead que dependem da empresa ativa (Forge, NBox, Pagamentos, Agenda,
  lembretes, reunião) funcionando para conversa de outra empresa. Na etapa 2 eles mostram
  "Abrir na empresa X".
- Kanban, Insights ou qualquer tela fora do chat de atendimento.
- Restringir a visão a um usuário ou grupo específico: vale para todo membro de 2+ empresas, com as
  permissões que ele já tem em cada uma.
- Trocar os canais Pusher públicos por privados (problema anterior, tarefa separada).
- Corrigir `tracking.listAllTrackings`, que devolve `whatsappInstance.apiKey` ao navegador (tarefa
  separada).

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | O seletor de funil do chat ganha a opção **"Todas as empresas"**, exibida só para quem é membro de 2+ empresas. |
| RF-1b | O seletor também ganha **"Todos os funis"**, exibida para quem participa de 2+ funis da empresa ativa: junta os funis da empresa ativa que entrariam na visão unificada (mesmas regras do RF-2). O selo mostra só o funil. Valem as mesmas restrições de filtros e ações do modo unificado (RF-4). Trocar de empresa mantém "Todos os funis", agora da nova empresa. |
| RF-1c | Em "Todas as empresas", o seletor mostra as empresas da visão, com logo e caixinha, logo abaixo da opção. Desmarcar uma empresa tira os funis dela da lista, dos contadores de "sem resposta" e do tempo real. A escolha fica salva no navegador, separada por pessoa (guarda as desmarcadas, então empresa nova entra marcada; "Limpar filtros" marca todas de novo). Pelo menos uma empresa fica marcada. Os funis de cada empresa não aparecem no seletor. |
| RF-2 | Em "Todas as empresas", a lista traz conversas dos funis não arquivados em que a pessoa é participante, das empresas de que é membro **e** onde tem permissão "Ver" do app Chat. |
| RF-3 | Cada conversa da lista mostra um selo com o nome (e o logo, se houver) da empresa; abaixo do nome do lead, o nome do funil. |
| RF-4 | Na visão unificada valem os filtros que não dependem de uma empresa: busca, estado do atendimento (`statusFlow`), canal, favoritos, arquivados, responsável, temperatura e ordenação. Etapa e tags ficam ocultos. |
| RF-5 | Ler, marcar como lida, responder (todos os tipos), editar, apagar, encaminhar, exportar, conferir a janela de 24h, sincronizar, favoritar, arquivar, mexer nas tags do lead, responder a conferência de agendamento e usar templates de WhatsApp funcionam para conversa de qualquer empresa de que a pessoa é membro, sem trocar a empresa ativa. |
| RF-6 | Conversas novas e mensagens novas de qualquer funil da visão unificada aparecem em tempo real. |
| RF-7 | Na lateral do lead de uma conversa de outra empresa, os painéis que dependem da empresa ativa são trocados por um aviso com o nome da empresa e o botão "Trocar para esta empresa", que troca a empresa ativa e mantém a mesma conversa aberta. |
| RF-8 | O contador de "sem resposta" da visão unificada soma todas as empresas da visão. |
| RF-9 | Toda procedure de conversa ou mensagem que recebe `conversationId`, `trackingId` ou `leadId` confere se a pessoa é membro da empresa dona do registro; de fora, responde NOT_FOUND. |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | A primeira página da lista unificada (30 itens) responde em menos de 1 s no p95 para um usuário com até 50 funis. |
| RNF-2 | Nada em memória do processo: a visão funciona igual com 2 instâncias do container. |
| RNF-3 | Nenhuma função ou cron novo no Inngest. |

## 4. Critérios de aceite

- [ ] **CA-1** — Dado um usuário de 1 empresa, quando abre o chat, então a opção "Todas as empresas" não aparece.
- [ ] **CA-2** — Dado um usuário membro das empresas A e B e participante de um funil em cada, quando escolhe "Todas as empresas", então vê as conversas dos dois funis na mesma lista, ordenadas por última mensagem, cada uma com o selo da empresa certa.
- [ ] **CA-3** — Dado um funil da empresa B em que o usuário **não** é participante, então as conversas dele não aparecem na visão unificada.
- [ ] **CA-4** — Dado que o usuário não tem "Ver" no Chat da empresa B, então nenhuma conversa de B aparece na visão unificada.
- [ ] **CA-5** — Com a empresa ativa A, quando o usuário abre uma conversa de B pela visão unificada, então as mensagens carregam, a conversa é marcada como lida e uma resposta de texto, imagem e áudio sai pelo número de B.
- [ ] **CA-6** — Dado um usuário que não é membro da empresa C, quando chama `conversation.list` com um funil de C, então recebe NOT_FOUND (falha corrigida).
- [ ] **CA-7** — Dado um usuário que não é membro da empresa C, quando chama `message.create` (ou qualquer `create*`) numa conversa de C, então recebe NOT_FOUND e nada é enviado.
- [ ] **CA-8** — Com a visão unificada aberta, quando chega mensagem num funil da empresa B, então a conversa sobe na lista sem recarregar.
- [ ] **CA-9** — Num número oficial de B, com a empresa ativa A, a lista de templates mostra os templates de B, e o envio do template funciona.
- [ ] **CA-10** — Na lateral de uma conversa de B (empresa ativa A), os painéis Forge, NBox, Pagamentos, Agenda e lembretes mostram "Abrir na empresa B"; o botão troca a empresa ativa e abre a mesma conversa.
- [ ] **CA-11** — A visão por funil (sem "Todas as empresas") continua igual ao comportamento atual.

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | Usuário sai de uma empresa com a visão aberta | Na próxima página ou atualização, as conversas dela somem; ações nelas dão NOT_FOUND. |
| CB-2 | `TrackingParticipant` sobrou de quem não é mais membro da empresa | Não entra: o filtro exige membro **e** participante. |
| CB-3 | Mesmo telefone é lead em duas empresas | Duas linhas, cada uma com o selo da sua empresa. Esperado. |
| CB-4 | Empresa sem logo | Selo com as iniciais do nome. |
| CB-5 | Funil arquivado | Não entra, igual a `tracking.list`. |
| CB-6 | Usuário troca a empresa ativa com a visão unificada aberta | A visão continua unificada; só a lateral do lead reavalia quais painéis mostrar. |
| CB-7 | A empresa ativa não tem "Ver" no Chat, mas outras têm | O `requireAppView("nasachat")` do layout continua olhando a empresa ativa e bloqueia a página. Aceito nesta etapa: a pessoa troca para uma empresa com Chat. |
| CB-8 | Usuário com muitos funis (ex.: 80) | Lista em uma consulta com `trackingId IN (...)`; tempo real assina um canal por funil. Medir RNF-1; se passar, ver D-4. |
| CB-9 | Filtro de etapa ou tag salvo no `localStorage` ao entrar na visão unificada | Ignorado na visão unificada; volta ao escolher um funil. |
| CB-10 | Link direto `/tracking-chat/<id>` de conversa de outra empresa | Abre normalmente (hoje quebra em `message.list`). |
| CB-11 | Evento Pusher de um funil que não está na visão (assinatura antiga) | Handler descarta pelo `trackingId`. |
| CB-12 | Ordenação "aguardando resposta" (faixas) com conversas de várias empresas | Mesma regra de faixas e cursor de hoje, aplicada ao conjunto. |
| CB-13 | Figurinhas: empresa ativa A, conversa de B | Mostra a biblioteca de figurinhas da empresa ativa (A). A figurinha sai por URL, então o envio pela conversa de B funciona; mudar a biblioteca exigiria mudar também onde a figurinha nova é salva (ver D-7). |

## 6. Decisões de design

### D-1 — Sem tabela nova; a empresa vem pelo funil

- **Escolha**: filtrar `Conversation` por `trackingId IN (<funis permitidos>)`, com os funis resolvidos no servidor (empresas de que é membro com Chat "Ver" → funis não arquivados em que é participante).
- **Alternativas descartadas**: `organizationId` em `Conversation` (desnormalização com migration e backfill sem ganho, já que o funil carrega a empresa); tabela de "caixa unificada" (duplica o que já existe).
- **Consequência**: índice existente `@@index([trackingId])` atende; se RNF-1 falhar, avaliar índice composto `(trackingId, lastMessageAt)`.

### D-2 — Mesma procedure de lista, não uma nova

- **Escolha**: `conversation.list` aceita `trackingId` **ou** `allOrganizations: true`. A consulta passa a trabalhar com uma lista de funis; filtros de etapa e tags são recusados no modo unificado.
- **Alternativas descartadas**: `conversation.listUnified` separada (copiaria ~300 linhas de filtros, ordenação e cursor).
- **Consequência**: a correção de acesso da lista (CA-6) e o modo unificado mexem no mesmo arquivo; fazer a correção primeiro (etapa 0).

### D-3 — Acesso pela empresa do registro, não pela empresa ativa

- **Escolha**: consultas únicas em `src/features/tracking-chat/server/conversation-access.ts` (`isConversationMember`, `isTrackingMember`, `isLeadMember`, `isOrganizationMember`) e middlewares em `src/app/middlewares/chat-access.ts` (`requireConversationMemberMiddleware`, `requireTrackingMemberMiddleware`, `requireLeadMemberMiddleware`), que conferem `Member` na empresa do funil. As procedures da lista do RF-5 trocam `context.org.id` por eles. Tags do lead seguem a regra que `leads.addTags` já usava: participante do funil.
- **Alternativas descartadas**: mandar `organizationId` do navegador (mais um campo para validar em toda chamada); trocar a empresa ativa ao abrir cada conversa (quebra a visão unificada e as outras abas abertas).
- **Consequência**: as ações conferem **membro**, como `conversation.get` hoje — não conferem participante, para não tirar acesso de admins que não são participantes do funil. A lista confere participante, como `tracking.list` hoje.

### D-4 — Tempo real: um canal por funil, filtrando no cliente

- **Escolha**: na visão unificada o cliente assina o canal de cada funil da lista (os mesmos eventos de hoje). Handlers com `bind` global passam a descartar eventos de funis fora da visão atual.
- **Alternativas descartadas**: canal por usuário com envio do servidor para cada membro (exige mexer em ~6 emissores — webhooks de WhatsApp, Instagram, Facebook, campanhas, In-Chat — e multiplica eventos Pusher pelo número de membros).
- **Consequência**: número de canais assinados cresce com os funis do usuário. Se CB-8 virar problema real, reabrir esta decisão.

### D-5 — Painéis da lateral que dependem da empresa ativa ficam de fora

- **Escolha**: para conversa de outra empresa, Forge, NBox, Pagamentos, Agenda, lembretes e reunião mostram "Abrir na empresa X".
- **Alternativas descartadas**: adaptar todos os painéis agora (dezenas de procedures de outros domínios; escopo dobraria).
- **Consequência**: a visão unificada serve para **atender**; operações de venda continuam na empresa.

### D-7 — Continuam presos à empresa ativa (decidido na etapa 1)

- **Figurinhas** (`stickers.*`): biblioteca da empresa ativa; ver CB-13.
- **Ligar/desligar In-Chat manual** (`integrations.toggleInChatManual`): confere o papel (admin) na empresa ativa. Ação de configuração do número, não de atendimento. O botão fica só na página de configurações do funil (`chat-settings.tsx`), não no chat, então a visão unificada não o alcança.
- **Canal de e-mail** (`trackingChatEmail.*`): usa a conta Gmail da empresa ativa. Fica para depois da etapa 2, se houver uso.
- **Catálogo de tags** (`tags.listTags`): lista as tags da empresa ativa; usado nos filtros (ocultos na visão unificada) e no seletor de tags da lateral (coberto pela D-5).
- **Nova conversa** (`leads.listLeadByWhats`, `conversation.startByPhone` etc.): começa sempre na empresa ativa. Esperado.

### D-6 — Sem feature flag

- **Escolha**: a opção só aparece para membros de 2+ empresas e a visão por funil não muda (CA-11). As etapas 0 e 1 são correções de acesso, que não fazem sentido desligar.
- **Consequência**: rollback é reverter o PR da etapa 2.

## 7. Impacto

- [ ] Schema / migration — **não**
- [x] Procedures oRPC (contrato de entrada/saída) — `conversation.list` ganha `allOrganizations`; resposta ganha `organization { id, name, logo }` e `tracking { name }` por item.
- [x] Realtime (Pusher / event-bus) — assinatura de N canais e filtro nos handlers globais.
- [ ] Automações (Inngest) — **não**
- [ ] Env vars novas — **não**
- [ ] Breaking change para clientes existentes — não; campos novos são opcionais.
- [ ] Documentação obrigatória — não toca WhatsApp Oficial (item 14) nem Kanban (item 16).

### Etapas (um PR cada)

| Etapa | O que | Procedures |
| --- | --- | --- |
| 0 ✅ | Fechar falhas de acesso (CA-6, CA-7). Middlewares `requireTrackingMemberMiddleware` e `requireConversationMemberMiddleware` (`src/app/middlewares/chat-access.ts`) | `conversation.list`, `message.create`, `createAudio`, `createWithFile`, `createWithImage`, `createWithVideo`, `createWithSticker`, `createContact`, `createLocation`, `createWithButtons`, `createTemplate` |
| 1 ✅ | Ações pela empresa da conversa (RF-5, CA-5, CA-9) | `message.list`, `markRead`, `edit`, `delete`, `forward`, `export`, `customerWindow`, `syncFromUazapi`, `conversation.getInChatStatus`, `conversation.answerAppointmentCheck`, `leads.toggleFavorite`, `leads.setArchived`, `integrations.listWhatsAppTemplates`. Brechas fechadas no caminho: `leads.removeTags` (não conferia nada; agora exige participante, como `addTags`) e `tags.getTagByLead` (não conferia nada; agora exige membro). `leads.addTags` já funcionava entre empresas. Fora: ver D-7 |
| 2 ✅ | Visão unificada (RF-1 a RF-4, RF-6 a RF-8) | `conversation.unifiedScope` (nova: funis e empresas da visão), `conversation.list` e `unansweredCounts` com `allOrganizations` ou `allTrackings` (RF-1b, funis da empresa ativa da sessão), `conversation.get` traz o nome da empresa. UI: opção "Todas as empresas" no seletor (valor `all-organizations`), selo da empresa e do funil no `LeadBox`, um canal Pusher por funil da visão, aviso `OtherOrganizationNotice` na lateral. `unansweredTotal` (sino do menu) segue na empresa ativa |

## 8. Plano de testes

Não há runner de testes no projeto (CLAUDE.md, regra 20). Verificação manual com dois usuários e três empresas no banco local:

| Critério | Tipo | Como verificar |
| --- | --- | --- |
| CA-1, CA-2, CA-3, CA-4 | manual | Usuários semeados com combinações de membro/participante/permissão; conferir a lista. |
| CA-5, CA-9, CB-13 | manual | Empresa ativa A, conversa de B: ler, responder (texto, imagem, áudio, template, figurinha), editar, apagar, favoritar, tags. |
| CA-6, CA-7 | manual (curl) | Chamar `/api/rpc` com sessão de um usuário de fora e ids de outra empresa; esperar NOT_FOUND. |
| CA-8 | manual | Mandar mensagem para o número de B com a visão aberta. |
| CA-10, CA-11 | manual | Conferir a lateral e o modo por funil. |
| RNF-1 | manual | `EXPLAIN ANALYZE` da consulta com 50 funis no banco clone. |

## 9. Riscos e rollback

- **Deixar escapar uma procedure** na etapa 1: a ação falha para conversa de outra empresa (erro visível, não vazamento). Mitigação: grep por `context.org` em todo arquivo chamado pelo chat antes de fechar a etapa.
- **Errar o helper de acesso** abriria brecha entre empresas. Mitigação: um único helper, CA-6/CA-7 conferidos com usuário de fora.
- **Etapa 0 pode bloquear alguém que usava a brecha sem saber** (ex.: integração interna chamando `conversation.list` sem ser membro). Conferir nos logs antes do deploy.
- **Volume de canais Pusher** para usuário com muitos funis (D-4).
- Rollback: reverter o PR da etapa. Não há migration.

## 10. Changelog da spec

| Data | Autor | Mudança |
| --- | --- | --- |
| 2026-12-03 | João Gabriel (com Claude) | Criada. Decisão do dev: vale para todo membro de 2+ empresas. |
| 2026-12-03 | João Gabriel (com Claude) | Aprovada; etapa 0 implementada: checagem de membro da empresa do funil em `conversation.list` e nos 10 `message.create*`. |
| 2026-12-03 | João Gabriel (com Claude) | Etapa 1 implementada no mesmo PR da etapa 0. Figurinhas ficam na empresa ativa (CB-13 revisto); D-7 lista o que segue preso à empresa ativa. |
| 2026-12-03 | João Gabriel (com Claude) | Etapa 2 implementada no mesmo PR. Na visão unificada somem: filtros de etapa e tag, canal de e-mail, configurações, "Adicionar conversa" e escolha de número. D-7 corrigido: o In-Chat manual só existe na página de configurações. |
| 2026-12-03 | João Gabriel (com Claude) | RF-1b: opção "Todos os funis" (valor `all-trackings`), pedida pelo dev no mesmo PR. |
| 2026-12-03 | João Gabriel (com Claude) | Revisão: rodapé (instância e provedor do WhatsApp) passa a valer pela empresa do funil, sem isso não dava para responder pela visão unificada (RF-5); tempo real de tags e som por funil nas visões de vários funis; RF-7 com o texto do botão. Pendente em PR separado: ações da conversa conferem só membro da empresa, não a permissão "Ver" do Chat nem a participação no funil. |
| 2026-12-04 | João Gabriel (com Claude) | RF-1c: escolher as empresas da visão "Todas as empresas" no próprio seletor (variação A, escolhida pelo dev para não aumentar o topo da lateral). Entrada nova `excludedOrganizationIds` em `conversation.list` e `unansweredCounts`. |
