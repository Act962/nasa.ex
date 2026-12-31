---
id: 0184
titulo: Tela inicial da Agenda com o dia lado a lado por agenda
dominio: agenda
status: aprovada
autor: João Gabriel
criada: 2026-12-18
atualizada: 2026-12-18
branch: feature/agenda-ui-novas-funcionalidades-20261218
pr:
peso: leve
---

# 0184 — Tela inicial da Agenda com o dia lado a lado por agenda

## 1. Contexto

A tela `/agendas` abre direto num calendário de mês. Para ver as agendas é preciso achar um ícone de barra
vertical na lateral, e o único filtro é um seletor de agenda. Quem atende (recepção, comercial, clínica) quer
saber primeiro "o que tem hoje e em qual agenda", e hoje isso pede vários cliques. Outros sistemas do mercado
mostram o dia com uma coluna por profissional ou sala, e é isso que os clientes pedem.

A tela também busca **todos** os agendamentos da empresa, de todas as datas, a cada abertura
(`appointments.getManyByOrg` sem período). Com o tempo isso fica lento.

O mock aprovado está registrado na conversa da sessão (versão "enxuta").

## 2. Objetivo

A Agenda abre no dia de hoje, com uma coluna por agenda marcada, um resumo do dia que também filtra, e as ações
do dia a dia (confirmar, concluir, marcar falta) a um clique.

### Não-objetivos

- Visão Lista e visão Kanban.
- Tela "Personalizar agenda" (largura da coluna, altura da linha, divisão do horário).
- Arrastar para mudar o horário na grade de horas (no Mês continua como hoje: arrastar troca o dia).
- Colunas por pessoa ou por sala. A coluna é a **agenda** (ver D-1).
- "Não compareceu" mover o lead no funil, disparar webhook ou mexer nas etiquetas do estado de atendimento
  (spec 0113). Fica para quando alguém pedir uma coluna de "faltou" na agenda (spec 0167).
- Mudar a agenda que aparece dentro do chat (`AllAppointmentsCalendar`) e a do tracking.

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | A tela abre na visão **Dia**, na data de hoje. Barra de cima: Hoje e setas, data, Dia / Semana / Mês, busca, "Novo agendamento". |
| RF-2 | Na visão Dia, cada agenda marcada na lateral é uma coluna, com nome, responsáveis e quantidade de agendamentos do dia. |
| RF-3 | A grade de horas mostra riscado o que está fora do horário de atendimento de cada agenda no dia (bloqueio da data, horário da data ou horário da semana — a mesma regra da página pública, spec 0147). |
| RF-4 | Clicar num horário livre abre "Novo agendamento" já com a data e a hora; clicar num agendamento abre o detalhe que já existe. |
| RF-5 | Visão **Semana**: uma coluna por dia, com as agendas marcadas juntas, cada uma na sua cor. |
| RF-6 | Visão **Mês**: o calendário de mês atual (feriados, aniversários, arrastar para outro dia), sem a barra própria. |
| RF-7 | Resumo do período aberto: total, a confirmar, confirmados, concluídos, cancelados e faltas. Clicar num número filtra por esse status; clicar de novo limpa. |
| RF-8 | Lateral: calendário pequeno (pula para a data) e lista de agendas com caixa de marcar, link público, editar, duplicar, pausar e excluir. |
| RF-9 | Botão "Filtros": tipo (online / presencial) e "Só as minhas agendas" (as que a pessoa é responsável). |
| RF-10 | Busca por nome, telefone ou e-mail do lead, dentro do período aberto. |
| RF-11 | Ação **Confirmar** (de "A confirmar" para "Confirmado") e **Não compareceu** no detalhe do agendamento. |
| RF-12 | No celular, as colunas do Dia ocupam quase a largura toda e deslizam para o lado, uma agenda por vez. O Mês no celular continua com a lista e o calendário de hoje. |
| RF-13 | Feriados e aniversários aparecem no topo das colunas de Dia e Semana. |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | A tela busca só o período aberto (dia, semana ou as 6 semanas do mês). |
| RNF-2 | Horário de atendimento de várias agendas e vários dias sai em 3 consultas ao banco, não uma por agenda por dia. |
| RNF-3 | Toda consulta nova filtra pela empresa através da agenda. |

## 4. Critérios de aceite

- [ ] **CA-1** — Ao abrir `/agendas`, a visão é Dia de hoje, com uma coluna por agenda ativa.
- [ ] **CA-2** — Desmarcar uma agenda na lateral tira a coluna dela do Dia e os agendamentos dela da Semana e do Mês.
- [ ] **CA-3** — Uma agenda com atendimento 08–12 e 13–18 mostra riscado antes das 8, entre 12 e 13 e depois das 18; com a data bloqueada, o dia todo riscado.
- [ ] **CA-4** — Clicar em "2 a confirmar" mostra só os agendamentos "A confirmar"; clicar de novo mostra todos.
- [ ] **CA-5** — "Confirmar" num agendamento "A confirmar" muda para "Confirmado" e registra no histórico de atividades; num já confirmado, concluído ou cancelado, recusa com mensagem.
- [ ] **CA-6** — "Não compareceu" num "A confirmar" ou "Confirmado" muda para "Faltou", registra no histórico e na Jornada do lead; num concluído ou cancelado, recusa.
- [ ] **CA-7** — A requisição de agendamentos leva o período: trocar de dia busca só aquele dia.
- [ ] **CA-8** — O menu rápido do canto (próximos agendamentos, lembretes, propostas, contatos) continua listando os próximos agendamentos.
- [ ] **CA-9** — Num celular (375 px), o Dia mostra uma agenda por tela e desliza para a próxima.
- [ ] **CA-10** — Um usuário de outra empresa que passe ids de agenda que não são dele recebe horários vazios.

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | Empresa sem nenhuma agenda | Mensagem "Nenhuma agenda ainda" com botão "Criar agenda", no lugar da grade. |
| CB-2 | Todas as agendas desmarcadas | Grade vazia com aviso "Marque uma agenda à esquerda". |
| CB-3 | Agenda pausada | Aparece na lateral apagada e começa desmarcada; pode ser marcada para ver o histórico. |
| CB-4 | Agenda sem horário configurado | Coluna inteira riscada, mas agendamentos aparecem e o clique para agendar continua (a equipe pode encaixar). |
| CB-5 | Agendamentos no mesmo horário na mesma coluna | Ficam lado a lado dentro da coluna. |
| CB-6 | Agendamento fora da faixa de horas exibida | A faixa cresce para caber o primeiro e o último agendamento do dia. |
| CB-7 | Dois cliques em "Confirmar" ao mesmo tempo | Só o primeiro grava; o segundo recebe "acabou de ser alterado". |
| CB-8 | Muitas agendas marcadas (8+) | Colunas com largura mínima; a grade rola para o lado com os horários fixos à esquerda. |
| CB-9 | Agendamento de projeto (`orgProject`) sem lead | Mostra o título e o projeto no lugar do lead. |
| CB-10 | Agendamento passa para outra agenda no mesmo horário | Não é remarcação: o cliente não recebe aviso, o webhook não sai e o lead não muda de coluna. Os lembretes que faltam seguem a agenda nova; quem já confirmou não recebe outro pedido. |

## 6. Decisões de design

### D-1 — A coluna é a agenda, não a pessoa

- **Escolha**: cada coluna é uma agenda. Na prática cada agenda já é um profissional, uma sala ou um tipo de
  atendimento, com horário e responsáveis próprios.
- **Alternativas descartadas**: colunas por responsável (`AgendaResponsible`). A mesma pessoa pode responder por
  várias agendas com horários diferentes; a coluna teria de juntar horários e regras de agendas distintas.
- **Consequência**: sem tabela nem campo novo. Quem atende em duas agendas aparece em duas colunas.

### D-2 — Uma regra de horário de atendimento, em lote

- **Escolha**: a escolha "bloqueio da data → horário da data → horário da semana" vira uma função pura em
  `agenda-slots.ts`, usada pelo cálculo de horários livres (página pública, IA, MCP) e pela nova procedure
  `agenda.getWorkingHours`, que carrega tudo de várias agendas e dias em 3 consultas.
- **Alternativas descartadas**: chamar o cálculo atual por agenda e por dia (até 70 chamadas e 210 consultas
  numa semana com 10 agendas); calcular no navegador (duas cópias da regra).

### D-3 — Detalhe do agendamento reaproveitado

- **Escolha**: o clique abre o painel de detalhe que já existe (`ViewAppointment`), que ganha Confirmar e Não
  compareceu. Sem cartão novo.
- **Alternativas descartadas**: cartão flutuante do mock. Duplicaria concluir, remarcar e cancelar, que já
  estão no painel.

### D-4 — Confirmar e Não compareceu no caminho único de gravação

- **Escolha**: `setAgendaAppointmentStatus` em `appointment-commands.ts` (spec 0147), com troca condicional
  (`updateMany` pelo status de origem) para dois cliques não gravarem duas vezes. Procedure
  `appointments.setStatus`.
- **Consequência**: IA, MCP e Astro podem usar a mesma função depois sem reescrever a regra.

### D-5 — Período obrigatório só na tela nova

- **Escolha**: `getManyByOrg` ganha `from`/`to` opcionais. A tela nova sempre manda o período; o menu rápido
  pede "de agora em diante". A agenda do chat (`AllAppointmentsCalendar`) continua sem período: fora do escopo,
  registrada como dívida.

## 7. Impacto

- [ ] Schema / migration — nenhuma
- [x] Procedures oRPC — `getManyByOrg` (+`from`, `to`), `getMany` (+responsáveis), novas `getWorkingHours` e `appointments.setStatus`
- [ ] Realtime
- [ ] Automações (Inngest) — nenhuma função nova
- [ ] Env vars novas
- [ ] Breaking change — não: campos novos são opcionais
- [x] Guias do Astro (regra 21) — âncoras novas da tela

## 8. Plano de testes

Não há runner de teste no projeto (CLAUDE.md, regra 20). Verificação manual no navegador, com print, de CA-1 a
CA-9; CA-10 conferido lendo a consulta (filtro por `organizationId` na agenda). `pnpm guides:check` para as
âncoras.

## 9. Riscos e rollback

Só front e procedures novas, sem migration. Rollback: reverter o PR. Risco principal: algum cliente depender de
uma informação que estava no mês e não foi para o Dia — o Mês continua disponível na mesma tela.

## 10. Changelog da spec

| Data | Autor | Mudança |
| --- | --- | --- |
| 2026-12-18 | João Gabriel | Criada a partir do mock aprovado |
| 2026-12-30 | Claude (revisão do PR #621) | CB-10; volta o botão "Mensagens"; a lateral começa aberta (os guias do Astro apontam para ela); "Agenda" no painel do lead volta a abrir os compromissos dele, com atalho para a Agenda completa. Conferência: `scripts/agenda-change-professional-check.ts`. |
| 2026-12-30 | Weydson (Claude) | Lista paginada (10 por página, "Por página" com 10/25/50/100, setas no centro); Agenda mais alta; a lateral de agendas **sempre começa recolhida** (não guarda aberta/fechada) e abre sozinha quando um guia do Astro aponta para ela; colunas fixas com alfinete na lista (até 3, salvas por pessoa, padrão da empresa definido pelo Master; migration `20261230120000_agenda_list_pinned_columns`). |
