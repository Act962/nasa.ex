---
id: 0162
titulo: Forge — "Aprovado" gera a O.S. no Workspace, com prazo do serviço e de cada item
dominio: forge
status: aprovada
autor: Weydson
criada: 2026-12-04
atualizada: 2026-12-04
branch: feature/W-ponto-marcacao-adicional-20261203
pr:
peso: completa
---

# 0162 — Forge: "Aprovado" gera a O.S. no Workspace, com prazo do serviço e de cada item

## 1. Contexto

Continuação da spec [0161](0161-forge-orcamento-com-custo-e-margem.md) (orçamento com custo e margem), para o cliente EM ENG. Depois que o cliente aprova o orçamento, o Leo precisa que a equipe dele, que trabalha dentro da AMBEV, receba uma **ordem para executar com o prazo certo**: o prazo do serviço completo e o prazo de cada item.

Hoje o cartão do orçamento vai de "Enviada" direto para "Paga". Não existe o momento "o cliente aprovou", e nada liga a proposta ao trabalho da equipe.

O Órbita **já tem** quase tudo o que uma O.S. precisa, no Workspace. A decisão desta spec é **não criar módulo nem tabela de O.S.**: a O.S. é uma tarefa do Workspace.

| Necessidade | O que já existe |
| --- | --- |
| Onde a O.S. nasce | Workspace ligado ao funil (`Workspace.trackingId`). A "tarefa pelo lead" (`leads.createAction`, `src/app/router/leads/create-action-by-lead.ts`) já escolhe o Workspace ligado ao funil do lead e a primeira coluna. |
| Prazo do serviço | `Action.endDate` e `Action.dueDate` |
| Prazo de cada item | subtarefa com data (`SubActions.finishDate`) |
| Equipe | `ActionsUserResponsible` e `ActionsUserParticipant` |
| Abertura e consumo de materiais | pauta de formulários da tarefa (`ActionForm`) e checklists preenchidos da O.S. (`Action.filledResponses`) |
| Link para o orçamento | `Action.links` |
| Avisos e automação depois da O.S. | gatilhos do Workspace: tarefa criada, movida de coluna, concluída (`src/features/workspace-triggers`) |
| Histórico no lead | `recordLeadHistory` |
| Lead ganho | `Lead.currentAction = WON` + `closedAt` + `publishLeadClosed`, o mesmo caminho da automação "Ganho/Perdido" (`tracking-executions/components/win_loss/executor.ts`). O funil não tem "etapa de ganho": ganho é um estado do lead. |
| Conta a receber | `createPaymentEntryRecord` (a mesma função do lançamento manual e do lead ganho, `payment/server/entries`). O lead ganho (`createReceivableFromWonLead`, spec 0074) **pula** a criação quando o lead já tem conta a receber ligada, então não duplica. |

## 2. Objetivo

Ao clicar em **"Aprovado"** num orçamento, a proposta fica Aprovada e, numa só ação:

1. a O.S. nasce como tarefa no Workspace ligado ao funil do lead, com o prazo do serviço e uma subtarefa por item, cada uma com o prazo do item;
2. a conta a receber entra no Financeiro;
3. o lead fica marcado como **Ganho**, com o valor do orçamento.

### Não-objetivos

- Tabela, módulo ou tela de O.S. próprios. A O.S. é a tarefa do Workspace.
- Ajuste novo no Forge para escolher Workspace e coluna. Vale a ligação funil ↔ Workspace que já existe.
- Baixa de estoque no NERP pelo consumo de materiais (etapa 3 da 0161).
- Sincronizar sozinho a O.S. quando o orçamento muda depois de aprovado (ver RF-9).
- Aprovação feita pelo próprio cliente na página pública. O "Aprovado" é clicado pela equipe; o aceite do cliente pela página (`acceptAsContract`) continua como está.

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | Novo status da proposta: **Aprovada**, entre Enviada/Visualizada e Paga. O botão **"Aprovado"** aparece ao lado de "Enviar" no cartão e no editor do orçamento quando o status é Rascunho, Enviada ou Visualizada. |
| RF-2 | O orçamento ganha **"Prazo do serviço"** (data de conclusão do serviço completo), e cada item ganha **"Prazo"** (data de conclusão daquele item). Os dois são opcionais na hora de orçar. |
| RF-3 | Ao clicar em "Aprovado", se faltar o prazo do serviço, uma janela pede a data antes de continuar. Os itens sem prazo herdam o prazo do serviço. |
| RF-4 | **A O.S. é uma tarefa** criada no Workspace ligado ao funil do lead, na **primeira coluna**, pela mesma regra da "tarefa pelo lead": título "O.S. nº {número} · {título do orçamento}", descrição do orçamento, lead e funil ligados, `endDate` e `dueDate` = prazo do serviço, responsável = responsável da proposta, participantes = participantes da proposta, e um link "Orçamento nº {número}" em `Action.links`. |
| RF-5 | Cada item do orçamento vira uma **subtarefa** da O.S., na ordem dos itens: título "{quantidade} {unidade} · {nome do item}", `finishDate` = prazo do item. A subtarefa não leva custo nem preço. |
| RF-6 | **Conta a receber** no Financeiro pela função de lançamento que já existe (`createPaymentEntryRecord`): valor de venda do orçamento (depois dos descontos), vencimento no prazo do serviço, ligada ao lead e ao funil, documento "Proposta {nº com 4 dígitos}". Antes de criar, procura esse documento (não duplica). |
| RF-7 | O **lead fica Ganho** pelo mesmo caminho da automação "Ganho/Perdido" (`currentAction = WON`, `closedAt`, `publishLeadClosed`) e o **valor do lead** passa a ser o do orçamento. A etapa do funil não muda: quem quiser mover o lead usa as automações do funil que já reagem ao fechamento. O histórico do lead registra "Orçamento nº X aprovado — O.S. criada". Lead já Ganho continua Ganho. |
| RF-8 | O cartão do orçamento aprovado mostra o selo **Aprovada**, o prazo do serviço e o botão **"Abrir O.S."**, que leva à tarefa no Workspace. A tarefa tem o link de volta para o orçamento (RF-4). |
| RF-9 | Mudar itens ou prazos de um orçamento aprovado **não** mexe na O.S. sozinho. O editor mostra o botão **"Atualizar O.S. pelo orçamento"**, que cria as subtarefas dos itens novos, atualiza a data das que ainda não foram concluídas e nunca apaga uma subtarefa concluída. |
| RF-10 | Quando a venda for registrada como paga (fluxo de venda do Forge), a conta da aprovação recebe a **baixa**, em vez de nascer uma segunda conta já paga. |
| RF-11 | O prazo do serviço aparece na proposta do cliente como **"Prazo de entrega"**. O prazo por item só aparece no modo "Itens com preço final" (0161, RF-14). |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | **Nenhuma tabela nova.** Novo: o valor `APROVADA` em `ForgeProposalStatus` e 3 colunas anuláveis (D-1). |
| RNF-2 | Aprovar é **idempotente**: dois cliques, duas abas ou uma nova tentativa depois de erro não criam duas O.S. nem duas contas (D-2). |
| RNF-3 | A criação da tarefa e das subtarefas e o vínculo na proposta ficam numa transação só de escritas de banco. Conta a receber, histórico do lead, mover o lead, eventos e gatilhos do Workspace rodam depois do commit, cada um sem derrubar a aprovação (CLAUDE.md, regra 18). |
| RNF-4 | Sem função nova no Inngest e sem env var. Os gatilhos "tarefa criada" do Workspace já disparam pelo caminho que existe. |
| RNF-5 | Toda leitura e escrita filtra por `organizationId`; a proposta, o lead e o Workspace precisam ser da mesma empresa. |

## 4. Critérios de aceite

- [ ] **CA-1**: Dado um orçamento enviado, com o funil do lead ligado ao Workspace "Demandas EM ENG", quando o usuário clica em "Aprovado", então a proposta fica Aprovada, nasce uma tarefa na primeira coluna desse Workspace com o título "O.S. nº 3 · …", e o cartão mostra "Abrir O.S.".
- [ ] **CA-2**: Dado um orçamento com 3 itens e prazos 10/12, 12/12 e sem prazo, e prazo do serviço 15/12, quando aprovado, então a tarefa tem entrega 15/12 e 3 subtarefas com datas 10/12, 12/12 e 15/12.
- [ ] **CA-3**: Dado um orçamento sem prazo do serviço, quando clica em "Aprovado", então a janela pede a data e nada é criado até confirmar.
- [ ] **CA-4**: Dado um orçamento aprovado, quando "Aprovado" é chamado de novo (clique duplo ou outra aba), então nenhuma segunda tarefa nem segunda conta a receber é criada, e a resposta devolve a mesma O.S.
- [ ] **CA-5**: Dado um orçamento de R$ 43.600 com desconto geral de 5%, quando aprovado, então o Financeiro tem uma conta a receber pendente de R$ 41.420, documento "Proposta 0003", vencimento no prazo do serviço e ligada ao lead.
- [ ] **CA-6**: Dado um lead ativo, quando o orçamento dele é aprovado, então o lead fica Ganho, com data de fechamento e o valor do orçamento, o histórico registra a aprovação e **não** nasce uma segunda conta a receber pelo fluxo de lead ganho (spec 0074).
- [ ] **CA-7**: Dado um funil sem Workspace ligado, quando clica em "Aprovado", então nada muda e aparece "Ligue um Workspace a este funil para receber as O.S.", com o caminho até a configuração.
- [ ] **CA-8**: Dada uma O.S. com 1 subtarefa concluída, quando o orçamento ganha 1 item e muda o prazo de outro, e o usuário clica em "Atualizar O.S. pelo orçamento", então nasce 1 subtarefa, muda a data da não concluída e a concluída fica igual.
- [ ] **CA-9**: Dado um orçamento aprovado com conta a receber pendente, quando a venda é registrada como paga, então essa conta recebe a baixa e não nasce outra.
- [ ] **CA-10**: Dado um orçamento aprovado, então a tarefa e as subtarefas não contêm custo, margem nem preço por item.

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | Orçamento sem cliente (lead) | "Aprovado" pede para escolher o cliente antes; sem lead não há funil nem Workspace. |
| CB-2 | Funil ligado a mais de um Workspace | Usa o mesmo critério da "tarefa pelo lead" (o primeiro ligado). |
| CB-3 | Workspace ligado sem nenhuma coluna | Mesmo erro da "tarefa pelo lead"; nada é criado. |
| CB-4 | Tarefa da O.S. apagada depois | O ponteiro vira nulo (`onDelete: SetNull`); o cartão troca "Abrir O.S." por "Criar O.S. de novo". |
| CB-5 | Orçamento sem itens | Aprova e cria a O.S. sem subtarefas. |
| CB-6 | Prazo do item depois do prazo do serviço | Aceita, com aviso no editor ("item termina depois do serviço"). |
| CB-7 | Proposta antiga, criada antes desta mudança | Prazos nulos; o RF-3 pede o prazo do serviço na aprovação. |
| CB-8 | Venda paga sem passar por "Aprovado" | Fluxo de hoje: nasce a conta paga como sempre (RF-10 só age quando existe a conta da aprovação). |
| CB-9 | Usuário sem permissão de criar tarefa no Workspace | A aprovação usa a permissão do Forge (quem pode editar a proposta aprova); a tarefa é criada em nome desse usuário, como a "tarefa pelo lead". |
| CB-11 | Lead já tinha outra conta a receber (de outra venda) | A conta da aprovação é criada mesmo assim, pelo documento "Proposta {nº}"; o fluxo de lead ganho continua pulando, como hoje. |
| CB-10 | Falha ao criar a conta a receber ou ao marcar o lead como ganho | A O.S. e o status continuam; o aviso diz o que não foi feito, e o efeito pode ser refeito clicando em "Aprovado" de novo (idempotente). |

## 6. Decisões de design

### D-1: Só 3 colunas e 1 status

- `ForgeProposal.executionDueDate DateTime?`: prazo do serviço.
- `ForgeProposalProduct.dueDate DateTime?`: prazo do item.
- `ForgeProposal.serviceOrderActionId String? @unique`, relação com `Action` e `onDelete: SetNull`: qual tarefa é a O.S. deste orçamento.
- `ForgeProposalStatus.APROVADA`.
- **Por que o ponteiro em vez de achar a tarefa pelo link**: `Action.links` é texto livre e editável pela equipe; usar o link como chave quebraria a idempotência no primeiro ajuste de link.
- **Descartado**: tabela `ServiceOrder` (duplica a tarefa do Workspace e obriga a equipe a olhar outra tela); ajustes `serviceOrdersWorkspaceId` e `columnId` no Forge (já existe a ligação funil ↔ Workspace).

### D-2: Idempotência pela linha da proposta

- A aprovação trava a linha da proposta na transação. Se `serviceOrderActionId` já existe, devolve a tarefa existente sem criar nada.
- A conta a receber é procurada pelo documento "Proposta {nº}" antes de criar, como no `recordSaleInFinance`.

### D-3: Reaproveitar a "tarefa pelo lead"

- A escolha de Workspace e coluna sai de `create-action-by-lead.ts` para uma função de servidor compartilhada (`src/features/leads/server/resolve-lead-workspace.ts`), usada pela rota de hoje e pela aprovação. É a extração no segundo uso (S5).

### D-4: O.S. desatualizada é decisão do usuário

- Atualizar a O.S. automaticamente apagaria o que a equipe marcou como feito. Por isso RF-9 é um botão que só acrescenta e ajusta datas.

## 7. Impacto

- [x] Schema / migration: 1 valor de enum e 3 colunas anuláveis; só acrescenta.
- [x] Procedures oRPC: `forge.quotes.approve` e `forge.quotes.syncServiceOrder` (novos); `forge.proposals.*` e `forge.quotes.list` com os prazos e o vínculo da O.S.
- [x] Status novo: conferir os lugares que listam ou filtram status de proposta (painel do Forge, alertas `forge.proposal_status_changed`, Astro, MCP, chat do lead) para tratar Aprovada.
- [x] Venda do Forge: `recordSaleInFinance` dá baixa na conta da aprovação quando ela existe (RF-10).
- [x] Lead: reaproveita `publishLeadClosed` e o mesmo update de ganho da automação; nenhuma regra nova de funil.
- [ ] Inngest, env vars: nenhum.
- [x] Documentação: guia do Astro "Aprovar orçamento e gerar a O.S." (regra 21) e changelog do playbook de Apps.

## 8. Plano de testes

| Critério | Tipo | Como verificar |
| --- | --- | --- |
| CA-2, CA-5, CB-6 | automatizado | Funções puras de prazo dos itens e de valor da conta em `scripts/forge-quote-qa-check.ts`. |
| CA-1, CA-3, CA-6, CA-7, CA-10 | manual | EM ENG no banco de dev: ligar "Comercial EM ENG" a "Demandas EM ENG" e aprovar o orçamento nº 3. |
| CA-4 | manual (curl) | Duas chamadas seguidas de `forge.quotes.approve`; contar tarefas e contas. |
| CA-8, CA-9 | manual | Concluir uma subtarefa, mudar o orçamento e sincronizar; registrar a venda como paga. |

## 9. Riscos e rollback

- **Cobrança em dobro** (aprovação + venda paga): tratado pelo RF-10 e pelo CA-9.
- **Status novo quebrando listas** que só conhecem os status de hoje: levantamento no item de impacto antes de codar.
- **Equipe sem Workspace ligado ao funil**: a aprovação para com explicação (CA-7), em vez de criar a O.S. num lugar errado.
- **Rollback**: o botão some escondendo-o; as colunas são anuláveis e podem ficar. O valor `APROVADA` no enum não sai fácil do Postgres; se a funcionalidade for removida, as propostas aprovadas voltam para Enviada por script antes.

## 10. Segurança de dados

- A tarefa e as subtarefas da O.S. não levam custo, margem nem preço por item (CA-10): a equipe de campo não vê o comercial.
- Proposta, lead, Workspace e conta a receber são sempre da mesma `organizationId` (RNF-5).
- Aprovar exige "Editar" no Forge; a conta a receber respeita o acesso ao Financeiro (RF-6).

## 11. Changelog da spec

| Data | Autor | Mudança |
| --- | --- | --- |
| 2026-12-04 | Weydson (com Claude) | Criada. Substitui a "etapa 2 — O.S." da spec 0161: a O.S. é a tarefa do Workspace, sem tabela nova. |
| 2026-12-04 | Weydson (com Claude) | Revisão antes do código: o funil não tem "etapa de ganho"; RF-7 passa a marcar o lead como Ganho pelo caminho que já existe. Conta a receber pela função de lançamento que já existe, sem duplicar com o lead ganho (spec 0074). |
| 2026-12-04 | Weydson (com Claude) | Implementação. Ajustes: o "Aprovado" fica no cartão e na planilha de orçamentos (no editor ficam "Abrir O.S." e "Salvar e atualizar O.S."); a janela de aprovação sempre confirma o prazo do serviço, já preenchido quando existe. RF-11: o "Prazo de entrega" aparece na proposta do cliente; o prazo **por item** para o cliente **não entrou**. A tarefa é criada na própria transação da aprovação (idempotência, D-2) e os avisos e o gatilho "tarefa criada" saem depois do commit pelas mesmas funções de `createWorkspaceAction`. `Lead.amount` é gravado em centavos (spec 0074). A venda paga também não duplica se for registrada duas vezes depois da baixa. O link da O.S. volta para `/forge?tab=quotes&quote={id}`, que abre o orçamento. Conferência em `scripts/forge-quote-qa-check.ts` (CA-2, CA-5, CA-8, CB-6). |
