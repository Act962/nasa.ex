---
id: 0167
titulo: Agenda move o lead e avisa a equipe, cada um ligado por opção
dominio: agenda
status: implementada
autor: João Gabriel
criada: 2026-12-04
atualizada: 2026-12-04
branch: feature/agenda-configuracao-avisos-20261204
pr:
peso: completa
---

# 0167 — Agenda move o lead e avisa a equipe, cada um ligado por opção

## 1. Contexto

Quando o cliente marca, remarca ou cancela um horário (página pública, chat de agendamento, IA do WhatsApp), a equipe
**não fica sabendo**: nenhum aviso sai para ela. O único jeito hoje é montar um fluxo "Lead com Tag" na etiqueta da
agenda, o que depende de alguém lembrar de criar o fluxo e de o Inngest rodar na hora.

O card do lead também não acompanha o agendamento: cancelou, continua na coluna de agendados; remarcou, não volta. A
equipe arrasta à mão ou monta um fluxo para cada caso.

Apareceu no processo comercial da ÓRBITA HUB (lead do WhatsApp marca reunião com o consultor pela agenda), mas vale
para toda empresa que usa a agenda.

## 2. Objetivo

Na configuração de cada agenda, a empresa escolhe, com opções desligadas por padrão, para qual coluna o lead vai a cada
mudança do agendamento e quem da equipe é avisado, por quais canais.

### Não-objetivos

- Lembrete ao **cliente** antes do horário (já existe pelo aviso do agendamento e pelo FlowAstro).
- Escolher membros avulsos por agenda: o aviso vai para os **responsáveis da agenda**, que já existem.
- Mensagem do aviso editável pela empresa: texto fixo nesta versão.
- Mover o lead para outro funil: a coluna é sempre do funil da agenda.
- Substituir os fluxos "Lead com Tag": continuam valendo para o que é próprio de cada empresa.

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | A aba "Fluxo" da agenda ganha "Movimentação do lead": ao **marcar**, **remarcar**, **cancelar** e **concluir**, mover para uma coluna do funil da agenda ou "Não mover" (padrão). |
| RF-2 | A movimentação usa `moveLeadToStage` (histórico, board em tempo real e gatilhos "Lead movido" do destino) e vale para qualquer caminho de agendamento e qualquer autor, porque roda em `recordAppointmentChange`. |
| RF-3 | Só move lead que está no funil da agenda. Lead já na coluna escolhida não gera evento. |
| RF-4 | Cancelar só move se o lead não tem outro horário ativo nessa agenda (mesma regra de RF-5 da spec 0166). |
| RF-5 | Nova aba "Avisos" com um toggle por mudança: **marcou**, **remarcou**, **cancelou**. Todos desligados nas agendas que já existem. |
| RF-6 | Quem recebe: responsáveis da agenda; sem nenhum, o responsável pelo lead; sem ele, os administradores da empresa. Quem fez a mudança não é avisado. |
| RF-7 | Canais: sino e push sempre que o aviso está ligado; **WhatsApp** e **e-mail** são toggles próprios, desligados por padrão. |
| RF-8 | O aviso traz nome do lead, agenda, data e hora (e o horário anterior, ao remarcar) e o link do lead. |
| RF-9 | WhatsApp sai pelo número do funil da agenda, oficial ou não, para o telefone do membro (perfil ou número liberado no Astro), pelo mesmo envio isolado do "Avisar a equipe" do FlowAstro: confere a janela de 24h, não grava em conversa e cobra Stars (`message_send`). Janela fechada ou membro sem telefone: o WhatsApp é pulado e os outros canais saem. |
| RF-10 | E-mail sai pelo Resend para o e-mail da conta do membro. |
| RF-11 | Cada coluna escolhida é conferida no servidor: precisa ser do funil da agenda. Trocar o funil da agenda limpa as colunas escolhidas. |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | Nenhuma função ou cron novo no Inngest: aviso e movimentação rodam na hora, depois de gravar o horário. |
| RNF-2 | Falha em mover ou avisar nunca desfaz nem trava o agendamento (best-effort com log). |
| RNF-3 | Sem tabela nova: colunas tipadas no `Agenda` (sem `Json`). |

## 4. Critérios de aceite

- [ ] **CA-1** — Dada uma agenda com "Ao cancelar → Perdido", quando o cliente cancela pela página o único horário, então o lead vai para "Perdido" e os gatilhos "Lead movido" dessa coluna rodam.
- [ ] **CA-2** — Dada a mesma agenda, quando o lead tem outro horário ativo nela e cancela um, então ele não se move.
- [ ] **CA-3** — Dada "Ao remarcar → AGENDAMENTO", quando o cliente remarca, então o lead volta para AGENDAMENTO.
- [ ] **CA-4** — Dada uma agenda sem nada configurado, quando o cliente marca, remarca ou cancela, então nada muda em relação a hoje.
- [ ] **CA-5** — Dado "Avisar quando marcou" ligado e a agenda com o Weydson como responsável, quando o cliente marca pela página, então o Weydson recebe sino e push com nome, data e hora.
- [ ] **CA-6** — Dado também o WhatsApp ligado e a janela de 24h do Weydson aberta com o número da agenda, então ele recebe o aviso no WhatsApp por esse número, fora da conversa de atendimento; com a janela fechada (número oficial), recebe só sino e push.
- [ ] **CA-7** — Dado o e-mail ligado, então o aviso chega no e-mail da conta do Weydson.
- [ ] **CA-8** — Quando o próprio Weydson cancela pela tela, então ele não recebe aviso, e o lead ainda se move conforme RF-1.
- [ ] **CA-9** — Dada uma coluna de outro funil enviada à atualização da agenda, então o servidor recusa.

## 5. Casos de borda

- Coluna apagada depois de escolhida: o campo vira nulo (`onDelete: SetNull`) e a agenda deixa de mover nesse caso.
- Lead movido para outro funil depois de marcar: não se move (RF-3).
- Agendamento sem lead (criado pela tela sem cliente): não move nem avisa.
- Remarcar e cancelar pelo link público têm o cliente como autor: avisa todos os destinatários.
- Membro removido da empresa continua como responsável da agenda: filtrado pelos membros atuais.

## 6. Desenho

### Schema (`Agenda`, migration aditiva)

| Coluna | Tipo | Padrão |
| --- | --- | --- |
| `booked_status_id`, `rescheduled_status_id`, `cancelled_status_id`, `done_status_id` | `String?` → `Status`, `onDelete: SetNull` | nulo |
| `notify_on_booked`, `notify_on_rescheduled`, `notify_on_cancelled` | `Boolean` | `false` |
| `notify_by_whatsapp`, `notify_by_email` | `Boolean` | `false` |

Por que colunas e não tabela: são 1:1 com a agenda, sem ciclo de vida próprio. Por que não `Json`: a coluna precisa de
chave estrangeira e o servidor confere cada valor.

### Código

- `src/features/agenda/server/agenda-rules.ts` (novo): `applyAgendaRules({ appointmentId, change, actorId, previousStartsAt })` lê a agenda uma vez, move o lead (RF-1 a RF-4) e avisa (RF-5 a RF-10).
- `recordAppointmentChange` chama `applyAgendaRules` no começo, antes do `isAttendanceStateEnabled`, para valer em todas as empresas.
- `agenda.update` e a consulta da agenda passam a ler e gravar os campos novos, com a checagem de RF-11.
- Tela: seção "Movimentação do lead" em `workflow.tsx` e aba nova "Avisos" (`notifications.tsx`) em `editor-agenda.tsx`.

## 7. Decisões

- **D-1** Sem Inngest (RNF-1): mover e avisar leva menos de 2 s e não precisa de retry; o pedido do dev foi não depender da fila para o aviso chegar.
- **D-2** WhatsApp pelo número do funil da agenda (RF-9), reaproveitando o envio do "Avisar a equipe" do FlowAstro (spec 0156), extraído para `team-notice-whatsapp.ts`. No número oficial o membro precisa ter escrito ao número nas últimas 24h; sem template reserva nesta versão.
- **D-3** Opções desligadas por padrão (RF-5): ninguém passa a receber aviso ou ver lead andando sozinho sem ter ligado.

## 9. Riscos e rollback

- **Latência:** a página pública espera mover e avisar antes de responder (e-mail e WhatsApp por destinatário). Com 1 a 3 responsáveis, poucos segundos no pior caso.
- **WhatsApp no número oficial depende da janela de 24h** do membro com o número da agenda; fechada, só sino, push e e-mail. A tela deixa isso escrito. Cada aviso por WhatsApp cobra Stars.
- **Gatilhos "Lead movido"** passam a rodar quando a agenda move o lead. É o comportamento esperado e só acontece em quem ligou.
- **Rollback:** reverter o PR. A migration só adiciona colunas com padrão; apagar as colunas fica para uma migration separada, se a funcionalidade sair.

## 10. Changelog da spec

- 2026-12-04 — criada.
- 2026-12-04 — WhatsApp pelo número do funil da agenda (oficial ou não, com janela de 24h), reaproveitando o envio do FlowAstro (RF-9, D-2, CA-6).
- 2026-12-04 — implementada. Exclusão de agendamento (`deleted`) não move nem avisa: o horário já não existe para ler a agenda.
