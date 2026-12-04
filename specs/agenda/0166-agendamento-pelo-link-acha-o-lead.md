---
id: 0166
titulo: Agendamento pelo link acha o lead, confirma e marca a etiqueta
dominio: agenda
status: implementada
autor: João Gabriel
criada: 2026-12-04
atualizada: 2026-12-04
branch: feature/agenda-agendamento-link-20261204
pr:
peso: leve
---

# 0166 — Agendamento pelo link acha o lead, confirma e marca a etiqueta

## 1. Contexto

No processo comercial da ÓRBITA HUB, o fluxo de boas-vindas do WhatsApp manda o link da agenda do consultor
(`/agenda/<org>/<agenda>`). Lendo o caminho do agendamento pela página pública, três falhas apareceram:

1. **Card duplicado.** `findOrCreateAgendaLead` procurava o lead por telefone exatamente igual. O WhatsApp grava o
   `wa_id` como a Meta manda (muitas vezes sem o 9º dígito, ex.: `558688923098`) e o cliente digita com ele
   (`5586988923098`). Sem igualdade, a agenda criava um segundo lead, sem etiquetas e sem conversa, e o agendamento ia
   para ele.
2. **Sem confirmação.** O aviso `appointment/booking.notification` (WhatsApp e e-mail ao cliente) só era disparado
   pelo chat de agendamento e pela IA do atendimento. Quem marcava pela página não recebia nada.
3. **Etiqueta só em lead novo.** As etiquetas da agenda entravam só no lead criado por ela e sem disparar os gatilhos
   "Lead com Tag". Lead que já existia (o caso do WhatsApp) marcava horário e nada no card mudava.

## 2. Objetivo

Quem marca pelo link cai no card que já existe, recebe a confirmação e ganha as etiquetas da agenda, que disparam os
gatilhos "Lead com Tag".

### Não-objetivos

- Lembrete ao cliente antes do horário ou para quem recebeu o link e não marcou (configuração no FlowAstro, depois).
- Aviso à equipe por código: a equipe é avisada por um gatilho "Lead com Tag" na etiqueta da agenda.
- Unificar todas as comparações de telefone do projeto: só as duas cópias da mesma lógica foram trocadas.

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | `findOrCreateAgendaLead` procura o lead do funil da agenda pelas variantes do telefone (`leadPhoneVariants`: com e sem 55, com e sem o 9º dígito); havendo mais de um, o mais antigo. |
| RF-2 | O agendamento pela página pública dispara `appointment/booking.notification` (`created`), como o chat de agendamento. |
| RF-3 | As etiquetas da agenda entram no lead novo **e** no que já existia, só as que faltam e só depois de gravar o horário, por `applyTagsByAi` (dispara "Lead com Tag"). Falha nas etiquetas não desfaz o agendamento. |
| RF-5 | Cancelou e o lead não tem outro horário ativo nessa agenda: as etiquetas dela saem do lead (`recordAppointmentChange`), para que marcar de novo dispare os gatilhos outra vez. |
| RF-6 | A confirmação por WhatsApp traz o link público do agendamento para remarcar ou cancelar. |
| RF-4 | `leadPhoneVariants` mora em `src/utils/format-phone.ts` e substitui as cópias de `automated-outbound.ts` e `send-dunning-whatsapp.ts`. |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | Nenhuma função Inngest nova: 1 execução de `booking-notification` por agendamento pela página. |

## 4. Critérios de aceite

- [ ] **CA-1** — Dado um lead do WhatsApp com telefone `558688923098`, quando o cliente marca pela página digitando `(86) 98892-3098`, então o agendamento fica nesse lead e nenhum lead novo é criado.
- [ ] **CA-2** — Dado esse agendamento, então o cliente recebe a confirmação no WhatsApp (janela de 24h aberta) e por e-mail, se informou.
- [ ] **CA-3** — Dada uma agenda com a etiqueta "AGENDOU REUNIÃO", quando um lead existente marca, então ele ganha a etiqueta e o gatilho "Lead com Tag" dela roda uma vez; remarcar não roda de novo.
- [ ] **CA-5** — Dado um lead que cancelou o único horário, quando marca de novo, então a etiqueta volta e o gatilho roda outra vez.
- [ ] **CA-6** — Dado um horário ocupado por outro pedido no mesmo instante, então o lead perdedor não ganha a etiqueta.
- [ ] **CA-4** — Dado um telefone sem lead no funil, então o lead é criado como antes, com as etiquetas da agenda.

## 5. Casos de borda

- Dois leads com o mesmo número em grafias diferentes no funil: fica o mais antigo (o que tem a conversa, em geral).
- Número de fora do Brasil: `leadPhoneVariants` mantém o número como veio entre as variantes.
- Janela de 24h fechada no número oficial: a confirmação por WhatsApp é pulada (comportamento já existente do aviso); o e-mail sai.
- Etiqueta arquivada ou removida da agenda: segue a regra atual de `agenda.tags`.

## 9. Riscos e rollback

- **Gatilhos novos:** etiqueta da agenda passa a disparar "Lead com Tag" (antes era gravada em silêncio) e a entrar em lead que já existia. Empresa com gatilho nessas etiquetas verá ele rodar ao agendar. É o comportamento esperado de uma etiqueta.
- **Custo:** a confirmação cobra Stars (`message_send`) por agendamento pela página, como no chat de agendamento.
- **Rollback:** reverter o PR. Não há migration.

## 10. Changelog da spec

- 2026-12-04 — criada e implementada.
- 2026-12-04 — revisão: etiquetas só depois de gravar o horário (também no caminho com `leadId`), saem no cancelamento (RF-5), link de remarcar na confirmação (RF-6). Apagar o agendamento não tira as etiquetas.
