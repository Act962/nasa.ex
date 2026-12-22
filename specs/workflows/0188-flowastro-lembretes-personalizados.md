---
id: 0188
titulo: Lembretes personalizados no FlowAstro
dominio: workflows
status: em-revisao
autor: João Gabriel
criada: 2026-12-21
atualizada: 2026-12-21
branch: feature/flowastro-central-atendimento-20261221
pr:
peso: completa
---

# 0188 — Lembretes personalizados no FlowAstro

## 1. Contexto

A empresa quer programar as próprias mensagens: para um cliente, para a equipe ("nós") ou para qualquer número, por número oficial ou não oficial, uma vez ou repetindo. No número oficial, fora da janela de 24 h, a mensagem só sai com modelo aprovado da Meta.

O app já tem um motor que faz quase tudo, o lembrete do chat (`Reminder`):

- tem mensagem, repetição (uma vez, toda semana, a cada 15 dias, todo mês), horário e telefone de destino;
- escolhe o número que envia;
- espera a hora no Inngest (`process-reminder`, por evento com `sleepUntil`, sem cron).

O que falta nele:

| Falta | Hoje |
| --- | --- |
| **Falha visível** | Só vai para o log (`console.warn`). `ReminderOccurrence` guarda só `sent: boolean`. |
| **Modelo da Meta por lembrete** | Um modelo só, o do "lembrete" da IA do funil. |
| **Vários destinatários** | Um telefone (`notifyPhone`). |
| **Empresa** | `Reminder` não tem `organizationId`: a lista atual não filtra por empresa. |
| **Envio perdido** | Se o evento do Inngest se perde, o lembrete para sem aviso. |

## 2. Objetivo

Em **FlowAstro › Lembretes › Meus lembretes**, a empresa cria, liga, desliga, edita e exclui lembretes personalizados. Cada envio, para cada destinatário, fica registrado com status (programado, enviando, enviado, entregue, lido, falhou, não enviado) e motivo. Os que falharam ou se atrasaram têm "Enviar agora".

**Fora do escopo:**
- **E-mail.**
- **Migrar os lembretes do chat e da IA da agenda para esta tela.** Eles continuam no mesmo motor, com o caminho de envio de hoje; só passam a gravar o status do envio.
- **Escopo por empresa na lista antiga do chat (`reminder.list`)**, que hoje não filtra pela empresa. É um problema que já existe: fica como tarefa separada.

## 3. Decisões

- **D-1. Sem tabela nova.** O lembrete personalizado é um `Reminder` com `organizationId` e `recipientPhones` preenchidos. Colunas novas:
  - em `Reminder`: `organizationId`, `title`, `recipientPhones`, `templateName`, `templateLanguage` e `templateParams`;
  - em `ReminderOccurrence`: `recipientPhone`, `recipientName`, `status`, `reason`, `externalMessageId`, `attempts`, `deliveredAt`, `readAt` e `updatedAt`.
- **D-2. Uma ocorrência por destinatário e por horário**, com unicidade em (`reminderId`, `scheduledAt`, `recipientPhone`). As ocorrências da **próxima** vez são criadas quando o lembrete é salvo e a cada avanço. Assim o que vai sair já aparece na Agenda de envios, e um envio que o Inngest perdeu fica visível como "Atrasado".
- **D-3. Mesma função do Inngest** (`process-reminder`). Para lembrete personalizado, ela:
  1. dorme até a hora;
  2. confere se o horário ainda é o mesmo (lembrete editado ou enviado à mão antes → encerra);
  3. entrega as ocorrências programadas;
  4. avança para a próxima vez.

  Sem função nova e sem cron.
- **D-4. Entrega em um lugar só** (`deliverReminderOccurrence`), usado pelo Inngest e pelo "Enviar agora":
  - pega a ocorrência de forma atômica (programada → enviando), para nunca enviar duas vezes;
  - depois que o WhatsApp aceitou, nunca vira "Falhou";
  - escolhe o tipo de envio:
    - **não oficial ou janela de 24 h aberta:** texto;
    - **oficial com janela fechada:** o modelo escolhido; sem modelo escolhido, a ocorrência fica "Não enviada", com o motivo;
  - cobra a Star logo antes do envio, como as mensagens da agenda.
- **D-5. Destinatários:**
  - **Um cliente:** o telefone do lead, e o `leadId` fica salvo;
  - **Equipe:** membros da empresa com telefone no perfil;
  - **Outro número:** digitado.

  No máximo 10 destinatários. A variável `{nome}` sai com o nome do lead ou do membro; em número avulso, com o nome do lead da empresa que tem aquele telefone. Sem nome conhecido, o texto livre sai sem a saudação vazia ("Olá!") e o modelo da Meta usa "cliente", porque a Meta recusa variável vazia.
- **D-6. Variáveis:** `{nome}`, `{data}` e `{hora}` (data e hora do envio, em Brasília). O modelo da Meta liga cada `{{n}}` a uma delas.
- **D-7. Status da Meta** ("entregue", "lida", "falhou") pelo webhook oficial, como nas mensagens da agenda.
- **D-8. Migration:**
  - `organizationId` dos lembretes antigos vem do funil, do lead ou da ação. Os que não têm nenhum dos três ficam sem empresa e não aparecem nas telas novas.
  - Ocorrências antigas ficam `SENT` quando `sent=true`, senão `SKIPPED`.

## 4. Requisitos

- RF-1. Item **Meus lembretes** é o primeiro do grupo Lembretes, e clicar em "Lembretes" abre ele.
- RF-2. A lista mostra os ligados e os desligados. Cada linha tem:
  - título, repetição, destinatários e número que envia;
  - o último status ou o próximo envio;
  - interruptor de ligar e desligar;
  - "Enviar agora" quando há falha ou atraso.
- RF-3. O formulário abre em **janela no centro da tela**, não em painel lateral, e usa os componentes do shadcn (Select, Input, Textarea). Campos:
  - título;
  - para quem;
  - número que envia;
  - mensagem;
  - modelo da Meta, só quando o número é oficial;
  - quando (uma vez com data, ou repetindo, com a hora).
- RF-4. A Agenda de envios (spec 0187) mostra as ocorrências dos lembretes personalizados, com status e "Enviar agora".
- RF-5. **Desligar** apaga as ocorrências que ainda não saíram, porque elas nunca viraram envio e assim não bloqueiam a mesma vez ao religar. **Ligar** programa a próxima vez, se a data ainda não passou. **Editar** refaz as ocorrências programadas. **Excluir** apaga o lembrete e o histórico.
- RF-6. Toda leitura e escrita filtra pela empresa e exige a permissão do FlowAstro: ver para listar, editar para mudar.
- RF-7. O MCP do ÓRBITA (app FlowAstro) faz o mesmo que a tela, pelas mesmas funções: `flowastro_get_reminder_options`, `flowastro_search_reminder_leads`, `flowastro_list_reminder_templates`, `flowastro_list_reminders`, `flowastro_save_reminder` (cria ou altera só o que muda; destinatário por cliente, equipe ou telefones), `flowastro_set_reminder_active`, `flowastro_delete_reminder` e `flowastro_send_reminder_now`. A central ganha `flowastro_get_overview`, `flowastro_list_send_schedule`, `flowastro_list_lead_followups` e `flowastro_list_agenda_messages`. A IA confirma com o usuário antes de criar, ligar, desligar, enviar ou apagar; o modelo da Meta é conferido (aprovado e com uma variável por `{{n}}`) e o idioma dele é gravado. `flowastro_create_template` manda um modelo novo para a aprovação da Meta pela mesma função da tela de Campanhas, depois de o usuário confirmar o texto.

## 5. Não funcionais

- **Inngest:** uma execução por horário de envio, não por destinatário. Com 50 lembretes por dia, cerca de 50 execuções.
- **Sem cron novo.**
- **Envio perdido:** fica visível na tela, sem varredura.

## 6. Critérios de aceite

- CA-1. Um lembrete para 2 números cria 2 ocorrências programadas, e as duas aparecem na Agenda de envios.
- CA-2. No número oficial, com janela fechada e sem modelo, a ocorrência fica "Não enviada" com o motivo, e nada sai.
- CA-3. Falha do provedor antes de aceitar a mensagem vira "Falhou" com o motivo, e "Enviar agora" tenta de novo.
- CA-4. "Enviar agora" duas vezes seguidas manda uma mensagem só.
- CA-5. Editar o horário faz a execução antiga do Inngest encerrar sem enviar.
- CA-6. Um usuário de outra empresa não lista, não altera e não envia lembrete desta empresa passando o id.

## 7. Changelog

| Data | Autor | Mudança |
| --- | --- | --- |
| 2026-12-21 | João Gabriel | Criação. |
| 2026-12-21 | João Gabriel | RF-5: desligar apaga as ocorrências programadas em vez de marcá-las como "Não enviada". |
| 2026-12-21 | João Gabriel | RF-7: ferramentas do MCP para os lembretes e a central. |
| 2026-12-22 | João Gabriel | D-5: número avulso busca o nome pelo telefone; sem nome, não sai mais "Olá, !". |
