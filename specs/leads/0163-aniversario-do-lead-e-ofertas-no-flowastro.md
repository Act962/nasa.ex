---
id: 0163
titulo: Aniversário do lead, felicitação no FlowAstro, lembrete na Agenda e desconto no STAR FRIENDS
dominio: leads
status: aprovada
autor: Weydson
criada: 2026-12-04
atualizada: 2026-12-04
branch: feature/W-ponto-marcacao-adicional-20261203
pr:
peso: completa
---

# 0163 — Aniversário do lead e felicitações/ofertas automáticas no FlowAstro

## 1. Contexto

O gestor quer usar a data de aniversário do cliente para mandar felicitação e oferta personalizada, como padrão do FlowAstro (fluxos de atendimento do WhatsApp). A oferta deve levar em conta o que o cliente já comprou (histórico da aba Produtos/Serviços do lead).

O que existe hoje:

- **O lead não tem data de nascimento.** Só os contatos ligados a uma empresa-cliente têm (`LeadMember.birthDate`). O lead pessoa física, que é o caso comum, não tem onde guardar a data.
- **Histórico de compras do lead**: `loadLeadForgeHistory` (`src/features/leads/server/lead-forge-history.ts`) devolve o que o cliente comprou (proposta paga, aprovada ou contratada), os itens e o resumo de propostas aprovadas, em aberto e não aprovadas. A aba Produtos/Serviços já usa.
- **FlowAstro** (`Workflow` com `NodeType`): tem gatilhos por evento (lead novo, mudou de etapa, ganhou tag, primeira mensagem), passo de mensagem, passo de IA (`AI_GENERATE_TEXT`) e envio de template no número oficial. **Não tem gatilho por data.**
- **Rotinas diárias** no Inngest: as de detecção das 8h (`detect-absence`, `detect-compliance-due`, `detect-contracts-expiring`) tratam de assuntos sem relação com o lead; juntar o aniversário a uma delas misturaria responsabilidades.

## 2. Objetivo

A empresa cadastra o aniversário do cliente, e o FlowAstro manda, no dia, uma felicitação e, se a empresa quiser, uma oferta baseada no que o cliente já comprou, respeitando as regras da Meta e o pedido do cliente para não receber mensagens.

### Não-objetivos

- Aniversário dos contatos de empresa-cliente (`LeadMember`) disparando fluxo: fica para depois. Esta etapa usa o aniversário do próprio lead.
- Campanha em massa (Campanhas/disparo) por aniversário: é um fluxo por cliente, um por vez.
- Outras datas comemorativas (aniversário de cliente desde, Natal): o gatilho nasce só para aniversário.
- Recomendação de produto por modelo de IA treinado: a oferta usa o histórico e o passo de IA que já existe.

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | Campo **"Data de nascimento"** no lead (aba Informações), opcional. Mostra a idade e o selo "Aniversário hoje" no topo quando for o dia. |
| RF-2 | *(próxima etapa)* A data pode vir de **formulário**, da **importação de contatos** e do **Astro/MCP**. Nesta etapa, só pela ficha do lead. |
| RF-3 | **Entrada nova no Bloco inicial do FlowAstro: "Aniversário do cliente"** (`mode: "BIRTHDAY"`). O fluxo começa sozinho às 9h (Brasília) no dia do aniversário. Um fluxo de aniversário por número. |
| RF-4 | **Modelo pronto "Feliz aniversário"** no FlowAstro, desligado: felicitação com o nome e a oferta pronta (`{{trigger.birthday.oferta}}`), depois encerra o fluxo; a resposta do cliente segue o atendimento normal. |
| RF-5 | A oferta é **montada em código** a partir do desconto do STAR FRIENDS e dos itens que o cliente mais comprou (`loadLeadForgeHistory`). Variáveis: `{{trigger.birthday.oferta}}`, `.desconto`, `.validade`, `.itens`, `.idade`. Nunca custo ou margem. |
| RF-6 | **Opt-out**: etiqueta "Não receber ofertas" impede o fluxo de aniversário e aparece no lembrete da Agenda. |
| RF-7 | **Lembrete na Agenda**: o calendário mostra os aniversariantes de cada dia ("🎂 Nome" ou "N aniversariantes"), com idade, link para o lead e até quando vale o desconto. |
| RF-8 | **Presente de aniversário no STAR FRIENDS** (aba Níveis e regras): % de desconto e validade em dias, contando o aniversário. Sem desconto configurado, o fluxo só parabeniza. |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | **1 rotina diária para todas as empresas** (`detect-lead-birthdays`, 8h de Brasília): ≈ 30 execuções por mês. Ela só dispara o fluxo (1 evento por aniversariante elegível, em lote com `sendWorkflowExecutions`). Com 10x o volume de hoje, continua 1 execução por dia; o que cresce é o número de eventos, igual ao número de aniversariantes com fluxo ligado. |
| RNF-2 | A rotina só procura aniversariantes de empresas que têm **pelo menos 1 fluxo de aniversário ligado** (sai cedo sem nenhum). |
| RNF-3 | Busca por aniversário sem varrer a tabela de leads: coluna `birthdayKey` (MMDD) com índice `(birthdayKey)` (D-2). |
| RNF-4 | **Idempotente**: rodar duas vezes no mesmo dia não manda duas mensagens ao mesmo lead (`WorkflowScheduleClaim` com `birthday:<lead>:<ano>`, tabela que já existe). |
| RNF-6 | Envios da mesma empresa saem espaçados 30 s (evento com horário futuro no Inngest), sem passo a mais. |
| RNF-5 | 29/02 em ano não bissexto é tratado como 28/02. |

## 4. Critérios de aceite

- [ ] **CA-1**: Dado um lead com nascimento 15/03/1990, quando é 15/03 às 8h, então a rotina dispara o fluxo de aniversário ligado da empresa para ele, uma vez só.
- [ ] **CA-2**: Dado o mesmo lead com a tag "Não receber ofertas", então nada é disparado.
- [ ] **CA-3**: Dada uma empresa sem fluxo de aniversário ligado, então a rotina não consulta os leads dela.
- [ ] **CA-4** *(pendente, próxima etapa)*: Dado o número oficial e o cliente sem conversa nas últimas 24 h, quando o fluxo envia, então sai pelo template de aniversário aprovado. Hoje o modelo usa texto livre: em número oficial fora da janela o envio falha como qualquer mensagem do FlowAstro.
- [ ] **CA-5**: Dado o presente de aniversário de 10% por 30 dias e um cliente que comprou "Solda inox" e "Laudo NR12", então a oferta diz "10% de desconto, inclusive em Solda inox e Laudo NR12, até <aniversário + 29 dias>"; nunca menciona custo ou margem.
- [ ] **CA-9**: Dado um cliente que faz aniversário em 15/12, quando o gestor abre a Agenda de dezembro, então o dia 15 mostra o lembrete com o nome, a idade e a validade do desconto.
- [ ] **CA-6**: Dado um lead nascido em 29/02, em ano não bissexto, então ele entra no dia 28/02.
- [ ] **CA-7** *(próxima etapa, RF-2)*: Dado um formulário com o campo "Data de nascimento" mapeado, quando o cliente responde, então o lead ganha a data.
- [ ] **CA-8**: Dado um usuário de outra empresa, quando tenta ler ou mudar a data de nascimento de um lead por id, então é recusado.

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | Leads antigos sem data | Nada muda; o gatilho simplesmente não os encontra. |
| CB-2 | Data digitada no futuro ou antes de 1900 | Recusada na tela e na rota. |
| CB-3 | Lead arquivado ou marcado como perdido | Não recebe (mesmo critério dos outros gatilhos do FlowAstro). |
| CB-4 | Lead sem telefone | O fluxo não dispara para ele. |
| CB-5 | Dois fluxos de aniversário ligados no mesmo número | Ligar o segundo é barrado com aviso; se existirem, só o mais antigo roda. |
| CB-8 | Cliente no meio de outro fluxo às 9h | Não é interrompido; o aniversário dele fica sem mensagem naquele ano (registrado no retorno da rotina). |
| CB-6 | Número não oficial (Evolution/QR) | Envia texto normal, com espaçamento entre mensagens da mesma empresa para não parecer disparo em massa (D-4). |
| CB-7 | Cliente pede "parar" depois da mensagem | O atendimento aplica a tag "Não receber ofertas" (RF-6). |

## 6. Decisões de design

### D-1: A data fica no lead, não numa tabela nova

- **Escolha**: `Lead.birthDate DateTime? @db.Date` e `Lead.birthdayKey Int?` (MMDD), com índice em `birthdayKey`. Desconto em 2 colunas do `LoyaltyProgram` (`birthdayDiscountPercent`, `birthdayDiscountDays`).
- **Por quê**: é um atributo do cliente, com cardinalidade 1; tabela própria não teria ciclo de vida.
- **Descartado**: usar `LeadMember.birthDate` para o lead pessoa física (obrigaria criar um "membro" fictício para cada cliente); campo personalizado em `Json` (a busca diária precisa de filtro indexado).

### D-2: `birthdayKey` em vez de filtrar pelo mês e dia da data

- Postgres não usa índice comum em `EXTRACT(MONTH FROM birth_date)`. A coluna MMDD, gravada junto com a data, deixa a busca diária indexada. O Prisma não expressa índice por expressão; a coluna extra é a forma que o schema entende.

### D-3: Rotina diária nova, com saída cedo

- **Escolha**: `detect-lead-birthdays`, 1 por dia, para todas as empresas (RNF-1, RNF-2).
- **Descartado**: rotina por empresa (multiplica execuções); `step.sleepUntil` por lead (milhares de execuções dormindo o ano inteiro); juntar a uma rotina de detecção existente (assuntos sem relação, quebra a leitura e o controle de falha).

### D-5: Entrada do Bloco inicial em vez de gatilho novo

- **Escolha**: modo `BIRTHDAY` no `ATTENDANCE_START` do FlowAstro. A rotina cria a trava do lead (`claimAttendanceRun`) e dispara o fluxo como se fosse uma entrada.
- **Por quê**: reaproveita a trava, a caixa de respostas e o editor do FlowAstro; nenhum valor novo no enum `NodeType` (migration menor) e nenhum executor novo.
- **Descartado**: `NodeType.LEAD_BIRTHDAY` (gatilho de automação comum não conversa com o cliente nem trava o lead); hora de envio escolhida por fluxo (exigiria cron por hora; 9h fixa atende).

### D-6: Oferta em código, não por IA

- Frase previsível, sem custo de Stars e sem risco de a IA citar custo ou prometer o que a empresa não oferece. Quem quiser texto da IA usa os passos de IA do FlowAstro com as mesmas variáveis.

### D-4: Regras da Meta

- Número oficial: fora da janela de 24 h, só template aprovado (categoria **Marketing**, porque traz oferta; felicitação pura pode ser **Utility** só se não tiver oferta). O modelo de fluxo já nasce apontando para o template e avisa se ele não existir ou não estiver aprovado.
- Número não oficial: mensagens da mesma empresa saem espaçadas, um cliente por vez, para não caracterizar disparo em massa.
- O cliente sempre pode pedir para parar (RF-6).

### O que reaproveita

| Peça | De onde |
| --- | --- |
| Histórico de compras | `loadLeadForgeHistory` (aba Produtos/Serviços) |
| Fluxo, mensagem, IA e template | FlowAstro (`Workflow`, `AI_GENERATE_TEXT`, envio de template) |
| Disparo em lote | `sendWorkflowExecutions` (`src/inngest/utils.ts`) |
| Tags e opt-out | tags do lead |
| Importação e formulário | importação de contatos e mapeamento de campos do formulário para o lead |

## 7. Impacto

- [x] Schema / migration (`20261204180000_lead_birthday`): 2 colunas anuláveis em `leads` e 1 índice; 2 colunas em `loyalty_programs`.
- [x] Procedures oRPC: `leads.updateBirthDate`, `leads.listBirthdays` (Agenda), `starFriends.upsertBirthday`.
- [x] Automações (Inngest): **1 rotina diária nova** (`detect-lead-birthdays`). Depois do deploy, **Resync** no painel do Inngest.
- [x] FlowAstro: entrada "Aniversário do cliente" no Bloco inicial e modelo "Feliz aniversário".
- [x] Agenda: lembrete dos aniversariantes no calendário mensal (desktop). STAR FRIENDS: cartão "Presente de aniversário".
- [ ] Env vars: nenhuma.
- [ ] Documentação: guia do Astro e template oficial (regras 14 e 21) ficam para a etapa do CA-4.

## 8. Plano de testes

| Critério | Tipo | Como verificar |
| --- | --- | --- |
| CA-1, CA-6, CB-2, CB-5 | automatizado | `pnpm tsx scripts/lead-birthday-qa-check.ts` (MMDD, 29/02, validade, fuso, conflito de fluxo). |
| CA-3, RNF-4 | manual | Inngest local: rodar `detect-lead-birthdays` duas vezes no mesmo dia; a segunda não dispara. |
| CA-2, CA-4, CA-5 | manual | Fluxo "Feliz aniversário" na EM ENG local com o Inngest ligado, número de teste. |
| CA-7, CA-8 | manual (curl) | Formulário com o campo mapeado; rota com id de outra empresa. |

## 9. Riscos e rollback

- **Bloqueio do número** por mensagem não solicitada: mitigado por template aprovado (oficial), espaçamento (não oficial) e opt-out.
- **Mensagem errada no dia errado** (fuso): data guardada sem hora (`@db.Date`) e rotina no fuso de Brasília.
- **Dado pessoal** (data de nascimento, LGPD): só quem vê o lead vê a data; não vai para nenhuma página pública.
- **Rollback**: desligar os fluxos de aniversário; a rotina sai cedo sem fluxo ligado (RNF-2). As colunas são anuláveis.

## 10. Segurança de dados

- Data de nascimento e histórico de compras só para membros da empresa com acesso ao lead; toda consulta filtra por `organizationId`.
- O contexto passado ao passo de IA não leva custo, margem nem dados de outros clientes.

## 11. Perguntas em aberto

1. ~~Validade da oferta~~: resolvida — configurada no STAR FRIENDS (padrão 30 dias).
2. **"Aniversário de cliente"** (1 ano desde a primeira compra): fora desta etapa.
3. Registrar o **uso** do desconto (baixa no orçamento ou no pedido): hoje a equipe aplica o desconto manualmente.

## 12. Changelog da spec

| Data | Autor | Mudança |
| --- | --- | --- |
| 2026-12-04 | Weydson (com Claude) | Criada a partir do pedido para o EM ENG; reaproveita o histórico de compras feito na mesma sessão. |
| 2026-12-04 | Weydson (com Claude) | Aprovada. Implementação: entrada no Bloco inicial (D-5) em vez de gatilho novo; oferta em código (D-6); desconto configurado no STAR FRIENDS (RF-8); lista de aniversariantes virou lembrete na Agenda (RF-7). RF-2 (formulário/importação/MCP) e CA-4 (template oficial) ficam para a próxima etapa. |
