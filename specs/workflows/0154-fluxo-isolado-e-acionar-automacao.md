---
id: 0154
titulo: Fluxo isolado por público e bloco Acionar automação no FlowAstro
dominio: workflows
status: implementada
autor: João Gabriel
criada: 2026-11-30
atualizada: 2026-11-30
branch: feature/flowastro-fluxo-isolado-automacao-20261130
pr:
peso: completa
---

# 0154 — Fluxo isolado por público e Acionar automação no FlowAstro

## 1. Contexto

**O caso, na nossa operação e num cliente:** o número de atendimento precisa avisar outra pessoa, que é usuária da
plataforma, que um cliente está esperando agora. Esse aviso e a resposta dessa pessoa precisam ficar num fluxo dela,
separado. Hoje, quando essa pessoa escreve para o número, ela cai no fluxo de atendimento padrão (Boas-vindas ou
Resposta padrão), como se fosse cliente.

O que já existe no código e serve para isso:

- **Etiqueta dispara automação.** Pela tela (`addLeadTagsRecord`) e pela IA do atendimento (`apply-tags-by-ai.ts`),
  adicionar etiqueta dispara as automações com gatilho "Lead com Tag" (`findLeadTaggedMatchingWorkflows` e
  `dispatchLeadTagged`).
  - **Exceção:** o bloco Etiqueta do FlowAstro e das automações em modo agente (`tagExecutor` em
    `agent-executors/apps.ts`) não dispara. Ele só acorda os fluxos que esperam etiqueta (`broadcastAgentWorkflowEvent`).
    Uma etiqueta posta pelo fluxo não chama a automação, e uma posta à mão chama.
- **Mandar mensagem para outro número.** Isso já existe na automação: o "Enviar mensagem" dos Gatilhos Automáticos
  tem "Enviar para: número personalizado" (`target.sendMode = "CUSTOM"`), com a janela de 24h conferida para esse
  número e template reserva.
- **Chamar outra automação.** Isso já existe no motor: o `CALL_WORKFLOW` em `control.ts` tem o modo passagem
  (`mode: "handoff"`), que dispara outra automação como execução própria, com o lead. No FlowAstro, o bloco
  "Conexão de fluxo" usa o mesmo nó, mas a tela só lista fluxos do FlowAstro.
- **Membro da equipe com número ligado ao ASTRO** (`UserWhatsappBinding`, num funil habilitado para o ASTRO). A
  mensagem dele vai para o ASTRO antes de chegar ao FlowAstro (`maybeHandleBotMessage` no webhook). Isso vale só para
  quem tem o ASTRO configurado; os demais caem no fluxo padrão.

## 2. Objetivo

1. Um fluxo do FlowAstro pode valer só para um público: leads com certas etiquetas ou membros escolhidos da equipe.
   Quem está nesse público é atendido só pelos fluxos dele e nunca cai no fluxo padrão.
2. Um bloco do FlowAstro aciona uma automação dos Gatilhos Automáticos para o lead que está no fluxo.
3. Etiqueta posta por fluxo dispara "Lead com Tag", igual à posta à mão.

Com isso, o caso fica assim, sem bloco especial de aviso:

1. O fluxo do cliente chega em "esperando atendimento".
2. O bloco **Acionar automação** chama a automação "Avisar a equipe".
3. Essa automação usa o "Enviar mensagem" para o número da pessoa: "{{lead.name}} está esperando".
4. A pessoa responde ao número, e o fluxo isolado dela atende, não o padrão.

### Não-objetivos

- **Bloco novo de "avisar a equipe" dentro do FlowAstro.** O "Enviar mensagem" da automação já manda para outro número,
  com janela e template. Duplicar isso no FlowAstro seria a segunda versão do mesmo envio (S5). Se o uso mostrar que a
  automação no meio atrapalha, revisitar (ver D-4).
- **Lista de leads avulsos (por id) no público.** Etiqueta já separa um lead específico, e a equipe consegue mudar quem
  entra sem abrir o fluxo.
- **Mudar como o ASTRO intercepta** a mensagem de membro com o ASTRO ligado.

## 3. Requisitos

### Funcionais

- **RF-1 — Público no bloco inicial.** É um campo novo, "Quem entra neste fluxo", com três opções:
  - **Todos** (o padrão, como hoje);
  - **Só leads com etiqueta**: uma ou mais etiquetas; vale ter qualquer uma delas;
  - **Só membros da equipe**: escolha de membros da empresa.

  O público é gravado no `data` do bloco inicial: `audience: { kind: "ALL" | "TAGS" | "MEMBERS", tagIds, userIds }`.
  Nenhum dado é mudado em fluxos antigos: sem `audience`, vale "Todos".
- **RF-2 — Membro é reconhecido pelo telefone.** O contato é do membro quando o telefone do lead bate, depois de
  normalizado (`src/utils/format-phone.ts`), com:
  - o `User.phone` do membro; ou
  - um número ligado dele (`UserWhatsappBinding.phoneE164`, ativo, da mesma empresa).

  Membro sem telefone cadastrado aparece na escolha com o aviso "sem telefone: não vai ser reconhecido".
- **RF-3 — Roteamento com isolamento** (`route-inbound.ts` e `pickEntryFlow`). Quando chega mensagem de quem não está
  em fluxo:
  1. Separa os fluxos ativos do número com público restrito cujo público inclui o contato.
  2. Se o contato está em algum desses públicos, só esses fluxos valem, com as regras de entrada de sempre entre eles:
     palavra-chave, depois boas-vindas, depois resposta padrão. Os fluxos "Todos" não pegam esse contato, nem por
     palavra-chave.
     - Nenhum desses fluxos casou (por exemplo, o fluxo isolado só tem palavra-chave e a mensagem não tem): a mensagem
       segue sem fluxo, para a conversa normal (equipe e IA do funil). Ver D-2.
  3. Se o contato não está em nenhum público, valem só os fluxos "Todos", exatamente como hoje.
- **RF-4 — Conflito ao ligar** (`findEntryConflict`). A regra de hoje ("um só de Boas-vindas, um só de Resposta
  padrão, nenhuma palavra-chave repetida") passa a valer dentro do mesmo público.
  - Dois fluxos de "Resposta padrão" podem estar ligados no mesmo número se os públicos forem diferentes ("Todos" e
    "Equipe").
  - Dois públicos restritos do mesmo tipo que dividem uma etiqueta ou um membro, com o mesmo modo: o fluxo não liga, e
    a mensagem diz qual é o outro.
  - Públicos com etiquetas diferentes podem pegar o mesmo lead (ele tem as duas). Isso não trava o ligar: vence o fluxo
    mais antigo (CB-9).
  - Público restrito sem nenhuma etiqueta ou membro escolhido não liga.
- **RF-5 — Bloco "Acionar automação"**, na categoria Lógica.
  - **Escolha:** uma automação ligada dos Gatilhos Automáticos de um funil dos números do fluxo.
  - **O que faz:** dispara a automação como execução própria, com o lead do fluxo, e o fluxo segue pela saída
    "Próximo passo" sem esperar a automação terminar.
  - **Motor:** usa o `CALL_WORKFLOW` no modo passagem (`mode: "handoff"`), o mesmo da "Conexão de fluxo", com destino
    fora do FlowAstro.
  - **Proteção contra repetição:** a profundidade de passagens de hoje (`MAX_HANDOFF_DEPTH`) segue valendo.
- **RF-6 — Automação de outro funil.** A automação é de um funil, e o fluxo atende números de vários funis.
  - **Na tela:** a lista agrupa as automações por funil.
  - **No envio:** a automação só roda se o lead for do mesmo funil dela. Se não for, o passo é registrado como pulado,
    com o motivo "automação de outro funil", e o fluxo segue.
- **RF-7 — Etiqueta do fluxo dispara "Lead com Tag".** O `tagExecutor` (modo agente) passa a chamar
  `findLeadTaggedMatchingWorkflows` e `dispatchLeadTagged` para as etiquetas que de fato entraram (`changedTagIds`), do
  mesmo jeito que `addLeadTagsRecord`, sem disparar o próprio fluxo que pôs a etiqueta. Isso vale para o FlowAstro e
  para as automações em modo agente (ver D-3).
- **RF-8 — Cartão e MCP.**
  - **Cartão do bloco inicial:** mostra o público pela quantidade ("Só 1 membro da equipe", "Só leads com 2
    etiquetas"). Público vazio fica marcado como incompleto.
  - **Cartão do Acionar automação:** mostra o nome da automação.
  - **Catálogo do MCP** (`mcp-format.ts`): ensina `audience` e o bloco novo.
  - **`flowastro_list_numbers`:** devolve também os membros, com a informação de quem tem telefone.
  - **Ferramenta nova `flowastro_list_automations({ trackingId })`.**

### Não-funcionais

- **RNF-1:** sem migration, sem flag e sem função nova no Inngest.
  - O público mora no `data` do bloco inicial, que já é config livre do usuário. Ele é lido para todos os blocos
    iniciais do funil numa query só, como hoje (`loadActiveEntries`).
  - O Acionar automação usa o evento de execução que já existe.
- **RNF-2: uma consulta de membros por mensagem**, e só quando o número tem fluxo restrito a membros. Ela busca os
  telefones dos membros escolhidos nos fluxos ativos. Mensagem para número sem fluxo restrito não paga nada a mais.

## 4. Critérios de aceite

- **CA-1:** O número tem os fluxos "Atendimento" (Resposta padrão, Todos) e "Equipe" (Resposta padrão, só membro João).
  Quando João escreve, entra em "Equipe". Quando um cliente escreve, entra em "Atendimento".
- **CA-2:** O lead com a etiqueta "Interno" manda a palavra-chave de um fluxo "Todos". Ele não entra nesse fluxo: entra
  no fluxo restrito a "Interno" ou fica sem fluxo.
- **CA-3:** Um fluxo restrito a uma etiqueta que nenhum lead tem não muda nada no atendimento dos outros.
- **CA-4:** No fluxo do cliente, o bloco Acionar automação dispara a automação "Avisar a equipe" do funil do lead. Essa
  automação manda "{{lead.name}} está esperando" para o número da pessoa, e o fluxo do cliente segue sem esperar.
- **CA-5:** Um bloco Etiqueta do FlowAstro adiciona "Aguardando". A automação com gatilho "Lead com Tag: Aguardando"
  roda uma vez. Se o lead já tinha a etiqueta, ela não roda.
- **CA-6:** Ligar um segundo fluxo de Resposta padrão com o mesmo público é recusado, com o nome do outro fluxo.
- **CA-7:** Pelo MCP:
  - criar um fluxo com `audience` e com o bloco Acionar automação dá o mesmo resultado que pela tela;
  - `flowastro_list_automations` lista só as automações ligadas do funil.

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | Membro com o ASTRO ligado no mesmo número | O ASTRO pega a mensagem antes, como hoje. O fluxo restrito a esse membro não é acionado. A tela avisa na escolha do membro que ele usa o ASTRO pelo WhatsApp. |
| CB-2 | Dois membros com o mesmo telefone, ou telefone do membro igual ao de um cliente | Vale o telefone. O contato é tratado como membro. É raro, e é o mesmo critério do ASTRO. |
| CB-3 | Etiqueta do público arquivada | Ninguém casa com ela. O cartão mostra o bloco inicial como incompleto se todas as etiquetas do público sumiram. |
| CB-4 | Contato já está num fluxo "Todos" quando ganha a etiqueta do público | Termina o fluxo em que está, porque a trava do lead vale primeiro. A próxima entrada já respeita o público. |
| CB-5 | Automação escolhida foi desligada ou apagada | O passo falha com "a automação X está desligada", como a Conexão de fluxo faz hoje, e o fluxo para para esse lead. A trava ao ligar recusa um fluxo cuja automação está desligada. |
| CB-6 | Automação em modo clássico (sem modo agente) | Serve. O modo passagem dispara a execução da automação, e só quando a chamada vem do FlowAstro o `CALL_WORKFLOW` deixa de exigir modo agente. O motor clássico monta o lead pelo id (ele não vem no evento, ao contrário do disparo pelo gatilho) e pula o gatilho, sem conferir a condição dele, como o modo agente já faz. A marca é `startedByAttendanceFlow` no `initialData`. |
| CB-7 | Repetição: a automação acionada põe uma etiqueta que dispara outra automação, que põe outra | Fica limitada: a etiqueta só dispara ao entrar de fato (CA-5), e a passagem tem limite de profundidade. |
| CB-8 | O número da pessoa avisada é API oficial e ela não escreveu nas últimas 24h | Vale a janela do "Enviar mensagem" da automação: sem template reserva, o passo falha. A tela da automação já explica isso. |
| CB-9 | Lead com etiquetas de dois públicos restritos diferentes, os dois fluxos com o mesmo modo | Vence o fluxo criado primeiro. A ordem é fixa: os fluxos são lidos pela data de criação. |

## 6. Decisões de design

### D-1 — Público no bloco inicial, não um tipo novo de fluxo
O fluxo isolado é um fluxo comum com filtro de quem entra. Um tipo novo ("fluxo interno") duplicaria o editor e as
regras de entrada. O filtro reusa as regras de hoje (palavra-chave, boas-vindas, padrão) dentro de cada público.

### D-2 — Isolado de verdade: o público não cai nos fluxos "Todos"
É o pedido: "não cair no fluxo padrão". Quando nenhum fluxo do público casa, a mensagem vai para a conversa normal, e
não para o fluxo padrão. **Alternativa descartada:** cair no padrão quando o restrito não casa. Seria mais tolerante,
mas devolve exatamente o problema relatado.

### D-3 — Etiqueta por fluxo dispara automação em todo o modo agente, não só no FlowAstro
É a causa: o mesmo ato (pôr etiqueta) dispara ou não dispara conforme quem faz. Corrigir só no FlowAstro deixaria a
diferença nas automações em modo agente.
- **Risco:** uma automação em modo agente que hoje põe etiqueta passa a disparar as automações "Lead com Tag" dela,
  o que antes não acontecia.
- **Mitigação:** dispara só para a etiqueta que de fato entrou, e o changelog avisa. Antes do merge, contar em
  produção quantas automações em modo agente têm bloco Etiqueta e quantas "Lead com Tag" casam com essas etiquetas
  (SQL na seção 8).

### D-4 — Avisar a pessoa pela automação, não por bloco novo
O envio para outro número, com a janela de 24h e o template reserva, já está pronto no "Enviar mensagem" da automação.
O Acionar automação também serve para outros casos (criar tarefa, mover em outro funil, webhook).
- **Custo:** a equipe monta duas peças (o fluxo e a automação).
- **Revisitar se** o uso mostrar que todo cliente monta a mesma automação só para avisar. Aí cabe "Enviar para:
  outro número" no próprio bloco Enviar mensagem do FlowAstro.

### D-5 — Membro pelo telefone do usuário, sem tabela nova
`User.phone` e `UserWhatsappBinding` já guardam o número da pessoa. Uma tabela "contato interno" repetiria isso.

## 7. Impacto

- **Regras de entrada:**
  - `entry-rules.ts`: `parseAttendanceEntry` lê `audience`; `pickEntryFlow` e `findEntryConflict` passam a considerar
    o público.
  - `route-inbound.ts`: carrega as etiquetas do lead e, só se precisar, os telefones dos membros.
  - A trava ao ligar (`flow-commands.ts`) usa a regra nova de conflito.
- **Editor:**
  - `block-panel.tsx`: o público no bloco inicial e o painel do Acionar automação;
  - `block-catalog.ts`: o bloco novo, `CALL_WORKFLOW` com `mode: "handoff"`;
  - `block-preview.ts`;
  - uma rota para listar as automações dos funis dos números do fluxo e os membros com telefone.
- **Motor:**
  - `control.ts`: o FlowAstro com destino a uma automação vai para o modo passagem, e o funil diferente do lead é
    pulado (RF-6);
  - `apps.ts` (`tagExecutor`): RF-7.
- **MCP:** `mcp-format.ts`, `flowastro-mcp-tools.ts` (`flowastro_list_automations` e os membros em `list_numbers`) e
  as instruções do app.
- **Docs:** changelog das specs 0139 e 0142.

## 8. Plano de testes

- **CA-1 a CA-3, CA-6:** checagem das funções puras (`pickEntryFlow` e `findEntryConflict`) com os cenários dos CAs,
  e um teste no editor local.
- **CA-4 e CA-5:** envio real no número de teste, com uma automação "Avisar a equipe" mandando para outro número meu.
- **CA-7:** pelo MCP com a chave local.
- **Antes do merge (D-3):** contar em produção, só leitura:
  ```sql
  select count(distinct n.workflow_id) from nodes n join workflows w on w.id = n.workflow_id
  where n.type = 'TAG' and w.agent_mode and w.is_active;
  ```
  Depois, cruzar essas etiquetas com os gatilhos LEAD_TAGGED ativos.
- **Regressão:** fluxo sem `audience` roteia igual. A Conexão de fluxo entre fluxos do FlowAstro não muda.

## 9. Riscos e rollback

- **Risco:** RF-7 muda o comportamento de automações em modo agente que já existem (D-3). Mitigação: a contagem antes
  do merge e o aviso no PR.
- **Risco:** um membro é reconhecido errado por telefone repetido (CB-2). É raro, e o critério é o mesmo do ASTRO.
- **Rollback:** reverter o PR.
  - Fluxos com `audience` voltam a valer para todos. Fluxos que só estavam ligados porque os públicos eram diferentes
    passam a conflitar: depois de reverter, conferir se há dois fluxos padrão ligados no mesmo número.
  - O bloco Acionar automação fica no desenho e falha ao rodar, com o motivo.

## 10. Changelog da spec

| Data | Autor | Mudança |
| --- | --- | --- |
| 2026-11-30 | João Gabriel | Rascunho a partir do caso "avisar outra pessoa que o cliente está esperando" e da checagem de etiqueta disparando automação. |
| 2026-11-30 | João Gabriel | Aprovada e implementada. Conflito só entre públicos que dividem etiqueta ou membro (CB-9 para o resto). O cartão mostra a quantidade, e não os nomes. A automação clássica também pode ser acionada (CB-6). A etiqueta não dispara o próprio fluxo. Rotas novas `attendanceFlow.memberOptions` e `automationOptions`. Falta o teste real no WhatsApp (CA-4, CA-5) e a contagem em produção do D-3. |
| 2026-12-01 | João Gabriel | Revisão: a etiqueta usa o id do fluxo em execução para não disparar a si mesma; fluxo criado pelo funil usa a empresa do funil na trava ao ligar; o painel mostra a automação escolhida cujo funil saiu dos números, com aviso; guia do Astro `flowastro.isolated-flow`. |
| 2026-12-01 | João Gabriel | Teste na FCS Climatizadores: o bloco Acionar automação feito pelo MCP aparecia como "Selecione a automação" (o MCP grava só o id). O MCP passou a gravar o nome do destino da mesma empresa, e o cartão mostra "Automação escolhida" quando o nome falta. |
| 2026-12-01 | João Gabriel | Teste na FCS: automação clássica acionada pelo FlowAstro falhava com "Invalid lead data" (o evento só levava o id do lead) e ainda pararia na condição do gatilho ("Lead com Tag" exige a etiqueta dele). O motor clássico agora monta o lead e pula o gatilho nessa chamada (CB-6). |
