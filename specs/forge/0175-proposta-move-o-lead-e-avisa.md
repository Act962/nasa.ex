---
id: 0175
titulo: A proposta move o lead e avisa a equipe e o cliente, por opção
dominio: forge
status: implementada
autor: João Gabriel (com Claude)
criada: 2026-12-08
atualizada: 2026-12-08
branch: feature/forge-avisos-proposta-spec-20261208
pr: 565
peso: completa
---

# 0175 — A proposta move o lead e avisa a equipe e o cliente, por opção

## 1. Contexto

A agenda já resolve "o que acontece quando o horário muda" (specs 0167 e 0168): a cada mudança, a agenda move o lead de coluna e avisa a equipe, com quem recebe, canais e texto escolhidos pela empresa. A proposta do Forge não tem nada parecido. Hoje:

1. **Aceite, recusa e assinatura só chegam ao funil por tag** (spec 0159: `proposalAcceptedTagId`, `proposalRejectedTagId` e `contractSignedTagId` em `ForgeSettings`). A empresa monta tudo o mais nos Gatilhos, a partir da tag.
2. **A equipe não é avisada.** Aceitar, recusar e assinar não chamam `createNotification` nem WhatsApp. O único sinal é o PostHog `contract_signed` (`api/forge/sign-contract/route.ts:75`).
3. **A linha do tempo do lead não mostra a proposta.** Nenhum código do Forge chama `recordLeadEvent`. Só a recusa vira anotação (`reject-proposal.ts:77`).
4. **"Cliente abriu a proposta" não é registrado.** `ProposalViewTracker` chama `forge.trackProposalView` (`app/router/forge/proposals.ts:360`), que só dá Space Points ao responsável. Não há data de abertura nem aviso.
5. **O cliente não recebe nada no WhatsApp** depois de aceitar, recusar ou assinar, a não ser que alguém monte uma automação por tag.

Na ÓRBITA HUB, o caso real é: proposta enviada → PROPOSTA ENVIADA; aceita → CONTRATO ENVIADO; assinada → ONBOARDING, com aviso ao Weydson pelo WhatsApp e boas-vindas ao cliente. Hoje isso exige uma automação com 30 blocos e "Decisão da IA".

## 2. Objetivo

Nas configurações do Forge, para cada acontecimento da proposta, a empresa escolhe, **tudo opcional e desligado por padrão**:

- para qual coluna o lead vai e qual tag ele recebe;
- se a equipe é avisada, quem recebe, por quais canais e com qual texto;
- se o cliente recebe uma mensagem no WhatsApp, com qual texto e, no número oficial, com qual template aprovado.

Os acontecimentos são: **proposta enviada**, **cliente abriu**, **cliente aceitou**, **cliente recusou** e **contrato assinado**. Todos também entram na linha do tempo do lead.

### Não-objetivos

- **Gatilhos novos nos Gatilhos Automáticos** ("Proposta aceita" etc.). Coluna e tag já disparam as automações (D-2 da 0159).
- **Status novos na proposta** (D-3 da 0159).
- **Cobrança automática de quem não respondeu** (follow-up no dia 3, 7, 15). Continua nos Gatilhos, a partir da coluna ou da tag.
- **Aviso por canal fora do WhatsApp para o cliente** (e-mail ao cliente).
- **Regras diferentes por funil ou por produto.** Uma configuração por empresa.
- **Corrigir os outros blocos de envio com link quebrado** (agenda, formulário, Linnker, curso). Tarefa separada; proposta e contrato foram corrigidos no PR #564.

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | Nova aba **"Automação"** no Comercial: à esquerda a jornada da proposta (enviada, aberta, aceita, recusada, assinada e Fechamento), cada passo com o resumo do que está ligado; à direita os cartões "No funil", "Aviso à equipe" e "Mensagem ao cliente" do passo escolhido. Tudo começa desligado. A engrenagem só tem um atalho para a aba. No topo, aviso de quantas propostas em aberto estão sem cliente. |
| RF-2 | **Funil:** em cada bloco, escolher um funil e uma coluna (opcional) e uma tag (opcional). O lead só muda de coluna se estiver nesse funil (mesma regra da agenda, 0167 RF-3). Mover usa `moveLeadToStage`, que dispara os gatilhos da coluna como no arraste. |
| RF-3 | **As 3 tags da 0159 passam para os blocos** aceita, recusada e assinada (migration copia os valores). O card "Fechamento" deixa de mostrar as tags; o modelo de contrato padrão continua lá. |
| RF-4 | **Aviso à equipe:** ligar/desligar; quem recebe (o **responsável da proposta**, por padrão, ou membros escolhidos); canais extras **WhatsApp** e **e-mail** além do sino e do push; texto (até 1.000 caracteres) com variáveis. Em branco, sai o texto padrão do acontecimento. |
| RF-5 | **Mensagem ao cliente** (em todos os passos): ligar/desligar; texto com variáveis; **template aprovado** opcional para o número oficial. Sai pelo número do funil do lead e fica na conversa dele no chat. |
| RF-6 | **Regra do envio ao cliente:** número não oficial → texto. Número oficial com janela de 24h aberta → texto. Janela fechada → template, se escolhido; sem template, não envia e grava na linha do tempo "Mensagem ao cliente não enviada: janela de 24h fechada". |
| RF-7 | **Variáveis** (iguais no aviso à equipe e na mensagem ao cliente): `{{lead}}`, `{{primeiro_nome}}`, `{{telefone}}`, `{{proposta}}` (título), `{{numero}}`, `{{valor}}`, `{{evento}}`, `{{motivo}}` (recusa), `{{responsavel}}`, `{{empresa}}`, `{{link_proposta}}` e `{{link_contrato}}` (aceita e assinada). Clicar numa variável a coloca no texto, como na agenda. Variável desconhecida fica como foi escrita. Nos parâmetros do template, cada um aceita texto fixo ou variável. |
| RF-8 | **Linha do tempo do lead:** os 5 acontecimentos viram `LeadJourneyEvent` (`proposal_sent`, `proposal_viewed`, `proposal_accepted`, `proposal_rejected`, `contract_signed`) com número e título da proposta, **mesmo com todos os blocos desligados**. |
| RF-9 | **Cliente abriu:** vale a **primeira** abertura pelo cliente (o que `ProposalViewTracker` já detecta, fora o dono e a pré-visualização). Grava `ForgeProposal.firstViewedAt`; aberturas seguintes não repetem nada. |
| RF-10 | **Enviada:** quando a proposta passa de RASCUNHO para ENVIADA pela primeira vez, no ponto central `updateForgeProposalRecord`. Voltar a ENVIADA não repete. |
| RF-11 | **Assinada:** só quando todos os signatários assinaram (como a tag hoje, CA-7 da 0159). |
| RF-12 | Proposta **sem lead**: nada de funil, linha do tempo ou mensagem ao cliente; o aviso à equipe ainda sai (sem link do lead). |
| RF-13 | **Passos do contrato**, num grupo próprio da aba: **Contrato gerado** (aceite da proposta, fluxo "Enviar contrato", Astro, criação à mão ou MCP), **Contrato assinado** (todos assinaram) e **Contrato cancelado** (alguém da equipe muda a situação para Cancelado). Valem para qualquer contrato com lead, venha de proposta ou não. |
| RF-14 | **Contrato ligado ao lead** (`ForgeContract.leadId`): preenchido pela proposta, pelo fluxo "Enviar contrato", pelo Astro ou pela escolha "Para quem é o contrato?" no formulário do contrato. Contratos antigos recebem o lead da proposta na migration. A aba avisa quantos contratos pendentes ou ativos estão sem cliente. |
| RF-15 | Onde o link do contrato já foi ao cliente (fluxo "Enviar contrato", Astro, ou aceite com a mensagem de "Cliente aceitou" ligada), a mensagem de "Contrato gerado" ao cliente não sai de novo. |
| RF-16 | **Números dos avisos** (engrenagem do Comercial): a empresa escolhe o número que manda os avisos à equipe e o que abre conversa com o cliente (o mesmo para os dois, ou um para cada). Vazio = número do funil do lead, como antes. Como o lead tem uma conversa só (`Conversation.leadId` é único), a mensagem ao cliente sai sempre pela conversa que ele já tem, mesmo que tenha mudado de funil; o número escolhido para o cliente só abre conversa com quem ainda não tem nenhuma. Número desconectado, desativado ou em modo In-Chat é ignorado. Colunas `ForgeSettings.teamNoticeTrackingId` e `clientNoticeTrackingId`. |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | Tudo roda **depois** de gravar, fora de transação, e falha nunca desfaz o aceite, a recusa nem a assinatura (Regra 18; mesmo padrão de `applyAgendaRules`). |
| RNF-2 | **Nenhuma função nem cron novo no Inngest** (S11). Os avisos rodam na própria requisição, em paralelo, como na agenda. |
| RNF-3 | Empresa que não configurar nada fica **exatamente como hoje**, salvo a linha do tempo (RF-8), que é só registro. |
| RNF-4 | Coluna, tag, funil e membros só valem se forem da mesma empresa; o servidor recusa ids de fora ao salvar e ignora membro que saiu ao enviar. |
| RNF-5 | Idempotência: clique duplo, reenvio do aceite ou nova abertura não geram segundo aviso. A marca é o próprio evento (`firstViewedAt`, status já enviado, contrato já criado, todos já assinados, recusa já anotada). |
| RNF-6 | Só dono, administrador ou moderador muda a configuração (mesma regra da 0168, RF-2). |

## 4. Critérios de aceite

- [ ] **CA-1** — Com "aceita → coluna CONTRATO ENVIADO" no funil TUDO EM ÓRBITA, quando o cliente aceita, o lead vai para CONTRATO ENVIADO e os gatilhos da coluna rodam.
- [ ] **CA-2** — Lead em outro funil: aceita, não muda de coluna, mas recebe a tag e o aviso sai.
- [ ] **CA-3** — Com aviso à equipe ligado só para o Weydson, por WhatsApp, quando o cliente assina, só o Weydson recebe, no sino e no WhatsApp.
- [ ] **CA-4** — Texto "{{lead}} {{evento}} a proposta {{numero}} de {{valor}}" vira "João aceitou a proposta 42 de R$ 1.500,00".
- [ ] **CA-5** — Texto em branco: sai o texto padrão.
- [ ] **CA-6** — Mensagem ao cliente ligada em "assinada", número oficial, janela fechada, com template: sai o template com os parâmetros preenchidos e aparece na conversa do lead.
- [ ] **CA-7** — O mesmo sem template: não envia e a linha do tempo mostra "janela de 24h fechada".
- [ ] **CA-8** — Número não oficial: sai o texto, sem olhar janela.
- [ ] **CA-9** — O cliente abre a proposta duas vezes: um aviso só, e `firstViewedAt` fica com a primeira.
- [ ] **CA-10** — O dono abre a proposta e a pré-visualização da lista abre a proposta: nenhum aviso.
- [ ] **CA-11** — Empresa sem nada configurado: aceite, recusa e assinatura iguais a hoje, mais os registros na linha do tempo.
- [ ] **CA-12** — Empresa que já tinha as 3 tags da 0159: depois da migration, as mesmas tags estão nos blocos e continuam sendo aplicadas.
- [ ] **CA-13** — Um id de coluna, tag ou membro de outra empresa enviado ao salvar é recusado.

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | Coluna ou tag configurada foi apagada | Campo fica vazio (`SetNull`); o resto do bloco segue. |
| CB-2 | Membro escolhido saiu da empresa | Ignorado no envio; ninguém sobrou → vai para o responsável da proposta. |
| CB-3 | Responsável da proposta é quem fez a mudança (enviou a proposta) | Não é avisado do próprio envio (mesma regra da agenda). |
| CB-4 | Lead sem telefone | Sem mensagem ao cliente; linha do tempo registra o motivo. |
| CB-5 | Membro com o mesmo telefone do lead | Não recebe o aviso por WhatsApp (proteção da 0168). |
| CB-6 | Sem Stars | Mensagem ao cliente e WhatsApp à equipe não saem; sino e e-mail saem. Fica no log. |
| CB-7 | Número do funil desconectado | WhatsApp falha sem travar; sino e e-mail saem. |
| CB-8 | Cliente recusa e depois aceita | Os dois blocos rodam, na ordem (0159 CB-6). |
| CB-9 | Template escolhido foi pausado ou apagado na Meta | O envio falha, grava na linha do tempo e não trava o aceite. |
| CB-10 | Proposta enviada antes desta spec e aberta depois | `firstViewedAt` nulo → a primeira abertura conta normalmente. |

## 6. Decisões de design

### D-1 — Uma tabela de regras por acontecimento, não 40 colunas

- **Escolha**: model `ForgeEventRule` com `organizationId`, `event` (enum `ForgeEvent`: SENT, VIEWED, ACCEPTED, REJECTED, SIGNED) e `@@unique([organizationId, event])`. No máximo 5 linhas por empresa. Campos tipados: `trackingId`, `statusId`, `tagId` (FKs com `SetNull`), `notifyTeam`, `notifyByWhatsApp`, `notifyByEmail`, `recipientUserIds String[]`, `teamMessage`, `notifyLead`, `leadMessage`.
- **Por que tabela (S4)**: cada acontecimento tem o mesmo conjunto de 12 campos; em `ForgeSettings` seriam ~60 colunas quase iguais. A regra é lida sozinha, por empresa e acontecimento.
- **Único Json**: `leadTemplate` — o template escolhido no formato `WorkflowTemplateContent` que o FlowAstro já usa (nome, idioma, parâmetros). É configuração opaca, nunca filtrada nem somada.
- **`recipientUserIds String[]`** em vez de tabela de ligação: lista curta, validada como membro ao salvar e filtrada ao enviar (CB-2). Uma tabela a mais por uma lista de até 10 ids não se paga.
- **Descartado**: colunas em `ForgeSettings` (largura e repetição) e um Json com tudo (coluna e tag são FKs; S3 proíbe).

### D-2 — Reaproveitar o aviso da agenda, extraído para um lugar comum

- **Escolha**: o aviso à equipe da agenda (`notifyTeam` em `agenda-rules.ts`: sino, push, WhatsApp com a proteção do telefone do lead, e-mail) vira uma função comum, usada pela agenda e pelo Forge. Junto com ela, `renderNoticeMessage` vira um renderizador genérico de `{{variáveis}}`.
- **Por que agora**: é o segundo caso igual (S5). Copiar seriam ~100 linhas.
- **Risco**: mexer na agenda, que acabou de entrar em produção. Mitigação: a agenda só troca a chamada; o teste manual da agenda entra no plano.

### D-3 — Mensagem ao cliente pelo caminho do FlowAstro

- **Escolha**: usar o envio que os fluxos já usam: provider do funil do lead, conferência da janela de 24h, `sendTemplateToLead` para template e `ensureLeadConversation` para a mensagem aparecer no chat. Cobra Stars como qualquer envio.
- **Descartado**: enviar sem gravar na conversa (o vendedor não veria o que o cliente recebeu).

### D-4 — "Abriu" pela primeira abertura, com data na proposta

- **Escolha**: coluna `ForgeProposal.firstViewedAt`, gravada com `updateMany where firstViewedAt is null` (só um ganha, sem corrida). O gancho é o `trackProposalView` que já existe.
- **Descartado**: mudar o status para VISUALIZADA (D-3 da 0159: ~28 arquivos filtram por status) e registrar toda abertura (avisaria a cada F5).
- **Atenção**: `trackProposalView` é público e aceita qualquer token. Com `firstViewedAt`, repetir a chamada não gera novo aviso; os Space Points repetidos já existem hoje e ficam fora (dívida a registrar no PR).

### D-5 — Mensagem ao cliente em todos os passos (revista)

- **Escolha original**: o bloco do cliente só existia em aceita, recusada e assinada.
- **Revisão (2026-12-08)**: o time pediu o mesmo controle para cliente e equipe em todo passo. A mensagem ao cliente passa a existir também em "enviada" e "aberta", desligada por padrão.
- **Risco aceito**: em "enviada", quem já manda o link pelo "Enviar ao cliente" faria o cliente receber duas vezes; a dica do passo avisa para deixar desligado nesse caso.

### D-6 — Lead obrigatório para enviar, não para criar

- **Problema**: 32 de 39 propostas da ÓRBITA HUB estavam sem lead, e sem lead nada desta spec roda (exceto o aviso à equipe).
- **Escolha**: o formulário de Propostas ganha o campo "Cliente" (mesma busca dos Orçamentos). O rascunho pode ficar sem cliente (há propostas de cálculo interno); `updateForgeProposalRecord` recusa o primeiro envio (`ENVIADA`) sem lead, venha da tela, do MCP ou dos Orçamentos. O cartão da proposta sem cliente mostra o aviso.

### D-7 — Contrato guarda o lead; avisos do contrato pelas mesmas regras

- **Problema**: o contrato só guardava uma cópia dos dados digitados (assinantes e `clientData`); o caminho até o lead passava pela proposta. Contrato feito à mão ou pelo fluxo "Enviar contrato" não tinha lead, então a assinatura não disparava aviso nem acordava os fluxos que esperam `contract-signed`.
- **Escolha**: coluna `ForgeContract.leadId` (relação opcional, `onDelete: SetNull`, com índice), e não uma tabela nova. Os passos do contrato são valores novos do enum `ForgeEvent` e usam a mesma `ForgeEventRule`. O motor monta um "assunto" (proposta, contrato ou os dois) e aplica a mesma regra; `applyContractEvent` fica ao lado de `applyProposalEvent`.
- **Aba simplificada**: cada bloco virou uma linha com chave (o conteúdo só aparece ligado); quem recebe virou chips de pessoa; canais viraram botões; variáveis foram para "Inserir dado"; a mensagem ao cliente mostra prévia com dados de exemplo.

## 7. Impacto

- [x] Schema / migration: model `ForgeEventRule` + enum `ForgeEvent` (com `CONTRACT_CREATED` e `CONTRACT_CANCELED`); colunas `ForgeProposal.firstViewedAt`, `ForgeProposal.firstSentAt` e `ForgeContract.leadId`; migration copia as 3 tags de `ForgeSettings` para as regras. **Remoção das 3 colunas antigas em migration separada**, depois do deploy que para de lê-las (S9).
- [x] Procedures oRPC: `forge.eventRules.list` e `forge.eventRules.save` (gestores); ganchos em `updateForgeProposalRecord`, `trackProposalView`, `acceptProposal`, `rejectProposal` e `api/forge/sign-contract`.
- [ ] Automações (Inngest): nada novo (RNF-2). `proposal-accepted`, `proposal-rejected` e `contract-signed` continuam saindo para quem espera.
- [ ] Env vars: nenhuma.
- [x] Tela: seção nova nas configurações do Forge, com âncoras do Astro (regra 21) e guia "configurar avisos da proposta".
- [x] Documentação: `docs/whatsapp-oficial-overview.md` (regra 14, pelo envio de template ao cliente).

## 8. Plano de testes

| Critério | Tipo | Como verificar |
| --- | --- | --- |
| CA-1, CA-2 | manual | aceitar propostas de leads em TUDO EM ÓRBITA e em outro funil |
| CA-3..CA-5 | manual | aviso ao Weydson por WhatsApp (com a janela aberta pelo fluxo da equipe) |
| CA-6..CA-8 | manual | número oficial com e sem janela; número não oficial |
| CA-9, CA-10 | manual | abrir a proposta como cliente (aba anônima), como dono e pela lista |
| CA-11, CA-12 | manual | empresa sem configuração; banco local com as tags da 0159 antes da migration |
| CA-13 | manual | chamada direta ao `save` com ids de outra empresa |
| Agenda (D-2) | manual | repetir CA-1 a CA-3 da 0168 depois da extração |

Não há runner de testes instalado (regra 20): plano manual, registrado em "Dívida assumida".

## 9. Riscos e rollback

- **Envio ao cliente custa Stars e pode incomodar**: desligado por padrão; texto padrão curto.
- **Template pausado na Meta**: falha registrada na linha do tempo (CB-9).
- **Extração do aviso da agenda (D-2)**: risco de regressão em produção; teste manual da agenda no plano.
- **Rollback**: reverter o PR. A migration só adiciona (tabela, enum, coluna); as 3 colunas de tag continuam até a migration de remoção.

## 10. Changelog da spec

| Data | Autor | Mudança |
| --- | --- | --- |
| 2026-12-08 | João Gabriel (com Claude) | Criada a partir da conversa sobre integrar lead, proposta, avisos e automações |
| 2026-12-08 | João Gabriel (com Claude) | Implementada. Ajustes no caminho: a assinatura passou a marcar o contrato como ATIVO com `updateMany where status != ATIVO`, para duas assinaturas ao mesmo tempo não dispararem dois avisos (RNF-5); o modelo de contrato padrão continua no card "Fechamento"; o aviso à equipe sem lead usa o número do funil escolhido na regra, e sem funil sai só no sino e no e-mail. |
| 2026-12-08 | João Gabriel (com Claude) | Configuração saiu da engrenagem para a aba "Automação" (RF-1); mensagem ao cliente em todos os passos (D-5 revista); lead obrigatório para enviar e campo "Cliente" no formulário de Propostas (D-6). |
| 2026-12-08 | João Gabriel (com Claude) | Passos do contrato (gerado, assinado, cancelado) e contrato ligado ao lead (RF-13 a RF-15, D-7); aba Automação simplificada; escolha do cliente em cartão com conversas recentes e cadastro rápido. |
| 2026-12-08 | João Gabriel (com Claude) | Números dos avisos (RF-16): número da equipe e do cliente escolhidos na engrenagem, com a conversa do cliente como preferência. Ícones de canal saíram do menu da aba Automação. |
