---
id: 0156
titulo: Bloco Avisar a equipe e resposta do botão em variável no FlowAstro
dominio: workflows
status: implementada
autor: João Gabriel
criada: 2026-12-01
atualizada: 2026-12-02
branch: feature/flowastro-avisar-responsavel-20261201
pr:
peso: completa
---

# 0156 — Avisar a equipe e resposta do botão em variável no FlowAstro

## 1. Contexto

A [spec 0154](0154-fluxo-isolado-e-acionar-automacao.md) resolveu o "avisar uma pessoa da equipe que um cliente está
esperando" por um desvio: o FlowAstro aciona uma automação clássica, e o "Enviar mensagem" dela manda para o número da
pessoa. A 0154 deixou um bloco próprio de aviso como não-objetivo, a revisitar se a automação no meio atrapalhasse
(D-4). O teste na FCS Climatizadores mostrou que atrapalha:

- **São duas configurações para um aviso.** São um fluxo e uma automação, e a automação clássica nem rodava quando
  chamada pelo FlowAstro ("Invalid lead data", corrigido no PR #539).
- **O aviso não leva o que o cliente disse.** A equipe recebe "Fulano está esperando" e precisa abrir a conversa para
  saber o ramo, o interesse etc.

O que já existe no código e resolve parte disso:

- **Bloco "Lembrar a equipe"** (`NOTIFY_TEAM`, spec 0039, `agent-executors/notify-team.ts`). Ele avisa no sino o
  responsável do lead ou quem criou a automação. Existe só nas automações em modo agente; o FlowAstro não oferece.
- **Envio para outro número** no "Enviar mensagem" das automações (`target.sendMode = "CUSTOM"`, spec 0112), com a
  janela de 24h conferida para o número de destino (`isPhoneWindowOpen`) e template reserva.
- **Telefone dos membros** (`loadMemberPhones`, spec 0154): o do cadastro e os números ligados ao ASTRO.
- **Variáveis do fluxo** (`context.vars`, `{{vars.nome}}`). Pergunta, Agente de IA, Distribuição e os blocos da
  promoção já gravam variáveis, que o seletor de variáveis mostra (`FlowVariablesContext`).
- **Clique no botão** (spec 0090 F e 0139). O motor retoma o bloco de mensagem e escolhe a saída do botão clicado
  (`run-workflow.ts`, `chooseButtonReplyOutput`), mas não guarda qual botão foi.
- **Resumo da conversa por IA** (`app/router/ia/generate-conversation-summary.ts`). Usa as últimas 20 mensagens,
  custa 2★ (`generate_summary`) e existe só como rota da tela do chat.

## 2. Objetivo

No FlowAstro, um bloco avisa membros da equipe ou números digitados, pelo WhatsApp do próprio fluxo, com uma mensagem
montada com o que o cliente escolheu nos botões (e, se marcado, com um resumo da conversa feito pela IA), sem automação
no meio.

### Não-objetivos

- **Usar a descrição do botão como dado interno.** Na lista do WhatsApp (mais de 3 opções) a descrição aparece para o
  cliente. O que é guardado é o título do botão clicado (ver D-3).
- **Mostrar o aviso no chat.** O aviso a um número não é gravado em conversa nenhuma (nem na do lead, como faz o envio
  para outro número das automações). Se o destino responder, a conversa dele começa ali.
- **Mudar o "Lembrar a equipe" das automações em modo agente.** Nós antigos continuam iguais (RF-9).

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | **Guardar a resposta.** O bloco de mensagem com botões que espera o clique ganha o campo opcional "Guardar a resposta em", com o nome de uma variável (`saveReplyAs` no `payload`, mesmas regras de nome de `toVariableName`). |
| RF-2 | **O que fica guardado.** Clique num botão do bloco: o título do botão. Texto digitado em vez do clique: o texto, cortado em 200 caracteres. Toque num botão de outro menu ou prazo vencido: a variável não muda. |
| RF-3 | **Variável aparece nos blocos seguintes.** O seletor de variáveis passa a listar `{{vars.<nome>}}` dos blocos de botões, como já lista os da Pergunta. |
| RF-4 | **Bloco "Avisar a equipe" no FlowAstro.** Ele entra no catálogo do FlowAstro (categoria Atendimento) usando o nó `NOTIFY_TEAM` que já existe. Tem uma saída só e o fluxo segue depois do aviso. |
| RF-5 | **Para quem.** Três opções que se somam: o responsável pelo lead (o que a Distribuição escolheu), membros da empresa (até 10) e números digitados (até 5, aceitam variável, como `{{vars.telefone}}`). Gravado como `recipients: { responsible: boolean, userIds: string[], phones: string[] }`. |
| RF-6 | **Mensagem.** É um texto com o seletor de variáveis, as mesmas do "Enviar mensagem" do FlowAstro (`{{nome}}`, `{{phone}}`, `{{vars.ramo}}`...). Para membro, o aviso inclui o link da conversa; para número digitado, não (quem recebe pode não ter acesso à plataforma). |
| RF-7 | **Canais.** Membro (e responsável) recebe no sino e no push do navegador sempre (`createNotification`, tipo `ATTENDANCE_FLOW_NOTICE`). O WhatsApp sai pelo **número do próprio fluxo** (o do lead): para o membro, no telefone do cadastro; para os números, no número digitado. O membro que desligou o WhatsApp desse aviso nas preferências não recebe por WhatsApp. |
| RF-8 | **Janela de 24h (número oficial).** Fora da janela do número de destino, o WhatsApp só sai com o template reserva do bloco (`fallbackTemplate`, mesmo formato do "Enviar mensagem"); sem template, aquele destino não recebe por WhatsApp e o fluxo segue. |
| RF-9 | **Compatibilidade.** O `NOTIFY_TEAM` antigo (`target: "RESPONSIBLE" \| "USER"`, sem `recipients`) continua como hoje: só sino, para uma pessoa. |
| RF-10 | **Resumo da IA (opcional).** Com "Incluir resumo da conversa feito pela IA" marcado, o aviso leva um resumo das últimas 20 mensagens, gerado na hora do envio, numa versão curta (até 5 linhas). Custa 2★ por aviso e só é cobrado depois de gerado, uma vez, não por destinatário. |
| RF-11 | **Custo do WhatsApp.** Cada mensagem de WhatsApp do aviso cobra o mesmo que o "Enviar mensagem" (`message_send`). Sem saldo, aquele destino não recebe por WhatsApp e o fluxo segue. |
| RF-12 | **MCP e guia.** O MCP do FlowAstro (`mcp-format.ts`) passa a montar o bloco e o `saveReplyAs`. O bloco ganha âncora e guia do Astro (regra 21). |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | Sem tabela, coluna, migration, env var ou função do Inngest nova. As variáveis vivem no contexto da execução, que já é gravado. |
| RNF-2 | O aviso não pode travar o fluxo do cliente. Falha no WhatsApp ou na IA é registrada e o fluxo segue. |
| RNF-3 | O mesmo bloco avisa no máximo uma vez por execução. Um fluxo que volta ao bloco num laço não repete o aviso. |
| RNF-4 | Escopo de empresa: os membros escolhidos precisam ser da empresa do fluxo, conferido ao ligar o fluxo e ao enviar. |

## 4. Critérios de aceite

- [ ] **CA-1** — Dado um bloco de botões com "Guardar a resposta em" = `ramo`, quando o cliente toca em "Clínica / Saúde", então `{{vars.ramo}}` vale "Clínica / Saúde" nos blocos seguintes.
- [ ] **CA-2** — Dado o mesmo bloco, quando o cliente digita "sou dentista" em vez de tocar, então o fluxo segue por "Próximo passo" e `{{vars.ramo}}` vale "sou dentista".
- [ ] **CA-3** — Dado o mesmo bloco com prazo, quando o prazo vence, então `{{vars.ramo}}` não muda.
- [ ] **CA-4** — Dado um bloco "Avisar a equipe" com o Francisco escolhido e a mensagem "{{nome}} quer falar sobre {{vars.ramo}}", quando o lead passa pelo bloco, então o Francisco recebe no sino o texto já preenchido, com o link da conversa.
- [ ] **CA-5** — Dado o Francisco com telefone no cadastro e o fluxo num número QR, quando o aviso sai, então ele recebe também por WhatsApp, pelo número do fluxo.
- [ ] **CA-6** — Dado o número digitado "86 99999-0000", quando o aviso sai, então o WhatsApp vai para 5586999990000 pelo número do fluxo, sem o link da plataforma.
- [ ] **CA-7** — Dado o fluxo num número oficial e o destino sem conversa nas últimas 24h, quando o aviso sai, então vai o template reserva; sem template, aquele destino fica sem WhatsApp e o fluxo segue.
- [ ] **CA-8** — Dado "Responsável pelo lead" marcado e uma Distribuição antes, quando o aviso sai, então quem recebe é o atendente escolhido pela Distribuição.
- [ ] **CA-9** — Dado o resumo da IA marcado e saldo de Stars, quando o aviso sai, então o texto termina com o resumo e a empresa paga 2★ uma vez.
- [ ] **CA-10** — Dado o resumo marcado e sem saldo (ou a IA falhando), quando o aviso sai, então ele sai sem o resumo, com "(resumo indisponível)", sem cobrar, e o fluxo segue.
- [ ] **CA-11** — Dado um `NOTIFY_TEAM` antigo de automação em modo agente, quando ele roda, então o comportamento é o de hoje.
- [ ] **CA-12** — Dado um id de membro de outra empresa no `recipients`, quando o fluxo é ligado, então ligar recusa; se o fluxo já estiver ligado, o envio ignora esse id.

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | Bloco sem nenhum destinatário (nenhum membro, nenhum número e responsável desmarcado) | Bloco marcado como incompleto no editor e no MCP; ligar o fluxo recusa. Na execução, registra `recipient_missing` e segue. |
| CB-2 | "Responsável pelo lead" marcado, lead sem responsável | Avisa só os outros destinos; sem nenhum, registra e segue. |
| CB-3 | Membro escolhido saiu da empresa | É ignorado no envio. O editor mostra "não faz mais parte da empresa". |
| CB-4 | Membro sem telefone no cadastro (nem número ligado ao ASTRO) | Recebe só no sino. O editor mostra "sem telefone: só no sino". |
| CB-5 | Número digitado inválido, ou variável que ficou vazia | Aquele destino é pulado e registrado em `invalidPhones`. O editor avisa número com formato errado (sem variável). |
| CB-6 | Mesma pessoa ou mesmo telefone repetido (responsável também na lista, número igual ao de um membro) | Recebe um WhatsApp só. |
| CB-7 | Número de destino é o do próprio lead | É pulado: o cliente não recebe o aviso interno. |
| CB-8 | Inngest repete o passo (retry) | Pode repetir o aviso e, com o resumo marcado, gerar e cobrar o resumo de novo. Risco aceito, igual ao do "Enviar mensagem": o retry é raro. Se aparecer na prática, envolver resumo e envio num `step` de id estável. |
| CB-9 | O título do botão tem `{{`, como em "{{teste}}" | É gravado como texto. A interpolação não roda duas vezes. |
| CB-10 | `saveReplyAs` com o nome de uma variável interna do motor (`lastEvent`...) | O nome é recusado pelas regras de `toVariableName` e pela `ENGINE_VARIABLE`. |
| CB-11 | Bloco de botões com menu salvo (`mode: "preset"`) | Esse bloco não espera clique (regra atual), então não tem o campo. |
| CB-12 | Conexão de fluxo depois de guardar a resposta | A variável segue para o fluxo de destino (`flowVariablesForHandoff`, já existe). |
| CB-13 | Destino responde ao aviso | A resposta chega no número do fluxo como conversa daquele telefone. Membro com fluxo isolado (spec 0154) é atendido por ele; número qualquer vira lead. |

## 6. Decisões de design

### D-1 — Usar o `NOTIFY_TEAM` em vez de um tipo de nó novo

- **Escolha:** o bloco do FlowAstro é o "Lembrar a equipe" das automações, com `recipients`, `sendWhatsApp`,
  `fallbackTemplate` e `includeAiSummary`.
- **Alternativas descartadas:** criar o `NodeType` `NOTIFY_MEMBER`. Isso exige migration do enum e seria a segunda
  versão do mesmo aviso (S5).
- **Consequência:** o executor passa a ter dois jeitos de ler os destinatários: o antigo (`target`) e o novo
  (`recipients`). O antigo fica até não haver nós com ele (ver §9).

### D-2 — WhatsApp pelo número do próprio fluxo

- **Escolha:** o WhatsApp do aviso sai pelo número do lead (o do fluxo), para o telefone do cadastro do membro ou para
  o número digitado, com a janela de 24h do destino e template reserva, como o "Enviar para: número personalizado".
- **Alternativas descartadas:** o número do ASTRO (spec 0113). Foi a primeira versão desta spec e confundiu no teste:
  só funcionava para quem liberou o número no ASTRO, num número QR, e não aceitava número digitado.
- **Consequência:** no número oficial, fora das 24h, o aviso só sai com template. A resposta de quem recebe chega no
  número do fluxo (CB-13).

### D-3 — Guardar o título do botão, não a descrição

- **Escolha:** guardar o título do botão clicado.
- **Alternativas descartadas:**
  - usar a descrição do botão. Ela aparece para o cliente na lista do WhatsApp, e uma nota interna vazaria;
  - um campo "valor salvo" por botão. Fica para quando alguém precisar de um valor diferente do título.
- **Consequência:** o texto do aviso mostra o que o cliente viu e tocou.

### D-4 — Resumo da IA gerado na hora, opcional, cobrado uma vez

- **Escolha:** extrair a montagem das mensagens, o prompt e a cobrança de `generate-conversation-summary.ts` para
  `features/ia/server/conversation-summary.ts`, usado pela rota e pelo bloco. O bloco usa um prompt curto (até 5
  linhas): o resumo completo do chat tem 5 seções e não cabe num aviso de WhatsApp.
- **Alternativas descartadas:** fazer o resumo em toda mensagem. Custaria Stars sem ninguém pedir.
- **Consequência:** o bloco depende de saldo de Stars só quando o resumo está marcado. Sem saldo, o aviso sai sem
  resumo (CA-10).

### D-5 — A variável é gravada na retomada do clique

- **Escolha:** gravar a variável no `run-workflow.ts`, no ponto em que o clique escolhe a saída
  (`chooseButtonReplyOutput`). Os botões e o `saveReplyAs` vêm do `data` do próprio bloco.
- **Consequência:** isso vale para o FlowAstro e para as automações em modo agente com "Esperar o clique". O campo só
  aparece no editor do FlowAstro nesta fase.

### D-6 — O aviso não entra em conversa nenhuma

- **Escolha:** o WhatsApp do aviso é enviado direto pelo provedor, sem gravar mensagem.
- **Alternativas descartadas:** gravar na conversa do lead, como o "Enviar para: número personalizado" faz hoje. O
  aviso interno apareceria no chat do cliente, como se tivesse sido mandado a ele.
- **Consequência:** o aviso só fica registrado na execução do fluxo (`whatsAppSent`) e no sino do membro.

## 7. Impacto

- [ ] Schema / migration: **não**
- [ ] Procedures oRPC: **não** (o editor usa o `memberOptions` da spec 0154, que já diz se o membro tem telefone)
- [x] Realtime: o sino usa o Pusher que já existe
- [ ] Automações (Inngest): **nenhuma função nova**. O aviso roda dentro da execução do fluxo, que já existe
- [ ] Env vars novas: **não**
- [ ] Breaking change: **não** (RF-9)
- [x] Documentação: guia do Astro (regra 21) e instruções do MCP do FlowAstro

**Arquivos principais:**
- `agent-executors/notify-team.ts` e `workflows/lib/notify-team-recipients.ts`;
- `run-workflow.ts`, na retomada do clique;
- `attendance-flows/lib/block-catalog.ts`, `block-preview.ts` e `mcp-format.ts`;
- os formulários do editor: `notify-team-form.tsx`, `block-panel.tsx` e `flow-editor.tsx`, este nos `variableNames`;
- `features/ia/server/conversation-summary.ts`, extraído de `app/router/ia/generate-conversation-summary.ts`;
- a nova `NotifType` `ATTENDANCE_FLOW_NOTICE` ("Aviso de fluxo de atendimento"). É uma chave da lista em código, para a
  preferência de WhatsApp; não é coluna.

## 8. Plano de testes

Não há runner de testes no projeto (regra 20). Os CA são conferidos por script `tsx` no ambiente local e por teste
manual.

| Critério | Tipo | Como verificar |
| --- | --- | --- |
| CA-1, 2, 3 | script | Retomada do clique com `lastEvent` de clique, de texto, de botão de outro menu e de prazo vencido. |
| CA-6, CB-5, CB-6 | script | Normalização e deduplicação dos números de destino. |
| CA-4, 8, 12 | script + manual | Executor com `recipients`, lead com e sem responsável; conferir o `adminNotification` criado e a recusa ao ligar. |
| CA-5, 7 | manual | Número QR e número oficial com e sem template reserva. |
| CA-9, 10 | manual | Com saldo, sem saldo e com a chave de IA inválida. |
| CA-11 | script | `NOTIFY_TEAM` com `target: "USER"` sem `recipients`: mesmo resultado de antes. |
| Ponta a ponta | manual (produção) | FCS: botões com "Guardar a resposta em", "Avisar a equipe" para o Francisco, mandar mensagem ao número API OFICIAL. |

## 9. Riscos e rollback

- **WhatsApp que não sai no número oficial fora das 24h** sem template reserva. É a regra da Meta; a tela do bloco
  mostra o campo de template quando o fluxo tem número oficial.
- **Aviso duplicado em retry do Inngest** (CB-8). O risco é aceito e igual ao dos outros envios.
- **Rollback:** reverter o PR. Fluxos salvos com o bloco ficam com um nó `NOTIFY_TEAM` que o editor antigo não
  mostra no FlowAstro. O motor antigo ainda executa o nó e avisa no sino o responsável pelo lead, se houver. Nada no
  banco precisa ser desfeito.
- **Limpeza futura:** quando não houver nós `NOTIFY_TEAM` com `target` sem `recipients`, apagar o caminho antigo do
  executor. Para conferir, contar em produção os nós `NOTIFY_TEAM` sem `recipients` no `data`.

## 10. Changelog da spec

| Data | Autor | Mudança |
| --- | --- | --- |
| 2026-12-01 | João Gabriel | Criada |
| 2026-12-01 | João Gabriel | Implementada. O aviso usa `createNotification` (sino + push). A checagem de membro de outra empresa e de bloco sem destinatário é feita ao ligar o fluxo, não ao salvar. O resumo do bloco usa um prompt curto e só cobra depois de gerado. O texto digitado só é guardado quando não veio de um toque em botão de outro menu. O helper de WhatsApp ao membro (`sendMemberWhatsAppNotice`) também passou a ser usado pelo `notification-service`, que agora só marca `sentWhatsApp` quando o envio sai de fato. |
| 2026-12-02 | João Gabriel | Depois do teste na tela: o WhatsApp sai pelo número do próprio fluxo, não pelo do ASTRO (D-2 refeita), e o bloco aceita números digitados (RF-5). Entram o template reserva (RF-8), a cobrança por mensagem (RF-11) e D-6 (o aviso não vai para o chat do lead). O não-objetivo "avisar número qualquer" saiu. |
| 2026-12-02 | João Gabriel | Depois do teste em produção (FCS): a janela de 24h do destino passa a ser a última mensagem daquele telefone em qualquer conversa do funil, não a de uma conversa qualquer. A saída do bloco ganha `whatsAppMessageIds` (telefone → id da mensagem na Meta), e o webhook oficial registra em log `message_failed` a recusa que a Meta manda depois, para casar com o aviso, que não fica gravado em conversa (D-6). |
