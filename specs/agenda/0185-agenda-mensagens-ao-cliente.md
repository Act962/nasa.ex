---
id: 0185
titulo: Mensagens automáticas ao cliente da agenda, com status de envio
dominio: agenda
status: em-revisao
autor: João Gabriel
criada: 2026-12-18
atualizada: 2026-12-18
branch: feature/agenda-ui-novas-funcionalidades-20261218
pr:
peso: completa
---

# 0185 — Mensagens automáticas ao cliente da agenda, com status de envio

## 1. Contexto

Quem marca um horário não recebe nada da empresa, e a equipe não sabe se o cliente foi avisado.

O que existe hoje, conferido no código em 2026-12-18:

- **A confirmação ao cliente está desligada em produção.** A função `booking-notification`
  (`src/inngest/functions/booking-notification.ts`) foi tirada do registro do Inngest no commit `f341df323`
  (`src/app/api/inngest/route.ts:254`, linha comentada). Cinco lugares ainda mandam o evento
  `appointment/booking.notification` e nada o consome. Mesmo quando rodava, ela só cobria "agendou" e
  "cancelou", só mandava texto livre (no número oficial com a janela de 24 h fechada, não mandava nada), não
  criava a mensagem no chat e não guardava status.
- **O único lembrete que funciona** é o da IA do atendimento (spec 0084,
  `tracking-chat-ai/lib/appointment-reminder.ts`): vale só para agendamentos marcados pela IA e é configurado
  fora da Agenda.
- **Nada registra o que foi enviado por agendamento.** Sem isso, não há como mostrar "programada, enviada,
  entregue, lida, falhou".
- Os avisos das specs 0167 e 0168 são para a **equipe**, não para o cliente.

Mock aprovado na conversa da sessão (versão "simples", duas telas: Configurar e Acompanhar).

## 2. Objetivo

Cada agenda tem mensagens ao cliente configuráveis (agendou, confirmação, lembrete, remarcou, cancelou), que
saem sozinhas pelo WhatsApp da agenda, e a equipe vê o que vai sair, o que saiu e o que falhou.

### Não-objetivos (fase 1)

- **"Entregue" e "lida" no número não oficial (Uazapi).** O webhook dele não assina `messages_update`; essas
  mensagens ficam como "Enviada". É a fase 2, junto com os tiques do chat.
- **Confirmar o agendamento pelo clique no botão da mensagem.** O clique chega como mensagem no chat; a equipe
  (ou a IA) confirma na tela. Fase 2.
- **Absorver o lembrete da IA (spec 0084).** Nesta fase a tela só avisa quando os dois estão ligados. Fase 3.
- Mensagens de "confirmado", "faltou" e "atendimento finalizado".
- E-mail ao cliente. O e-mail de `booking-notification` também não sai hoje (a função não está registrada).
- Mensagem configurável por agendamento. A configuração é da agenda.
- Gatilho de agendamento no editor de Gatilhos Automáticos.

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | A agenda ganha a aba **"Mensagens ao cliente"** com cinco mensagens fixas, nesta ordem: Agendou, Confirmação, Lembrete, Remarcou, Cancelou. Cada uma tem liga/desliga e "Editar". |
| RF-2 | Agendou, Remarcou e Cancelou saem **na hora** da mudança. Confirmação e Lembrete saem **antes do horário**, com opções fixas: 2 h, 6 h, 1 dia ou 2 dias antes (padrão: Confirmação 1 dia, Lembrete 2 h). |
| RF-3 | Cada mensagem tem um **texto** com as variáveis `{nome}`, `{data}`, `{hora}`, `{agenda}` e `{link_remarcar}`, e uma prévia de como o cliente vê, preenchida com um cliente de exemplo. Toda mensagem nasce com um texto sugerido. |
| RF-4 | Em número **oficial**, cada mensagem pode ter um **modelo aprovado da Meta**, usado quando a conversa está fechada há mais de 24 h. As variáveis do modelo são ligadas às do agendamento pela posição, numa lista que o usuário ajusta ao "trocar" o modelo. Com a conversa aberta, sai o texto. |
| RF-5 | Em número **não oficial**, sai sempre o texto. |
| RF-6 | Toda mensagem programada ou enviada vira um **registro do agendamento** com status: Programada, Enviada, Entregue, Lida, Falhou, Não enviada. Falhou e Não enviada guardam o motivo em português. |
| RF-7 | A mensagem enviada aparece na **conversa do cliente** no chat, como as mensagens das automações. |
| RF-8 | Remarcar cancela as mensagens ainda programadas e programa de novo pelo horário novo. Cancelar ou excluir cancela as programadas. |
| RF-9 | Lead com a tag `sem-lembretes` não recebe Confirmação nem Lembrete (vira "Não enviada", motivo "cliente pediu para não receber lembretes"). Agendou, Remarcou e Cancelou saem, porque informam uma mudança. |
| RF-10 | O "entregue" e o "lida" do WhatsApp **oficial** atualizam o registro (RF-6) pelo webhook que já existe. |
| RF-11 | A tela da Agenda ganha o botão **"Mensagens"**, com o número de falhas de hoje, que abre uma lista com as abas **Hoje**, **Próximos dias** e **Com falha**. Cada linha mostra o horário de envio, o cliente, a mensagem e o status. Falha tem **"Reenviar"**. |
| RF-12 | O detalhe do agendamento mostra a mesma lista, só daquele agendamento. |
| RF-16 | **Enviar na hora**: cada linha mostra quando a mensagem saiu, chegou e foi lida (ou quando vai sair). Programada que passou 10 min da hora sem sair aparece como **Atrasada** e entra na aba **Com problema** (antes "Com falha") e no número do botão, enquanto o atendimento não acontece. "Enviar agora" (programada) e "Reenviar" (falhou) mandam direto pelo servidor, sem o Inngest; a trava do envio impede mandar duas vezes quando a execução agendada acordar depois. |
| RF-13 | A aba avisa quando a agenda não tem WhatsApp conectado no funil ("as mensagens não vão sair") e quando o lembrete da IA (spec 0084) está ligado no mesmo funil ("o cliente pode receber dois lembretes"). |
| RF-14 | A função `booking-notification` e os cinco envios do evento `appointment/booking.notification` são **apagados**. A mensagem "Agendou" desta spec substitui a confirmação deles. |
| RF-15 | **MCP do ÓRBITA**: a Agenda ganha `agenda_get_client_messages`, `agenda_update_client_message` (só modelo aprovado, com uma variável por `{{n}}`), `agenda_list_client_messages` e `agenda_resend_client_message`, mais `agenda_set_appointment_status` (confirmar ou não compareceu, spec 0184). Ver usa `spacetime.view`; mudar e reenviar, `spacetime.edit`. Mesmas funções das telas. |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | Nenhum cron novo. Cada mensagem é uma execução no Inngest que espera até a hora certa (`step.sleepUntil`), como o `org-defaults-appointment-watch`. Estimativa: 1 execução por mensagem; 100 agendamentos/dia com 3 mensagens ligadas ≈ 300 execuções/dia; 10x ≈ 3.000. |
| RNF-2 | Enviar a mesma mensagem duas vezes é impossível: um registro por (agendamento, mensagem, horário de envio) e o envio só acontece se o registro ainda está "Programada". Evento repetido do Inngest não duplica. |
| RNF-3 | Toda consulta é filtrada pela empresa da sessão. As listas são paginadas (até 50 por página). |
| RNF-4 | Falha no envio nunca derruba a gravação do agendamento. |

## 4. Critérios de aceite

- [ ] **CA-1** — Dado uma agenda com "Agendou" ligada e número não oficial, quando um agendamento é criado por qualquer canal (tela, link público, chat público, IA, Astro, MCP), então o cliente recebe o texto com as variáveis preenchidas, a mensagem aparece na conversa e o registro fica "Enviada".
- [ ] **CA-2** — Dado "Confirmação 1 dia antes" ligada, quando um agendamento é criado para daqui a 3 dias, então existe um registro "Programada" para 24 h antes do horário, e ele é enviado nessa hora.
- [ ] **CA-3** — Dado um registro programado, quando o agendamento é remarcado, então o registro antigo vira "Não enviada" (motivo "agendamento remarcado") e um novo é programado pelo horário novo.
- [ ] **CA-4** — Dado um registro programado, quando o agendamento é cancelado, então ele vira "Não enviada" e a mensagem "Cancelou" sai (se ligada).
- [ ] **CA-5** — Dado número oficial com a conversa fechada e modelo aprovado escolhido, quando a mensagem sai, então vai o modelo com as variáveis na ordem configurada; e quando a Meta avisa "entregue" e "lida", o registro muda para Entregue e depois Lida, sem voltar.
- [ ] **CA-6** — Dado número oficial com a conversa fechada e **sem** modelo escolhido, quando chega a hora, então nada é enviado e o registro fica "Não enviada" com o motivo "conversa fechada e sem modelo aprovado".
- [ ] **CA-7** — Dado o mesmo evento de envio entregue duas vezes pelo Inngest, então o cliente recebe uma mensagem só.
- [ ] **CA-8** — Dado lead com a tag `sem-lembretes`, quando chega a hora da Confirmação, então ela fica "Não enviada" com o motivo, e "Agendou" continua saindo.
- [ ] **CA-9** — Dado um registro "Falhou", quando a equipe clica "Reenviar", então sai uma nova tentativa e o status acompanha o resultado.
- [ ] **CA-10** — Dado um usuário de outra empresa, quando ele chama a lista ou o "Reenviar" com o id de um registro desta empresa, então recebe "não encontrado".
- [ ] **CA-11** — Dado uma agenda criada antes desta spec, então todas as mensagens aparecem desligadas e nada é enviado até alguém ligar.
- [ ] **CA-12** — Dado a busca no código, então não existe mais `booking-notification` nem o evento `appointment/booking.notification`.

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | Agendamento marcado depois do momento da Confirmação ou do Lembrete (ex.: marcou hoje para amanhã cedo) | Se ainda faltam **mais de 2 h** para o horário, sai na hora. Senão, "Não enviada" (motivo "marcado em cima da hora"). |
| CB-2 | Envio cairia entre 21:00 e 08:00 no fuso da agenda | Antecipa para as 20:00 do dia anterior. Se isso já passou, aplica o CB-1. |
| CB-3 | Agendamento sem lead ou lead sem telefone | Nenhum registro é criado. |
| CB-4 | Agenda sem WhatsApp conectado no funil, ou número desconectado na hora | "Falhou", motivo "WhatsApp da agenda desconectado". Reenviar fica disponível. |
| CB-5 | Mensagem desligada depois de programada | Na hora do envio o sistema relê a configuração: desligada vira "Não enviada" (motivo "mensagem desligada"). |
| CB-6 | Texto editado depois de programado | Sai o texto atual, lido na hora do envio. |
| CB-7 | Remarcar duas vezes seguidas | Cada remarcação cancela as programadas e cria novas; a espera antiga acorda, vê que o registro não está mais "Programada" e para. |
| CB-8 | Agendamento excluído | Os registros são apagados junto (cascata); a espera acorda, não acha o registro e para. |
| CB-9 | Saldo de Stars acabou | "Falhou", motivo "sem saldo de Stars", como nas automações. |
| CB-10 | Modelo escolhido foi reprovado ou apagado na Meta depois | "Falhou" com o motivo devolvido pela Meta. |
| CB-11 | Agendamento a mais de 6 dias | A espera acorda a cada 6 dias e volta a dormir (limite do plano), como no `appointment-watch`. |
| CB-12 | Cliente respondeu o "Confirmar" do modelo | A resposta chega no chat como qualquer mensagem. O agendamento não muda sozinho na fase 1. |
| CB-13 | Lead já marcado como agendado pelo lembrete da IA (spec 0084) | Os dois lembretes podem sair. A aba avisa (RF-13). |
| CB-14 | Presença já confirmada | O clique em "Confirmar" (tela ou MCP) descarta a Confirmação que ainda não saiu, inclusive a que falhou (motivo "agendamento já confirmado"). O status sozinho não descarta: agendamento feito pela equipe ou pela IA, e o remarcado pelo cliente, já nasce confirmado e recebe a Confirmação. |
| CB-15 | Cliente abre o link depois do cancelamento | A página mostra "Marcar outro horário", que abre a página pública da agenda e cria um agendamento novo. O cancelado não é reaberto. |

## 6. Decisões de design

### D-1 — Duas tabelas novas

- **Escolha**:
  - `AgendaClientMessage`: a configuração. Uma linha por agenda e mensagem, com `@@unique([agendaId, kind])`. Linha ausente = mensagem desligada.
  - `AppointmentMessage`: o registro de cada envio. Tem `appointmentId` com `onDelete: Cascade`, `organizationId` e os índices `(organizationId, scheduledFor)`, `(organizationId, status)` e `(appointmentId)`.
  - Os dois modelos guardam `organizationId`, para a consulta filtrar pela empresa sem depender de join.
- **Alternativas descartadas**:
  - **Colunas na `Agenda`.** Seriam 5 mensagens × ~6 campos, ou seja, uns 30 campos.
  - **Um `Json` na `Agenda`.** O envio lê e valida esses campos, e a regra do projeto barra `Json` para dado validado.
  - **Reaproveitar `Reminder`.** Ele não tem status de entrega, não liga ao agendamento e é uma recorrência genérica do lead.
  - **Reaproveitar `PaymentDunningExecution`.** É da cobrança, ligado a lançamento financeiro.
- **Consequência**:
  - Volume de `AppointmentMessage`: até 5 linhas por agendamento.
  - Retenção: o registro vive enquanto o agendamento existir. Se a tabela crescer demais, o próximo passo é apagar registros com mais de 12 meses (fora desta spec).

### D-2 — Ponto de disparo: `recordAppointmentChange`

- **Escolha**: o programador de mensagens roda dentro do `recordAppointmentChange`
  (`org-defaults/lib/attendance/appointment.ts:169`). Todos os canais já passam por ali ao criar, remarcar,
  cancelar e excluir. Depois do commit, ele grava os registros "Programada" e manda um evento por registro.
- **Alternativa descartada**: mandar um evento em cada canal, como o `booking.notification` fazia. Cinco lugares
  para lembrar, e por isso faltavam remarcar e cancelar pela tela.
- **Consequência**: um canal novo de agendamento que chame o `recordAppointmentChange` ganha as mensagens sem
  mudar nada.

### D-3 — Uma função Inngest por evento, com espera até a hora

- **Escolha**: a função `agenda-client-message-send` recebe o evento `agenda/client-message.send` com
  `{ appointmentMessageId }`, tem `idempotency` pelo id do registro e espera até `scheduledFor`, com saltos de 6
  dias. Na hora, relê o registro, a configuração e o agendamento antes de enviar.
- **Alternativa descartada**: um cron a cada 5 minutos procurando registros vencidos. Seriam 288 execuções por
  dia, a maioria sem nada para fazer (regra S11).
- **Consequência**: as mensagens na hora (Agendou, Remarcou, Cancelou) rodam sem espera.

### D-4 — Envio pelo que as automações já usam

- **Escolha**: envia por `resolveOutboundProvider`, testa a janela com `isFreeFormWindowOpen` e manda o modelo por
  `sendTemplateToLead`; o texto vai pelo caminho equivalente das automações. Assim a mensagem cria o registro
  `Message` no chat e cobra Stars do mesmo jeito.
- **Status**: um aplicador `applyAppointmentMessageStatusUpdates` entra no webhook oficial ao lado do
  `applyDunningStatusUpdates`.

### D-5 — Modelos da Meta sem tabela

- **Escolha**: os modelos continuam vindo da Meta na hora, pelo `loadApprovedTemplates`, que já existe. A configuração guarda:
  - o nome e o idioma do modelo;
  - a lista de variáveis na ordem (`templateParams String[]`, ex.: `["nome","agenda","data_hora"]`).
- **Alternativa descartada**: uma tabela de modelos, que o `docs/whatsapp-oficial-overview.md` §4.8 já adiou para
  a "Fase 10".

### D-6 — Mensagens desligadas por padrão

- **Escolha**: nenhuma agenda existente começa a mandar mensagem depois do deploy.
- **Por quê**: empresas que já avisam o cliente pelos Gatilhos Automáticos ou pela IA receberiam mensagem em
  dobro sem perceber.

## 7. Impacto

- [x] Schema / migration: dois models e dois enums novos (`AgendaClientMessageKind`, `AppointmentMessageStatus`). Migration só adiciona.
- [x] Procedures oRPC:
  - `agenda.clientMessages.list` e `agenda.clientMessages.save`: configuração;
  - `agenda.appointmentMessages.list`, com filtro por período, status e agendamento;
  - `agenda.appointmentMessages.resend`.
- [ ] Realtime: não. A lista recarrega ao abrir e a cada 60 s enquanto aberta.
- [x] Automações (Inngest): entra 1 função (`agenda-client-message-send`) e sai 1 (`booking-notification`, que já não estava registrada). **Depois do deploy, "Resync" do Inngest.**
- [ ] Env vars novas: nenhuma.
- [ ] Breaking change: não. As mensagens começam desligadas (D-6).
- [x] Documentação:
  - `docs/whatsapp-oficial-overview.md`: novo uso de modelo e novo aplicador de status (regra 14);
  - guias do Astro: âncora da aba nova e do botão "Mensagens" (regra 21).

## 8. Plano de testes

O projeto ainda não tem runner de teste (CLAUDE.md, regra 20). A verificação é manual no ambiente local, com o
WhatsApp de teste.

| Critério | Tipo | Como verificar |
| --- | --- | --- |
| CA-1, CA-2 | manual | Ligar as mensagens, criar agendamento pela tela e pelo link público; conferir o WhatsApp, o chat e a lista. Para CA-2, usar "2 h antes" num agendamento de daqui a 3 h. |
| CA-3, CA-4, CA-8 | manual | Remarcar, cancelar e aplicar a tag; conferir os status na lista do agendamento. |
| CA-5, CA-6 | manual | Número oficial de teste com conversa fechada, com e sem modelo. |
| CA-7 | manual | Reenviar o mesmo evento pelo painel do Inngest local; conferir um envio só. |
| CA-9, CA-10 | manual | Reenviar uma falha; chamar a procedure com id de outra empresa. |
| CA-11, CA-12 | manual | Abrir agenda antiga; `grep booking.notification` vazio. |

## 9. Riscos e rollback

- **Mensagem em dobro**: com o lembrete da IA ou com fluxo próprio da empresa. Mitigação:
  - tudo nasce desligado (D-6);
  - aviso na aba (RF-13).
- **Mensagem no horário errado**: pode vir de fuso ou de remarcação. Mitigação:
  - o envio relê o agendamento na hora;
  - registro que não está "Programada" não é enviado.
- **Custo**: Stars por envio, como hoje. Inngest com cerca de 300 execuções/dia no volume atual.
- **Rollback**:
  - desligar as mensagens na aba para o envio parar;
  - se for preciso tirar o código, a migration é só adição: as tabelas podem ficar sem uso até uma migration de remoção separada.

## 10. Changelog da spec

| Data | Autor | Mudança |
| --- | --- | --- |
| 2026-12-18 | João Gabriel | Criada a partir do mock simples aprovado (Configurar + Acompanhar). |
| 2026-12-18 | João Gabriel | RF-15: ferramentas no MCP do ÓRBITA. |
| 2026-12-21 | João Gabriel | RF-16: horários de envio, "Atrasada" e envio na hora sem o Inngest. |
| 2026-12-21 | João Gabriel | Revisão do PR #598: status "Enviando" (só vira "Enviada" depois que o WhatsApp aceita; envio parado volta pelo "Enviar agora"), Agendou/Remarcou não saem depois do cancelamento, "Carregar mais" no painel e espera acima de ~1 ano continua numa execução nova. |
| 2026-12-22 | João Gabriel | CB-14: a Confirmação volta a sair em agendamento que já nasce confirmado. |
| 2026-12-23 | João Gabriel | CB-15: o link da mensagem "Cancelou" leva a marcar outro horário (antes o botão era recusado pelo servidor). |
