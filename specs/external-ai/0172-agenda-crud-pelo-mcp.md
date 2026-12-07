---
id: 0172
titulo: Concluir, editar compromisso e bloquear dia da Agenda pelo MCP do ÓRBITA
dominio: external-ai
status: implementada
autor: João Gabriel
criada: 2026-12-07
atualizada: 2026-12-07
branch: feature/external-ai-mcp-agenda-crud-20261207
pr:
peso: leve
---

# 0172 — Concluir, editar compromisso e bloquear dia da Agenda pelo MCP do ÓRBITA

## 1. Contexto

A spec 0146 deu à IA ver horários livres e compromissos, marcar, remarcar e cancelar. Faltam três coisas do dia a dia
que a tela faz: marcar o compromisso como realizado, corrigir título, observação e tipo (online ou presencial) e
bloquear ou liberar um dia ("não atendo dia 24").

## 2. Objetivo

A IA conclui e edita compromissos e bloqueia ou libera dias da agenda, pelas mesmas funções da tela e com a permissão
do app Agenda.

### Não-objetivos

- Apagar compromisso de vez: cancelar já libera o horário e mantém o histórico do lead.
- Marcar "não compareceu": hoje só o atendimento automático faz isso, e não existe regra de coluna para esse caso.
- Configurar a agenda (criar, expediente, duração, responsáveis, avisos): fica na tela.

## 3. Requisitos

- **RF-1 — Ferramentas novas** (todas com `spacetime.edit`):

  | Ferramenta | O que faz |
  | --- | --- |
  | `agenda_complete_appointment` | Marca como realizado; o lead vai para a coluna de "concluído" da agenda, se houver |
  | `agenda_update_appointment` | Título, observação e tipo (online ou presencial) |
  | `agenda_set_date_blocked` | Bloqueia ou libera um dia da agenda |

- **RF-2 — Regras únicas**: concluir, editar e bloquear saem das rotas da tela para `appointment-commands.ts` e
  `agenda-date-commands.ts`; as rotas viram chamadas finas.
- **RF-3 — Bloquear dia com compromisso**: bloquear não cancela o que já está marcado; a resposta lista os compromissos
  do dia para a IA perguntar se deve cancelar.
- **RF-4 — Registro**: toda ação entra no histórico com `(via <nome da IA>)`.

## 4. Critérios de aceite

- **CA-1**: concluir muda o status para realizado; cancelado ou já concluído é recusado.
- **CA-2**: editar título, observação e tipo aparece em `agenda_list_appointments`.
- **CA-3**: bloquear o dia tira os horários dele de `agenda_list_free_slots`; liberar devolve.
- **CA-4**: bloquear dia com compromisso avisa quais compromissos continuam marcados.
- **CA-5**: papel sem `edit` na Agenda recebe recusa; agenda de outra empresa é recusada.

## 5. Decisões

- **D-1 — Extrair em vez de copiar**: como nas specs 0170, 0171, 0173 e 0174, o MCP usa as funções da tela e soma o escopo da
  conexão e a permissão do app.

## 6. Correção no caminho

- A rota da tela que bloqueia dia (`agenda.dateOverrides.toggle`) não conferia a empresa da agenda: qualquer pessoa
  logada bloqueava dia de agenda de outra empresa passando o id. Passa a conferir, porque a rota vira chamada do
  comando, que exige a empresa.

## 7. Dívida e pendências

- As rotas da tela de concluir, editar e bloquear conferem a empresa, mas não o papel no app Agenda.

## Changelog

- 2026-12-07 — criada.
- 2026-12-07 — implementada. Renomear e mudar o tipo pela tela passam a entrar no histórico (antes não entravam).
  Teste ponta a ponta no banco local: CA-1 a CA-5 passando, inclusive o lead indo para a coluna de "concluído".
- 2026-12-07 — ajustes da revisão: concluir só grava se o status ainda permitir (duas chamadas juntas não movem o lead
  duas vezes); o histórico só registra bloqueio e edição quando algo muda; data que não existe (2026-02-31) é recusada;
  pelo MCP, compromisso que ainda não começou não pode ser concluído (a tela continua permitindo).
