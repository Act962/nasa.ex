---
id: 0203
titulo: Ação que se repete no Workspace
dominio: actions
status: aprovada
autor: Weydson (escrita pelo Claude)
criada: 2026-12-27
atualizada: 2026-12-27
branch: feature/W-ponto-escala-de-trabalho-20261226
pr:
peso: completa
---

# 0203 — Ação que se repete no Workspace

## 1. Contexto

Equipes repetem tarefas toda semana ou todo mês: relatório semanal, cobrança mensal, conferir o estoque às segundas, postar no Instagram de terça. Hoje, no Workspace, quem conclui a ação precisa lembrar de criar a próxima à mão. Quando esquece, a rotina some sem ninguém perceber.

O Todoist resolve isso com a tarefa que se repete: ao concluir, a próxima aparece sozinha com a nova data. No Órbita, só os **lembretes** se repetem (`src/lib/reminder-recurrence.ts`, tipo `ReminderRecurrenceType`), a **ação** não.

## 2. Objetivo

Uma ação marcada para se repetir gera, ao ser concluída, a próxima ação da série com a data seguinte, sem ninguém precisar criá-la.

### Não-objetivos

- Criar as ações do mês inteiro de uma vez. Só existe a próxima, para o quadro não lotar.
- Regra livre de repetição (por exemplo, "toda segunda e quarta" ou "último dia útil do mês"). Fica para depois, se pedirem.
- Criar ação digitando em frase ("toda segunda 9h"). É outra spec.

## 3. Requisitos

### Funcionais

| Id | Requisito |
| --- | --- |
| RF-1 | Ao criar ou editar uma ação, aparece **Repetir**, com as opções: Não repete (padrão), Todo dia, Dias úteis (segunda a sexta), Toda semana, A cada 15 dias e Todo mês. Também há o campo opcional **Até**, uma data em que a série termina. |
| RF-2 | Repetir exige a **data de entrega** (`dueDate`). Sem ela, a opção fica desligada, com o aviso "Defina a data de entrega para repetir". |
| RF-3 | Ao concluir uma ação que se repete, o Órbita cria a próxima ação da série no mesmo workspace. |
| RF-4 | **Data da próxima:** conta a partir da **data de entrega da ação concluída**, não do dia em que ela foi concluída (assim a rotina não "anda"). Se essa data já tiver passado, o sistema pula para a primeira data futura. Exemplo: "toda segunda" concluída com 3 semanas de atraso cai na próxima segunda, não cria três atrasadas. Se a ação tiver data de início, ela anda o mesmo tanto que a de entrega. |
| RF-5 | **O que a próxima ação leva:** título, descrição, prioridade, etiquetas, responsáveis, participantes, lead e projeto ligados, e o checklist (subações) **todo desmarcado**. **O que não leva:** comentários, chat, anexos, histórico, curtidas e publicação no Space. |
| RF-6 | **Onde a próxima aparece:** na **primeira coluna** do workspace (a de "a fazer"), no topo. |
| RF-7 | A série termina quando a próxima data passa do **Até**. A última ação concluída não gera outra. |
| RF-8 | **Parar de repetir:** a opção "Não repete" na ação aberta encerra a série dali em diante. As ações já concluídas não mudam. |
| RF-9 | O card mostra o ícone 🔁 com a regra ao passar o mouse (ex.: "Repete toda semana"), e a ação aberta mostra "Próxima em 05/01" quando já estiver concluída. |
| RF-10 | Concluir pelo MCP (`workspace_set_done`) gera a próxima do mesmo jeito. `workspace_create_action` e `workspace_update_action` aceitam a repetição. |
| RF-11 | Reabrir uma ação concluída **não apaga** a próxima já criada, e concluir de novo **não cria outra**. |
| RF-12 | Arquivar ou excluir a ação de uma série não mexe nas outras ações da série. |

### Não-funcionais

- Criar a próxima é uma escrita rápida no banco, feita na hora da conclusão. **Sem Inngest e sem cron** (S11).
- O cálculo das datas fica numa função pura, com conferência por script, no padrão de `scripts/*-qa-check.ts`.

### Segurança

| Id | Regra |
| --- | --- |
| RS-1 | A próxima ação nasce no **mesmo workspace e na mesma empresa** da concluída. Nunca em outro, nem pelo MCP. |
| RS-2 | Quem cria a próxima é o sistema, em nome de **quem criou a série** (`createdBy` da original). A pessoa que concluiu não ganha acesso novo. Uma ação privada continua privada. |
| RS-3 | Ligar ou mudar a repetição segue a permissão **Workspace › Ações › Editar**. Concluir segue a permissão que já existe para concluir. |

## 4. Critérios de aceite

| Id | Critério |
| --- | --- |
| CA-1 | Ação "toda semana" com entrega na segunda, 04/01: ao concluir, surge a mesma ação com entrega na segunda, 11/01, na primeira coluna, com o checklist desmarcado. |
| CA-2 | A mesma ação concluída com 3 semanas de atraso gera só uma próxima, na primeira segunda futura. |
| CA-3 | "Todo mês" no dia 31 cai no último dia dos meses mais curtos (30/04, 28/02 ou 29/02). |
| CA-4 | "Dias úteis" concluída na sexta gera a próxima na segunda. |
| CA-5 | Com **Até** em 31/01, a ação que cairia em 02/02 não é criada. |
| CA-6 | Concluir, reabrir e concluir de novo deixa uma próxima só (RF-11). |
| CA-7 | Concluir pelo MCP gera a próxima igual à da tela (RF-10). |
| CA-8 | Uma ação sem data de entrega não aceita repetição, nem pela tela nem pelo MCP (RF-2). |
| CA-9 | A próxima ação não leva comentários, chat nem anexos da anterior (RF-5). |

## 5. Casos de borda

- **Fuso:** as datas seguem o horário de Brasília, como os lembretes (`reminder-recurrence.ts`).
- **Workspace sem colunas:** não acontece hoje (todo workspace nasce com colunas). Se acontecer, a próxima não é criada e um aviso vai para o registro do servidor.
- **Ação movida para outro workspace:** a série segue no workspace novo.
- **Dois cliques em Concluir ao mesmo tempo:** só um cria a próxima, porque o vínculo fica gravado na ação concluída e a gravação é condicional (D-3).
- **Ações antigas:** todas nascem como "Não repete". Nada muda para elas.

## 6. Decisões de design

### D-1 — Criar uma ação nova em vez de mover a data da mesma ação

O Todoist só empurra a data da mesma tarefa. Aqui, a concluída **fica concluída** e nasce uma nova. Assim, o relatório do Workspace, os Space Points de "card concluído" e os Gatilhos de "ação concluída" contam cada vez que a rotina foi feita. Empurrar a data apagaria esse histórico.

### D-2 — Colunas na ação, sem tabela nova (S4)

Entram 4 colunas em `Action`:
- `recurrence`, um enum novo `ActionRecurrence` (DAILY, WEEKDAYS, WEEKLY, BIWEEKLY, MONTHLY), que fica nulo quando a ação não repete;
- `recurrenceEndsAt`, a data opcional do **Até**;
- `recurrenceSeriesId`, o id da primeira ação da série, para mostrar a série e parar de repetir;
- `recurrenceNextActionId`, o id da próxima já criada (D-3).

Uma tabela de "séries" não se justifica, porque a série não tem ciclo de vida próprio: ela é só a primeira ação. O enum `ReminderRecurrenceType` não é reaproveitado porque não tem "todo dia" nem "dias úteis", e mudar o dos lembretes misturaria dois produtos. As funções de data de `src/lib/reminder-recurrence.ts` (meses curtos e fuso) **são reaproveitadas**.

### D-3 — Evitar duplicata sem tabela de controle

A próxima ação só é criada se a gravação condicional `UPDATE ... SET recurrenceNextActionId = X WHERE id = A AND recurrenceNextActionId IS NULL` afetar uma linha. Concluir de novo ou com dois cliques ao mesmo tempo não cria outra.

### D-4 — Ponto único de conclusão

Tanto a tela quanto o MCP concluem por `setWorkspaceActionDone` (`src/features/actions/server/lib/action-commands.ts`). A próxima ação é criada ali, depois que a conclusão é gravada, junto com os efeitos que já existem (`runActionCompletedEffects`).

## 7. Impacto

- **Banco:** 4 colunas e 1 enum em `actions`, numa migration que só acrescenta. Ações antigas ficam com repetição nula.
- **Servidor:** `action-commands.ts` (concluir, criar e editar), a função pura de datas em `src/features/actions/lib/action-recurrence.ts` e as 3 ferramentas do MCP do Workspace.
- **Tela:** o campo Repetir nas janelas de criar e editar ação, o 🔁 no card do quadro e na tabela, e "Próxima em".
- **Astro:** um guia "Fazer uma ação se repetir" (regra 21).
- **Inngest:** nenhum.

## 8. Plano de testes

- O script `scripts/action-recurrence-qa-check.ts` cobre CA-1 a CA-5 e o fuso (função pura).
- No banco de desenvolvimento, pela tela: CA-1, CA-6 e CA-9.
- Pelo MCP local: CA-7 e CA-8.

## 9. Riscos e rollback

- **Quadro cheio de cópias:** é limitado, porque só existe a próxima (não-objetivo 1).
- **Pessoa que não queria a cópia:** ela marca "Não repete" (RF-8) e arquiva a próxima.
- **Rollback:** desligar o campo Repetir na tela. As colunas ficam, mas sem uso. Não há feature flag, porque o campo só tem efeito em quem o liga.

## 10. Changelog da spec

- 2026-12-29 — correções da revisão da PR 619: a próxima nasce por qualquer caminho que conclua a ação (tela do lead, Astro e conclusão em lote), não só pela tela do Workspace. No "Todo mês", vale o dia da ação concluída: mudar a entrega de 10 para 20 passa a valer para as próximas. Só quando ela cai no último dia do mês (28/02, 30/04) o dia vem das ações anteriores da série.
- 2026-12-27 — **aprovada** e código escrito: `features/actions/lib/action-recurrence.ts` (datas, reaproveita as funções de `src/lib/reminder-recurrence.ts`, agora exportadas), `server/lib/create-next-recurring-action.ts` (chamado ao concluir por `setWorkspaceActionDone` e também por `updateWorkspaceAction` com `isDone`), campo Repetir na criação e na lateral da ação, 🔁 no card, MCP `workspace_create_action`/`workspace_update_action` com `recurrence`, guia do Astro "Fazer uma ação se repetir". "Todo mês" guarda o dia da primeira ação da série: depois de fevereiro volta ao 31. `scripts/action-recurrence-qa-check.ts` cobre CA-1 a CA-5. Migration `20261227200000_action_recurrence` ainda não aplicada.
- 2026-12-27 — criada a pedido do Weydson, depois da comparação com o Todoist.
