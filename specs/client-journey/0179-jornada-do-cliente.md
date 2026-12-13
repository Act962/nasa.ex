---
id: 0179
titulo: Jornada do cliente — do contrato assinado à renovação, com checklist no grupo e cobrança automática
dominio: client-journey
status: em-revisao
autor: Weydson (com Claude)
criada: 2026-12-10
atualizada: 2026-12-13
branch: claude/trusting-curie-vin9jf
pr:
peso: completa
---

# 0179 — Jornada do cliente

## 1. Contexto

A ÓRBITA HUB perde prazo com cliente: esquece de mandar mensagem no grupo, de pedir um material, de entregar o que ficou para ontem. Hoje o gestor (Weydson) precisa perguntar a cada pessoa se deu certo e mandar mensagem grupo por grupo.

O processo comercial já está quase todo no Órbita:

| Etapa | Hoje |
| --- | --- |
| 1. Atração e primeiro contato | FlowAstro no número TUDO EM ÓRBITA (pronto) |
| 2. Qualificação e agendamento | 3 perguntas + Agenda do Weydson (pronto) |
| 3. Diagnóstico e proposta | Forge: proposta, "Aprovado" pela equipe (spec 0162) e avisos por acontecimento (spec 0175) |
| 4. Contrato | Forge: assinatura; o grupo do WhatsApp com o cliente é criado por um fluxo **no n8n** ("ÓRBITA → Grupo do WhatsApp ao assinar contrato"), que o Órbita não enxerga |
| 5. Onboarding | Formulário "Entrada do Cliente — Implantação Órbita" mandado à mão |
| 6. Implantação técnica | Quadro "Implantação de Clientes" no Workspace, card e checklist montados à mão |
| 7. Auditoria de 15 e 30 dias | Lembrada de cabeça |
| 8. Operação recorrente | Quadro "Operação de Clientes", à mão |
| 9. Satisfação e renovação | Não existe |

O que falta não é mais uma tela de cadastro: é **o sistema cobrar sozinho** e **avisar o gestor só na exceção**. O layout foi aprovado pelo Weydson em 2026-12-10 (três versões, a última com as respostas dele).

Tudo o que esta spec cria é **produto**: qualquer empresa do Órbita pode usar. A ÓRBITA HUB é a primeira.

## 2. Objetivo

Depois que o contrato é assinado, o Órbita conduz o cliente pelas etapas 4 a 9 sozinho: cria o grupo, manda o formulário, monta o checklist de implantação, cobra a equipe e o cliente nos prazos, marca as reuniões de 15 e 30 dias, mantém a rotina e chama a renovação. O gestor recebe um resumo diário com as exceções.

### Não-objetivos

- Mexer nas etapas 1 e 2 (FlowAstro e agenda já resolvem).
- IA que responde ao cliente sozinha. A IA escreve cobranças à equipe e resumos ao cliente; não conversa.
- Ler o grupo do cliente para criar card a partir do pedido dele. Fica para uma spec própria, porque exige ligar a leitura de mensagens de grupo no número (hoje desligada em todos) e tem cuidado de privacidade.
- Marcar item como feito pela resposta da equipe no WhatsApp ("feito o vídeo"). Mesmo motivo: precisa ler o grupo. Spec própria depois desta.
- Grupo pelo número oficial (a API da Meta não cria nem manda para grupo).

## 3. Entrega em fases

Cada fase é um PR, nesta ordem. Uma fase só começa com a anterior em produção.

| Fase | O que entrega | Etapas |
| --- | --- | --- |
| **F1** | Checklist do card no grupo do WhatsApp: botão no card, envio diário por quadro, bloco nas automações do Workspace, cobrança nominal pela IA | 6 (base) |
| F2 | Grupo do cliente registrado no Órbita: o n8n cria o grupo e avisa; o contrato mostra o grupo e a falha avisa o gestor | 4 |
| F3 | Formulário de entrada no grupo, lembretes e aviso de preenchido. O card de implantação vem da spec 0180 ("Gerar tarefas" do formulário) | 5, 6 |
| F4 | Cobrança em degraus da equipe + resumo diário do gestor | todas |
| F5 | Reuniões de 15 e 30 dias pela Agenda do Weydson | 7 |
| F6 | Operação recorrente: card mensal, relatório semanal, datas comemorativas | 8 |
| F7 | Pesquisa de satisfação, renovação e reativação | 9 |

As seções 4 a 9 detalham a **F1**. As fases seguintes ganham requisitos detalhados nesta mesma spec antes do código de cada uma (atualizar o changelog).

## 4. Requisitos — F1: checklist do card no grupo

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | Nas configurações do quadro, aba **WhatsApp**: número (só não oficial, só funis de que a pessoa participa), grupo padrão, público do grupo (**equipe** ou **cliente**), IA ligada ou não, e o envio diário (hora cheia, dias da semana, recorte: "atrasados ou vencendo em até N dias" ou "qualquer pendência"). |
| RF-2 | No card, abaixo do checklist: o grupo usado (o padrão do quadro ou um só daquele card), a prévia da mensagem e o botão **Enviar checklist no grupo**. Mostra quando e por onde foi o último envio. |
| RF-3 | Bloco **Checklist no grupo (WhatsApp)** nas automações do Workspace: grupo do card ou um grupo escolhido, público herdado ou fixo, IA ligada ou não. |
| RF-4 | Mensagem ao **grupo da equipe**: título do card, itens com ✅ / ⬜ / ⚠️, responsável e prazo de cada um, "Progresso: X de Y". Em seguida, uma segunda mensagem cobrando pelo nome cada responsável com item atrasado ou vencendo, com menção (@) quando a pessoa tem telefone no perfil e nome em negrito quando não tem. |
| RF-5 | Mensagem ao **grupo do cliente**: só andamento (feito / em produção) e previsão de entrega. Nunca nomes da equipe, prazos internos ou a palavra "atraso". O texto da IA para o cliente não recebe os nomes da equipe no pedido. |
| RF-6 | Sem IA, com IA desligada ou se ela falhar, sai um texto padrão no lugar; o envio não deixa de acontecer. |
| RF-7 | Cada mensagem cobra a regra de Stars `message_send` e o texto da IA cobra `ai_text_generated`, como o resto da plataforma. Sem saldo, não envia e avisa quem pediu. |
| RF-8 | Envio pelo botão falhou (sem grupo, número desconectado, checklist vazio, sem saldo): quem clicou recebe uma notificação com o motivo. |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | **Nenhum cron novo** (S11). O envio diário roda dentro do `polling-ticker-hourly` que já existe; por isso o horário é hora cheia. |
| RNF-2 | Uma função nova no Inngest, **por evento**: `checklist-broadcast-send-requested`, um evento por card enviado. Volume da ÓRBITA HUB: ~20 cards/dia úteis no envio diário + cliques manuais, ~2 steps cada (~50 execuções/dia). Concorrência 1 por empresa: o mesmo número não dispara dezenas de mensagens no mesmo segundo. |
| RNF-3 | Toda procedure confere a empresa: quadro, card e número de outra empresa respondem "não encontrado". |
| RNF-4 | Envio diário idempotente: o quadro é marcado com o dia **antes** de disparar os envios. Dois ticks ou uma repetição não mandam duas vezes. |


## 4b. Requisitos — F2: grupo do cliente registrado no Órbita

O grupo continua sendo criado pelo fluxo do n8n "ÓRBITA → Grupo do WhatsApp ao assinar contrato" (decisão do Weydson em 2026-12-13, revisando a D-3). O que muda: no fim, o n8n **avisa o Órbita**, que guarda qual grupo é de qual contrato, mostra isso na tela e avisa quem fez o contrato quando falha. É o que as fases seguintes precisam para falar no grupo.

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-F2-1 | Endereço `POST /api/webhooks/inbound/client-group` recebe `{ status: "created" \| "failed", contractId, groupJid?, groupName?, inviteLink?, isClientAdded?, instancePhone?, error? }`. |
| RF-F2-2 | Autenticação pelo **destino de webhook** que recebeu o `contract.signed`: cabeçalho `X-Orbita-Endpoint` com o id do destino e `X-Orbita-Signature: t=<segundos>,v1=<HMAC-SHA256 de "t.corpo" com o segredo do destino>`. Mesma assinatura que o Órbita usa ao enviar (spec 0176). Recusa (401, mesma resposta) se o destino não existe, está desligado, não assina `contract.signed`, a assinatura não confere ou o horário passa de 5 min. |
| RF-F2-3 | O contrato tem de ser da empresa do destino; senão 404. A empresa nunca vem do corpo. |
| RF-F2-4 | `created` grava no contrato: id do grupo, nome, link de convite, se o cliente entrou, número que criou (casado pelo telefone entre os números da empresa; sem casar, fica vazio) e a data. `groupJid` e `groupName` são obrigatórios nesse caso. |
| RF-F2-5 | `failed` grava o motivo (até 500 caracteres) e avisa no sino quem criou o contrato: "Grupo do WhatsApp não foi criado — <cliente>: <motivo>". Um `failed` depois de um `created` não apaga o grupo já gravado. |
| RF-F2-6 | Repetir o mesmo aviso não duplica nada: o contrato guarda um registro só, e o aviso no sino só sai quando o estado muda. |
| RF-F2-7 | Com o grupo criado e o contrato ligado a um lead, entra uma nota no histórico do lead: "Grupo do WhatsApp criado: <nome>", com o link quando houver. |
| RF-F2-8 | Na lista de contratos do Forge, cada contrato mostra o grupo: nome e "cliente no grupo" ou "cliente recebeu o link"; ou "Grupo não criado: <motivo>". |
| RF-F2-9 | No card do Workspace ligado a um lead cujo contrato tem grupo, a escolha de grupo do checklist (F1) oferece "Grupo do cliente: <nome>" em um clique. |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-F2-1 | Sem env var, sem função ou cron do Inngest, sem segredo novo: reaproveita o segredo do destino de webhook que o n8n já usa para conferir o `contract.signed`. |
| RNF-F2-2 | Resposta em menos de 1 s (só escrita de banco; nota e sino depois da gravação, sem falhar o pedido). |

### Critérios de aceite

| ID | Critério |
| --- | --- |
| CA-F2-1 | Aviso `created` assinado certo grava o grupo no contrato e a nota no lead. |
| CA-F2-2 | Assinatura errada, horário velho ou destino de outra empresa: 401/404 e nada gravado. |
| CA-F2-3 | `failed` grava o motivo e avisa quem criou o contrato uma vez; repetir não avisa de novo. |
| CA-F2-4 | Mandar o mesmo `created` duas vezes deixa um registro só e uma nota só. |
| CA-F2-5 | O contrato aparece com o grupo na lista do Forge. |

### Parecer de banco (S3/S4)

- **Procurei** `ClientOnboardingProcess`, `ActionChecklistBroadcast`, `WorkspaceChecklistBroadcast` e o registro atual do código interno (nota no histórico do lead com o id no `metadata`).
- `ClientOnboardingProcess` nasce do pagamento da proposta, com código de portal obrigatório: o fluxo de contrato assinado não passa por ele. Usar exigiria criar ficha falsa.
- A nota no histórico guarda o id em `Json`, que não dá para consultar nem listar.
- **Proposta: colunas em `ForgeContract`, sem tabela nova.** O grupo nasce do contrato assinado, é um por contrato, e o aviso do n8n chega com o id do contrato. A tabela de contratos é pequena (dezenas por empresa por ano), então colunas a mais não pesam.
- Colunas: `whatsappGroupJid`, `whatsappGroupName`, `whatsappGroupInviteLink`, `whatsappGroupStatus` (enum `CREATED`/`FAILED`), `whatsappGroupError`, `isClientInWhatsappGroup`, `whatsappGroupInstanceId` (FK para `WhatsAppInstance`, `SetNull`) e `whatsappGroupUpdatedAt`. Índice em `whatsappGroupJid`.
- Retenção: some junto com o contrato. Na renovação o n8n não cria grupo novo (confere por lead), então o grupo do cliente é o do contrato mais recente que tem grupo.

## 5. Critérios de aceite — F1

- [ ] **CA-1** — Dado um quadro com número não oficial e grupo da equipe, quando clico em "Enviar checklist no grupo" num card com 3 itens (1 feito, 1 vencendo amanhã com responsável que tem telefone, 1 sem responsável), então o grupo recebe o checklist e uma cobrança que menciona o responsável.
- [ ] **CA-2** — Dado o mesmo card com o grupo marcado como **cliente**, quando envio, então nenhuma mensagem contém o nome de alguém da equipe, data interna ou "atras".
- [ ] **CA-3** — Dado o envio diário às 08:00 de seg a sex com recorte "atenção", quando o tick das 08:00 roda numa terça, então só os cards com item atrasado ou vencendo em até N dias são enviados, uma vez.
- [ ] **CA-4** — Dado o envio diário ligado às 15h para 08:00, quando o tick das 15:00 roda, então nada é enviado no dia (passou da tolerância de 3 horas).
- [ ] **CA-5** — Dado um usuário de outra empresa, quando chama qualquer procedure com o id de um card ou quadro desta, então recebe "não encontrado".
- [ ] **CA-6** — Dado IA indisponível, quando envio, então a cobrança sai com o texto padrão.

## 6. Casos de borda — F1

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | Card sem checklist | Botão desabilitado; envio diário ignora; automação pula sem falhar o fluxo. |
| CB-2 | Quadro sem número ou sem grupo | Card mostra "configure o grupo"; envio diário não liga sem os dois. |
| CB-3 | Número desconectado ou trocado para oficial depois de configurado | Envio pula com motivo "número indisponível"; quem clicou é avisado. |
| CB-4 | Responsável saiu da empresa | Aparece pelo nome, sem menção. |
| CB-5 | Mesmo card em dois envios simultâneos (clique + diário) | Saem os dois; a fila por empresa só os coloca em sequência. Aceito: é raro e não causa dano. |
| CB-6 | Quadro arquivado | Fora do envio diário. |
| CB-7 | Sem saldo de Stars no meio do envio diário | Cada card que sobrar pula com "sem saldo"; nada é cobrado sem envio. |
| CB-8 | Item com prazo e sem responsável | Entra no checklist; não entra na cobrança nominal. |

## 7. Decisões de design

### D-1 — Duas tabelas pequenas na F1

- **Escolha**: `WorkspaceChecklistBroadcast` (1 por quadro: número, grupo padrão, público, envio diário) e `ActionChecklistBroadcast` (1 por card que trocou o grupo ou já foi enviado: grupo do card, último envio).
- **Por que não colunas**: as duas são opcionais e esparsas (a imensa maioria dos quadros e cards nunca usa) e a do quadro é lida sozinha pela varredura. Colunas em `Action` pesariam a tabela mais consultada do Workspace para um uso raro.
- **Retenção**: apagam junto com o quadro ou o card (`onDelete: Cascade`). Volume em 1 ano: dezenas de quadros, centenas de cards.

### D-2 — Envio diário dentro da varredura de hora em hora, não cron próprio

- **Escolha**: job `checklist-daily-dispatch` no `polling-ticker-hourly`. Custo zero em execuções; o preço é o horário ser hora cheia.
- **Descartado**: cron a cada 15 min (96 execuções/dia sem nada para fazer na maior parte, contra a S11).

### D-3 — Grupo do cliente sai do n8n para o Órbita (F2)

- **Escolha**: o grupo passa a ser criado na automação "Contrato assinado" do Forge, com nome, participantes e boas-vindas editáveis na tela e o id do grupo gravado na ficha do cliente. O código da Uazapi em `src/features/orbita-internal/lib/client-group.ts` vira a base.
- **Por quê**: com o grupo só no n8n, nenhuma etapa seguinte consegue falar nele, e falha não aparece para ninguém. O Weydson prefere o processo dentro do Órbita.
- **Transição**: o fluxo do n8n só é desligado depois que o primeiro cliente real passar pelo Órbita.
- **Revisa a D-5 da spec 0159**, que deixou o grupo como processo interno: o Weydson decidiu que tudo é produto.

### D-3b — Revisão da D-3: o n8n cria, o Órbita registra (2026-12-13)

- **Escolha**: o fluxo do n8n continua criando o grupo e passa a avisar o Órbita no fim (RF-F2-1). O João já tinha deixado o fluxo melhor que o código interno (nome pela proposta, boas-vindas com dados do contrato, sem duplicar grupo, link de convite quando o cliente não entra).
- **Por quê**: o que faltava ao Weydson era **enxergar** o grupo no Órbita, e as fases seguintes precisarem falar nele. Trazer a criação para o Órbita refaria o que já funciona.
- **Consequência**: o endereço interno `src/app/api/internal/client-group/` (spec 0159, env `CLIENT_GROUP_*`) segue sem uso em produção. Propor a remoção em PR separado.

### D-4 — Ficha da jornada (F2): reaproveitar antes de criar

- `ClientOnboardingProcess` já é "a jornada de um cliente" (lead, proposta, formulários, portal, etapa). A F2 avalia estendê-lo (contrato, grupo, card de implantação, datas) antes de propor tabela nova; o parecer vai nesta spec antes do código da F2.

## 8. Impacto

- [x] Schema / migration: 2 tabelas, 3 enums e o tipo de bloco `WS_SEND_CHECKLIST_GROUP` (F1).
- [x] Procedures oRPC: `checklistBroadcast.*` (8 procedures).
- [x] Automações (Inngest): 1 função por evento; 1 job no ticker de hora em hora.
- [ ] Env vars novas: nenhuma.
- [ ] Breaking change: nenhum.

## 9. Plano de testes — F1

| Critério | Tipo | Como verificar |
| --- | --- | --- |
| CA-1, CA-2, CA-6 | manual + script | Envio para uma Uazapi falsa; conferir as duas mensagens, as menções e o texto do cliente. |
| CA-3, CA-4 | script | Funções puras de `daily-schedule.ts` com relógio fixo. |
| CA-5 | manual | Procedures com sessão de outra empresa. |

Não há runner de teste no projeto (CLAUDE.md, regra 20); os scripts ficam fora do repositório.

## 10. Riscos e rollback

- **Bloqueio do número** por muitas mensagens em grupo: a fila de 1 por empresa e o teto de 40 cards por quadro no envio diário limitam o ritmo.
- **Rollback**: desligar o envio diário nos quadros (para tudo) e reverter o PR. A migration só cria; as tabelas podem ficar sem uso até uma migration de limpeza.

## 11. Changelog da spec

| Data | Autor | Mudança |
| --- | --- | --- |
| 2026-12-10 | Weydson (com Claude) | Criada com as 7 fases e o detalhe da F1 |
| 2026-12-13 | Weydson (com Claude) | F2 detalhada: o n8n cria o grupo e avisa o Órbita (D-3b); F3 reaproveita a spec 0180 para o card de implantação |
