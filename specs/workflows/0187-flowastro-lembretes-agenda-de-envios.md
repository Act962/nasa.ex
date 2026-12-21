---
id: 0187
titulo: Lembretes do FlowAstro — agenda de envios (fase 1)
dominio: workflows
status: em-revisao
autor: João Gabriel
criada: 2026-12-21
atualizada: 2026-12-21
branch: feature/flowastro-central-atendimento-20261221
pr:
peso: leve
---

# 0187 — Lembretes do FlowAstro: agenda de envios (fase 1)

## 1. Contexto

O app tem cerca de 15 sistemas que lembram, cobram ou avisam, espalhados por 7 apps. Para o cliente final saem:

- **Mensagens da agenda** (spec 0185): `AppointmentMessage`, com status, entregue, lida e "Enviar agora".
- **Retornos do lead**: `LeadTrigger` (5 em 5 min), só com `lastError`.
- **Lembretes do chat** e o lembrete de agendamento da IA: `Reminder` + `ReminderOccurrence`.
- **Régua de cobrança** do Financeiro: `PaymentDunningExecution`, com histórico completo. O aviso só ganha registro quando sai; o que vai sair é calculado pela régua (`noticeFireAt`).
- **Aniversário**: fluxo do FlowAstro, uma vez por dia.

Ninguém consegue ver numa tela só o que sai hoje para os clientes nem o que falhou.

## 2. Objetivo

Um lugar só para **ver e agir**: o grupo Lembretes do FlowAstro mostra tudo que sai para o cliente, de todas as origens, numa linha do tempo, com as falhas em destaque. Cada sistema continua funcionando e sendo configurado onde já está.

**Fora do escopo:**
- **Motor novo ou tabela nova.** Juntar os motores fica para depois: o lembrete de agendamento da IA passa para as mensagens da agenda na fase 2, e retornos e lembretes do chat viram um motor só na fase 3, com spec própria.
- **"Enviar agora" nos retornos e nos lembretes do chat:** precisa de procedure nova (fase 2).
- **Editar a régua de cobrança aqui:** ela continua no Financeiro.

## 3. Requisitos

- RF-1. O grupo **Lembretes** do menu lateral tem:
  - **Agenda de envios** (`/flowastro/lembretes`);
  - **Retornos do lead** (`/flowastro/lembretes/retornos`);
  - **Mensagens da agenda** (`/flowastro/lembretes/agenda`);
  - **Cobranças** (`/flowastro/lembretes/cobrancas`, só para quem vê o Financeiro);
  - **Avisos da equipe** (`/flowastro/lembretes/avisos`).
- RF-2. **Agenda de envios**: abas Hoje, Próximos 7 dias, Já enviados (7 dias) e Com falha (7 dias), filtro por origem (Agenda, Retornos, Chat, Cobranças) e números do dia no topo. Cada linha mostra:
  - a hora;
  - o cliente e o que vai ou foi enviado;
  - a origem;
  - o status (programada, enviada, entregue, lida, falhou, não enviada).
- RF-3. **Origens e o que conta como "programado":**
  - **Agenda:** `AppointmentMessage` com status `SCHEDULED`.
  - **Retornos:** `LeadTrigger` ativo com `nextRunAt`.
  - **Chat:** `Reminder` ativo com `nextRemindAt`.
  - **Cobranças:** a próxima etapa da régua de cada conta a receber em aberto, calculada por `noticeFireAt` e sem registro de envio.
- RF-4. **Enviado e falha:**
  - **Agenda:** pelo status.
  - **Retornos:** `lastFiredAt` e `lastError`, tanto ativos quanto desativados.
  - **Chat:** `ReminderOccurrence` com `sent=true`; o chat não registra falha.
  - **Cobranças:** `PaymentDunningExecution`.
- RF-5. **Ações:**
  - **Agenda:** "Enviar agora" em programada ou falha, pela procedure existente (`agenda.appointmentMessages.sendNow`).
  - **Cobranças:** "Abrir no Financeiro", e o "Enviar cobrança agora" continua lá.
  - **Retornos e chat:** "Abrir lead".
- RF-6. **Mensagens da agenda**: lista das agendas, com quantas mensagens estão ligadas e o link "Configurar" para a aba "Mensagens ao cliente" da agenda.
- RF-7. **Avisos da equipe**: atalhos para onde cada aviso é configurado:
  - Agenda;
  - Financeiro › Cobranças;
  - Financeiro › Contábil;
  - Forge › Automação.
- RF-8. **Cobranças** aparecem só para quem tem permissão de ver o Financeiro. O servidor confere; esconder na tela não basta.

## 4. Não funcionais

- **Só leitura e em lotes:** no máximo 100 itens por origem em cada aba, e cada consulta filtrada pela empresa. `Reminder` não tem `organizationId`: o filtro passa pelo tracking ou pelo lead.
- **Sem Inngest novo e sem cron novo.**

## 5. Critérios de aceite

- CA-1. Mensagem da agenda programada para hoje aparece em Hoje, com "Enviar agora". O botão manda e a linha passa para "Enviada".
- CA-2. Retorno do lead que falhou de vez (lead sem telefone) aparece em Com falha, com o motivo.
- CA-3. Quem não vê o Financeiro não vê cobranças, nem na lista nem no filtro, e a procedure não devolve cobranças para essa pessoa.
- CA-4. Conta a receber com régua ativa e a etapa D-1 amanhã aparece em Próximos 7 dias como cobrança programada.

## 6. Changelog

| Data | Autor | Mudança |
| --- | --- | --- |
| 2026-12-21 | João Gabriel | Criação. |
