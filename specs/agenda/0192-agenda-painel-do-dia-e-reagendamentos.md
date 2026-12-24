---
id: 0192
titulo: Painel do dia (chegada e sala) e lista de reagendamentos na Agenda
dominio: agenda
status: em implementação
autor: Weydson
criada: 2026-12-23
atualizada: 2026-12-23
branch: feature/W-agenda-painel-do-dia-20261223
pr:
peso: completa
---

# 0192 — Painel do dia (chegada e sala) e lista de reagendamentos na Agenda

## 1. Contexto

Clínicas como a EN CLINIC coordenam o dia em grupos de WhatsApp, fora do ÓRBITA. Em 23/12/2026 lemos
cerca de 2 mil mensagens de cinco grupos da clínica (novembro e dezembro), sem guardar dados de
pacientes. O trabalho se repete em quatro fluxos:

- **Fila do dia** ("Bastidores Retornos", "Bastidores EN Experience", 15 e 17 pessoas). A recepção
  escreve "FULANA CHEGOU – RET"; a enfermagem responde "pronta no P2", "pronta na C1"; pergunta
  "quem é a próxima?", "chegou mais alguém?". Frase que se repete várias vezes por dia: **"Liguei e o
  Dr. Edson não atendeu, avisem ele por favor"**. A enfermagem também digita no grupo e-mail, data
  de nascimento e altura da paciente para a bioimpedância, e pede os itens a aplicar ou entregar
  ("para Fulana 02 ampolas de ferro e 01 ácido", "duas fitas de 60 cm"), que depois viram cobrança.
- **Desfecho da consulta e retornos** ("Retornos Consultas/pós op…", 20 pessoas). Depois de cada
  consulta, quem estava na sala posta à mão: **"Fulana — Próximo retorno: 22/01/27 — Obs: nesse dia
  vai avaliar o glúteo"**, ou **"Alta"**, ou "Dr. indicou consulta com a Dra. Marcela", ou "preparar
  orçamento". A equipe de agendamento lê, marca "no sistema" e responde com ✅. As cobranças da
  gestão mostram o problema: *"se vocês não colocarem ✅ fica difícil saber se executaram"*, *"no
  grupo ninguém vê e a paciente pode ficar esquecida"*, *"coloquem sempre nome e sobrenome"*.
- **Conferência diária**: todo dia o financeiro manda a **"Conferência de atendimento"**, um PDF
  montado à mão com, por profissional, as pacientes que **faltaram**, que **desmarcaram e não
  remarcaram** ou que estão **sem a próxima sessão marcada** ("Prox drenagem?", "Prox CMSLIM?",
  "Prox ret?"), e pede "preciso dessa conferência". O de 23/12 tinha 47 pacientes em 8 profissionais.
- **Documentos e pagamentos** ("Receituários", "Financeiro Dr Edson Neto"): a enfermagem dita a
  receita ou o pedido de exame, a recepção monta o PDF com o nome da paciente (≈ 220 PDFs em 3
  semanas); o financeiro registra cada pagamento com a paciente e o que foi pago (consulta, pacote de
  sessões, medicação, cinta). **Ficam fora desta spec** (ver Não-objetivos).

A equipe cita **"o sistema"** como o lugar onde a agenda e o prontuário ficam hoje ("coloquei no
sistema", "anexado no sistema"). Ver pendência P-1.

O ÓRBITA já tem o que precisa para as duas coisas: cada profissional é uma **Agenda**, cada consulta é
um **Appointment** ligado ao lead, e a spec 0184 deu a visão **Dia** com uma coluna por agenda. Falta
(1) registrar a chegada e a sala na própria consulta e avisar o profissional, e (2) gerar a lista de
reagendamento a partir dos agendamentos, em vez de montá-la à mão.

A clínica decidiu usar **só números com API oficial**. A API oficial de grupos da Meta aceita no máximo
8 pessoas por grupo, então os grupos não entram no chat do ÓRBITA: eles precisam ser substituídos por
telas. Esta é a primeira.

## 2. Objetivo

A recepção marca a chegada da paciente na Agenda, a enfermagem marca a sala, o profissional recebe o
aviso na hora, e a equipe vê o dia inteiro numa tela que atualiza sozinha. Ao concluir a consulta,
quem estava na sala registra o desfecho (próximo retorno, alta, indicação). Uma lista "A reagendar"
mostra, por agenda, quem faltou, desmarcou sem remarcar ou tem retorno indicado e ainda não marcado,
e some sozinha quando a paciente é agendada: o ✅ manual deixa de existir.

### Não-objetivos

- Chat interno da equipe ou substituto dos grupos gerais ("Empresa", "Dia a dia").
- Receitas, exames e atestados (grupo "Receituários"): spec própria depois. Receita médica tem
  regra própria (assinatura do médico; receita de controle especial não pode ser só PDF).
- Financeiro da consulta, itens aplicados ("02 ampolas de ferro") e cobrança (grupo "Financeiro"):
  spec própria, depois da correção de permissão das propostas do Forge.
- Pacote de sessões com saldo ("intra + 15 sessões", "faltam 3 drenagens"). A lista usa o retorno
  indicado e "não tem próximo agendamento"; o saldo do pacote vem com a spec do financeiro.
- Dados da bioimpedância (e-mail, nascimento, altura): já estão no lead; integrar o aparelho fica fora.
- Mensagem automática para a paciente sobre falta ou reagendamento. A lista é para a equipe agir.
- Cron ou função nova no Inngest. Nada aqui é assíncrono (D-4).

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | No card do agendamento da visão Dia (spec 0184) aparecem as ações **Chegou**, **Na sala** e **Em atendimento**, nessa ordem; **Concluir** e **Não compareceu** seguem como hoje. |
| RF-2 | **Chegou** grava a hora da chegada. O card mostra "Chegou 14:16" e há quanto tempo a paciente espera. |
| RF-3 | **Na sala** confirma a sala da consulta (já escolhida ao agendar, RF-16) ou permite trocá-la por outra **livre** naquele horário, e grava a hora. |
| RF-4 | Ao marcar **Na sala**, os responsáveis da agenda (`AgendaResponsible`) recebem aviso no sino e por push: "Fulana pronta na sala P2". |
| RF-5 | **Em atendimento** grava a hora e tira o card do "aguardando". |
| RF-6 | Cada ação pode ser desfeita no mesmo dia (volta ao passo anterior), para corrigir clique errado. |
| RF-7 | ~~Resumo do dia no topo~~ — **retirado em 2026-12-24** a pedido do Weydson: os 5 contadores poluíam a tela. A chegada e a espera continuam no card. |
| RF-8 | A visão Dia atualiza sozinha para todos que estão com ela aberta quando alguém muda um estado (sem recarregar). |
| RF-9 | Cada ação entra no histórico do lead ("Chegou à recepção", "Na sala P2"), com quem fez e quando. |
| RF-9a | **Concluir** abre o **desfecho da consulta** (opcional, uma tela curta): próximo retorno (data ou "em X dias/semanas", presencial ou online), **alta**, indicação de outra agenda/profissional ("consulta com a Dra. Marcela"), pedido de orçamento e observação. Grava na própria consulta e no histórico do lead. |
| RF-9b | O desfecho aparece para a equipe de agendamento na lista "A reagendar" (RF-10), com a observação. Quando o retorno indicado é marcado, o item some: ninguém precisa responder ✅. |
| RF-9c | **Alta** encerra a paciente naquela agenda: ela não entra em "Sem próximo horário" dali em diante, até ter um novo agendamento. |
| RF-10 | Nova aba **"A reagendar"** na Agenda, agrupada por agenda (profissional), com quatro motivos: **Retorno indicado** (desfecho com data de retorno e nenhum agendamento futuro na agenda indicada; mostra a data sugerida e a observação), **Faltou** (status `NO_SHOW`), **Desmarcou** (status `CANCELLED`) e **Sem próximo horário** (último agendamento `DONE` sem desfecho, sem alta e sem agendamento futuro na agenda). |
| RF-11 | Um item só aparece se a paciente **não tem agendamento futuro** naquela agenda. Marcou de novo, sai da lista sozinho. |
| RF-12 | Período padrão da lista: últimos 30 dias (data do agendamento que gerou o motivo). Dá para mudar para 7, 60 ou 90. |
| RF-13 | Cada item tem: abrir a conversa da paciente, **Reagendar** (abre "Novo agendamento" já com a paciente e a agenda) e **Dispensar** (com motivo curto: "não quer mais", "concluiu o tratamento", "outro"). Dispensado não volta para o mesmo agendamento de origem. |
| RF-14 | Botão **Baixar PDF** da lista, no formato do documento que a clínica já usa (profissional em destaque, uma linha por paciente com o motivo). |
| RF-15 | Só aparece agenda que a pessoa pode ver (mesma regra da visão Dia). |
| RF-16 | **Salas da clínica**: lista cadastrada pela empresa (EN CLINIC: C1, C2, C3, C4, C5, P1, P2), com ativar/desativar. Ao criar ou remarcar um agendamento pela equipe, a assessora escolhe a sala. |
| RF-17 | **Sala ocupada não pode ser marcada.** Ao criar, remarcar ou trocar a sala, o ÓRBITA recusa se já houver agendamento não cancelado **na mesma sala** com horário que se sobreponha, e mostra quem está lá ("C1 ocupada das 14:00 às 14:30 por Fulana, Dr. Edson"). Vale junto com a trava que já existe para o **mesmo profissional** (mesma agenda). |
| RF-18 | Na escolha de horário, as salas ocupadas aparecem desabilitadas, para a assessora nem tentar. |
| RF-19 | Agendamento feito pela Ana ou pelo link público entra **sem sala**; a sala é escolhida depois pela equipe (com a mesma trava). O painel destaca as consultas de hoje ainda sem sala. |
| RF-20 | **Especialidade na agenda** (campo que já existe): "Cirurgia plástica", "Dermatologia", "Ginecologia"… **Procedimentos no agendamento**: ao agendar, a assessora marca um ou mais procedimentos (EN CLINIC: Bioimpedância, SPA SOZO, SPA RUACH, Injetáveis, além dos procedimentos que já são etiquetas da clínica, como CMSlim, Botox e Morpheus). Eles aparecem no card e na ficha. |
| RF-21 | **Filtros** da visão Dia/Semana/Mês: por especialista (agenda), especialidade, procedimento e sala. |
| RF-22 | **Visão por sala**: na visão Dia, alternar entre colunas **por profissional** (como hoje) e **por sala** (C1…P2 lado a lado). |
| RF-23 | **Card mais legível**: horário em destaque e inteiro (hoje sai cortado no card curto), nome da paciente, sala, profissional e os procedimentos (com a cor da etiqueta). Em card de 30 min o horário nunca é cortado; se faltar espaço, some o que vem depois dele. |
| RF-24 | **Ver ficha da paciente** no card e no detalhe do agendamento: abre o lead com fichas preenchidas, anexos, histórico e desfechos anteriores (RF-9a). O prontuário clínico antigo do SmartClinic não entra (P-1). |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | A lista "A reagendar" responde em menos de 1 s com 50 agendas e 20 mil agendamentos no período (consulta única com índices; sem consulta por paciente). |
| RNF-2 | O painel não mostra nenhum dado clínico ou financeiro: só nome, agenda, horário, sala e os horários de chegada. |
| RNF-3 | Funciona com 2 ou mais instâncias do app: o tempo real vai pelo Pusher, nada fica na memória do processo. |

## 4. Critérios de aceite

- [ ] **CA-1** — Dado um agendamento de hoje "Confirmado", quando a recepção clica em **Chegou**, então o card mostra "Chegou HH:MM" e o resumo soma 1 em "na recepção" para todos com a tela aberta, sem recarregar.
- [ ] **CA-2** — Dado um agendamento com chegada, quando a enfermagem marca **Na sala** com "P2", então os responsáveis da agenda recebem "Fulana pronta na sala P2" no sino e por push, e o histórico do lead registra a ação.
- [ ] **CA-3** — Dado um agendamento sem chegada, quando alguém tenta **Na sala**, então a ação pede a chegada antes (ou marca as duas juntas, ver D-3) e nunca fica com sala sem chegada.
- [ ] **CA-4** — Dado um clique errado em **Chegou**, quando a pessoa desfaz, então a hora de chegada some e o resumo volta ao número anterior.
- [ ] **CA-5** — Dada uma paciente que faltou dia 22 na agenda "Dra. Luana" e não tem nada marcado depois, então ela aparece em "A reagendar" › Dra. Luana › Faltou. Quando alguém agenda a próxima drenagem dela, ela sai da lista.
- [ ] **CA-5a** — Dada uma consulta concluída com desfecho "Próximo retorno: 22/01, obs: avaliar glúteo", então a paciente aparece em "A reagendar" › Retorno indicado com a data sugerida e a observação; quando a equipe marca o retorno, ela sai da lista sem ninguém clicar em nada além do agendamento.
- [ ] **CA-5b** — Dada uma consulta concluída com desfecho **Alta**, então a paciente não aparece em "Sem próximo horário" daquela agenda.
- [ ] **CA-5c** — Dado um desfecho com indicação "consulta com a Dra. Marcela", então o item aparece no grupo da agenda da Dra. Marcela, não no do profissional que indicou.
- [ ] **CA-6** — Dada uma paciente com último agendamento concluído na agenda "Dr. Edson" e nada futuro, então aparece como "Sem próximo horário"; com um agendamento futuro em **outra** agenda, continua aparecendo na do Dr. Edson.
- [ ] **CA-7** — Dado um item dispensado com "concluiu o tratamento", então ele não volta; se a paciente faltar a um **novo** agendamento depois, aparece de novo.
- [ ] **CA-8** — Dada uma pessoa que não vê a agenda "Dra. Mônica", então nem o painel nem a lista mostram agendamentos dessa agenda, e a rota recusa se ela pedir pelo id.
- [ ] **CA-9** — Dados agendamentos antigos (criados antes desta spec, sem os campos novos), então o painel e a lista funcionam e os cards aparecem como "aguardando chegada".
- [ ] **CA-11** — Dado "Dr. Edson, C1, 14:00–14:30" marcado, quando a assessora tenta "Dra. Marcela, C1, 14:15", então o ÓRBITA recusa e mostra quem ocupa a C1; com "Dra. Marcela, C2, 14:15", aceita.
- [ ] **CA-12** — Dado o mesmo cenário, quando duas assessoras confirmam ao mesmo tempo dois agendamentos na C1 às 15:00, então só um é gravado.
- [ ] **CA-13** — Dado um agendamento cancelado na C1 às 16:00, então a C1 às 16:00 fica livre.
- [ ] **CA-14** — Filtrando por especialidade "Dermatologia", a visão Dia mostra só as agendas com essa especialidade; filtrando pelo procedimento "Injetáveis", só os agendamentos com esse procedimento, de qualquer agenda.
- [ ] **CA-15** — Num card de 30 minutos, o horário "10:00 – 10:30" aparece inteiro.
- [ ] **CA-10** — O PDF da lista sai em A4, agrupado por profissional, com uma linha por paciente e o motivo com a data.

## 5. Casos de borda

- Agendamento sem lead (criado à mão sem paciente): aparece no painel; não entra em "A reagendar" (não há a quem ligar).
- Mesma paciente com dois agendamentos no dia em agendas diferentes (consulta e drenagem): cada card tem seu próprio estado.
- Paciente chega sem agendamento (encaixe): a recepção cria o agendamento como hoje e marca **Chegou** em seguida. Não há atalho novo.
- Agendamento cancelado e depois remarcado pela paciente pelo link público: o novo agendamento futuro tira o item da lista (RF-11).
- Dois cliques simultâneos em **Chegou**: a gravação é idempotente (só grava se ainda está vazio); o segundo não muda a hora.
- Agenda sem responsáveis: **Na sala** funciona, mas o aviso não tem para quem ir; o card mostra "agenda sem responsável para avisar".
- Fuso: horários gravados em UTC e mostrados em America/Sao_Paulo, como o resto da Agenda.
- Lead na lixeira ou excluído: sai da lista "A reagendar".
- Paciente remarca sozinha (link público, IA do WhatsApp ou Astro) para um horário em que a sala dela está ocupada: o agendamento **perde a sala** em vez de a paciente ser recusada, e aparece em "Sem sala" para a equipe escolher outra (RF-19). A remarcação feita pela equipe na tela é recusada, com a mensagem de quem ocupa a sala (RF-17).
- Agendamento feito pela Ana, pelo link ou pelo MCP: entra sem sala (RF-19).
- Empresa sem o grupo de etiquetas "Procedimentos": o campo de procedimentos não aparece; nada quebra.

## 6. Decisões de design

- **D-1. Colunas novas no `Appointment`, não tabela nova.** Chegada, sala e atendimento são atributos de uma consulta, com cardinalidade 1. Campos: `arrivedAt`, `inRoomAt`, `inServiceAt` (todos opcionais) e `arrivedById`/`inRoomById` para o histórico. O `status` existente (`PENDING`, `CONFIRMED`, `DONE`, `NO_SHOW`, `CANCELLED`) não muda: o estado do painel é derivado desses horários.
- **D-2. Sala é uma lista da empresa, não texto livre.** A trava de sala ocupada (RF-17) compara salas; com texto livre, "P2" e "p 2" seriam salas diferentes e a trava falharia. A gestão pediu exatamente essa trava. Por isso entra uma tabela pequena `AgendaRoom` (`id`, `organizationId`, `name`, `isActive`, `sortOrder`; único por org+nome) e `Appointment.roomId` (opcional, `onDelete: SetNull`). Justificativa de tabela nova (S4): a sala tem ciclo de vida próprio (criar, desativar), é listada sozinha e é usada em filtro e conflito, então não cabe em `Json`. A sala **não** vira agenda: a agenda continua sendo o profissional, porque é nela que a Ana e o link público marcam e que a trava por profissional já funciona.
- **D-2b. Procedimento é etiqueta, não tabela de procedimentos.** A EN CLINIC já cadastrou os procedimentos como etiquetas da empresa (com descrição, usadas pela Ana). O agendamento ganha a relação com essas etiquetas (`Appointment.procedures Tag[]`, tabela de ligação), filtrando só as do grupo de etiquetas "Procedimentos" (`TagGroup`, que já existe). Assim uma etiqueta nova serve para a Ana, o lead e a agenda ao mesmo tempo. Preço e saldo de sessões ficam para a spec do financeiro (que pode ligar a etiqueta ao produto do Forge).
- **D-2a. A trava de sala usa a mesma transação serializável** que já protege a agenda (`appointment-commands.ts`): a consulta de conflito por `roomId` entra no mesmo `tx`, para dois cliques ao mesmo tempo não marcarem a mesma sala.
- **D-3. "Na sala" sem "Chegou" marca as duas juntas**, com a mesma hora. Na prática a enfermagem às vezes busca a paciente direto; travar a ação só criaria atrito.
- **D-4. Nada no Inngest.** As ações são escritas simples na procedure; o aviso usa o serviço de notificação existente (`src/lib/notifications`) e o tempo real usa o Pusher (`src/lib/realtime`), ambos fora da transação (Regra 18). A lista "A reagendar" é uma consulta feita quando a tela abre: não há cron varrendo agendamentos.
- **D-5. Dispensa fica no próprio agendamento de origem** (`rescheduleDismissedAt`, `rescheduleDismissReason`), não em tabela nova. A dispensa vale para aquele agendamento; um motivo novo (outra falta) gera outro item.
- **D-5a. Desfecho em colunas do `Appointment`**, não tabela: `nextReturnAt` (data sugerida), `nextReturnMode` (presencial/online), `nextReturnAgendaId` (agenda indicada; nulo = a mesma), `isDischarge` (alta), `outcomeNote` (texto) e `outcomeById`/`outcomeAt`. Um desfecho por consulta; não há ciclo de vida próprio. Pedido de orçamento vira só um item na observação nesta etapa (a ligação com o Forge vem na spec do financeiro).
- **D-6. "Sem próximo horário" usa só a agenda.** Não sabemos se o tratamento terminou; por isso existe **Dispensar** com o motivo "concluiu o tratamento". Pacote com saldo de sessões fica para depois (não-objetivo).
- **D-8. Os termos são da empresa.** "Sala" e "Procedimentos" mudam de empresa para empresa ("Consultório", "Box", "Serviços"). A empresa define o nome do local (singular e plural) e escolhe qual grupo de etiquetas é a lista do agendamento; o nome do grupo é o rótulo na tela. Ficam em três colunas da `Organization` (`agendaRoomLabel`, `agendaRoomLabelPlural`, `agendaProcedureGroupId`), sem tabela nova. Sem grupo escolhido, o agendamento não tem essa lista. Textos com gênero ("pronta", "Todas as salas") foram trocados por formas neutras.
- **D-9. As ações do painel ficam no detalhe do agendamento**, não dentro do card: o card é um botão e não cabe outro botão dentro dele. O card mostra o estado ("Chegou 14:16 · espera 12 min"); um toque abre o detalhe com **Chegou**, **Sala** e **Em atendimento** no topo.
- **D-7. Escopo por organização e por agenda visível** em todas as rotas novas: a procedure filtra `organizationId` da sessão e as agendas que a pessoa pode ver; ids de outra org devolvem "não encontrado".

## 7. Impacto

- **Schema**: tabela `agenda_rooms` (D-2), ligação agendamento↔etiqueta (D-2b) e 16 colunas opcionais em `appointments` (`roomId` + (D-1, D-5, D-5a) e um índice `(agenda_id, lead_id, starts_at)` para a lista. Migration só adiciona; registros antigos ficam com nulo (CA-9).
- **Rotas oRPC** (`src/app/router/agenda/`): `appointments.markArrived`, `markInRoom`, `markInService`, `undoPresence`, `saveOutcome`, `rooms.list/create/update`, conflito de sala em `create`/`createAdmin`/`reschedule`, `listToReschedule`, `dismissReschedule`, `recentRooms`.
- **Telas** (`src/features/agenda/`): salas nas configurações da Agenda, escolha de sala ao agendar, filtros, visão por sala, card novo, "Ver ficha", ações no card da visão Dia, desfecho ao concluir, resumo do dia, aba "A reagendar", PDF.
- **Hooks**: em `src/features/agenda/hooks/` (Regra 9).
- **Guias do Astro** (Regra 21): âncoras para "Chegou", "Na sala" e a aba "A reagendar"; guia "Como usar o painel do dia".
- **MCP do ÓRBITA**: fora desta spec. As ferramentas de agenda existentes continuam iguais.
- **Inngest**: nenhuma função nova.
- **Variável de ambiente / flag**: nenhuma. Os botões novos só aparecem na visão Dia, que já é a tela da Agenda.

## 8. Plano de testes

- Um teste por CA, com o id no nome (`CA-5 faltou e sem futuro aparece na lista`).
- Consulta de RNF-1 rodada com `EXPLAIN` contra o banco de desenvolvimento com volume semeado.
- Manual: duas abas abertas na visão Dia (recepção e enfermagem) para CA-1 e CA-2; push num celular com o ÓRBITA instalado.
- Conferir a lista "A reagendar" de um dia contra o PDF "Conferência de atendimento" que a clínica fez à mão para o mesmo dia.

## 9. Riscos e rollback

- **Equipe não usar e voltar ao grupo**: risco principal, de adoção, não técnico. Mitigação: começar pela EN CLINIC com a recepção e a enfermagem de um turno, e só então desligar o grupo "Bastidores".
- **Aviso em excesso para o médico**: um aviso por paciente na sala. Se incomodar, a próxima versão agrupa; não entra agora.
- **Lista grande demais no primeiro dia** (histórico acumulado): o período padrão de 30 dias limita; dispensa em lote fica para depois se for preciso.
- **Rollback**: as ações são só telas e colunas opcionais. Esconder os botões desfaz o uso; a migration não precisa ser revertida.

### Pendências antes de implementar

- **P-1. Agenda vem do SmartClinic.** ~~Onde fica a agenda hoje?~~ Resolvido em 23/12/2026: "o sistema" é o **SmartClinic**, e a clínica quer deixar de usá-lo e ficar só no ÓRBITA. Consequências:
  - Antes de ligar o painel, as **consultas futuras** do SmartClinic precisam entrar na Agenda do ÓRBITA (uma agenda por profissional), por exportação em planilha e importação. A forma de exportar do SmartClinic ainda não foi confirmada (pedir ao suporte deles).
  - Durante a troca, **uma agenda só vale**: no dia da virada, o SmartClinic para de receber agendamentos novos. Duas agendas em paralelo geram horário duplicado.
  - O **prontuário** do SmartClinic **não** vem para esta spec. Prontuário tem guarda obrigatória de 20 anos e regra própria de prontuário eletrônico; o histórico precisa ser exportado e guardado antes de cancelar o SmartClinic, e a decisão de onde fica a evolução clínica dali em diante é de outra spec.
- **P-2. Quem registra o desfecho**: o profissional ou a enfermagem que estava na sala (hoje é a enfermagem, no grupo). A tela é a mesma; muda só o treinamento.

### Próximas specs (mesmo objetivo: substituir os grupos)

1. **Documentos da paciente** (Receituários): modelos de receita, pedido de exame, atestado e relatório preenchidos com os dados do lead, gerados no ÓRBITA, guardados nos arquivos do lead e enviados pelo WhatsApp oficial. Precisa da regra de assinatura do médico.
0. **Importação da agenda do SmartClinic** (pré-requisito desta): planilha de consultas futuras → agendas e agendamentos do ÓRBITA, ligando cada paciente ao lead pelo telefone.
2. **Financeiro do atendimento** (Financeiro): pagamento ligado à paciente e ao que foi feito (consulta, pacote com saldo de sessões, medicação, materiais), só para quem tem permissão. Depende da correção de permissão das propostas do Forge.

## 10. Changelog da spec

- 2026-12-24 — code-review da PR 616: remarcar para outro dia limpa chegada, sala e atendimento (RF-1); criar, remarcar e cancelar, por qualquer caminho, atualizam as Agendas abertas (RF-8); item dispensado não deixa voltar um motivo mais antigo (D-5); observação do desfecho e presença não saem mais no link público do lead.
- 2026-12-24 — revisão da PR 616: arrastar para outra sala e outro horário vai num pedido só, conferindo a sala de destino (RF-17); a remarcação da paciente confere agenda e sala na mesma transação que grava (D-2a); sala desativada com agendamento no dia continua como coluna na visão por sala (RF-22); a lista "A reagendar" lê todo o período em páginas, sem o teto de 5 mil (RNF-1).
- 2026-12-24 — celular: + e ações na linha do Hoje, data na barra de cima, filtros de sala/procedimento dentro de Filtros, selos do topo só em Assinatura; botão Voltar; a Agenda guarda visão, dia, filtros e rolagem na aba (sessionStorage, por empresa). RF-7 (resumo do dia) retirado.
- 2026-12-23 — cards da grade (Dia, Semana e visão por sala) passam a ser arrastáveis, como no Mês: soltar em outro horário remarca (passo de 15 min, mesma trava de agenda e sala); na visão por sala, soltar em outra coluna troca a sala. Concluídos, faltas e cancelados não arrastam.
- 2026-12-23 — etapa 2b implementada: lista "A reagendar" (botão na Agenda, períodos de 7/30/60/90 dias, motivos retorno indicado, faltou, desmarcou e sem próxima sessão; sai sozinha quando a pessoa é agendada de novo na agenda certa; "Tirar da lista" com motivo; atalhos Agendar, Conversa e Ficha) e PDF da conferência agrupado por motivo (RF-10 a RF-15). A lista lê no máximo 5 mil agendamentos do período em 3 consultas fixas (RNF-1).
- 2026-12-23 — etapa 2a implementada: chegada, local e atendimento (RF-1 a RF-9), aviso ao responsável, tempo real, resumo do dia e desfecho da consulta (RF-9a). Decisões novas D-8 (termos da empresa) e D-9 (ações no detalhe). O aviso diz "Fulana aguarda · Sala P2" (neutro). Faltam "A reagendar" e o PDF (etapa 2b).
- 2026-12-23 — etapa 1 implementada (salas, trava de sala ocupada, procedimentos, card, filtros e visão por sala; RF-16 a RF-24). D-2b: a ligação virou a tabela `appointment_procedures` (explícita, como `LeadTag`). Novo caso de borda: remarcação da paciente solta a sala ocupada. Painel do dia, desfecho e "A reagendar" ficam para a etapa 2.
- 2026-12-23 — rascunho inicial (Weydson), a partir da leitura dos grupos da EN CLINIC e do PDF "Conferência de atendimento".
- 2026-12-23 — SPA SOZO, SPA RUACH, Bioimpedância e Injetáveis são procedimentos: viram etiquetas do agendamento (RF-20, D-2b), não da agenda.
- 2026-12-23 — pedido da gestão: trava de sala ocupada; entram salas cadastradas (D-2 muda de texto livre para tabela), especialidade/tags/filtros, visão por sala, card legível e "Ver ficha" (RF-16 a RF-24).
- 2026-12-23 — P-1 resolvida: a clínica sai do SmartClinic para o ÓRBITA; importação da agenda vira pré-requisito.
- 2026-12-23 — leitura de ~2 mil mensagens de 5 grupos: entra o **desfecho da consulta** (RF-9a a 9c, D-5a), o motivo "Retorno indicado" e as pendências P-1 e P-2.
