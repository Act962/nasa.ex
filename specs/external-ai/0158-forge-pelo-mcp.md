---
id: 0158
titulo: CRUD completo do Forge pelo MCP do ÓRBITA
dominio: external-ai
status: implementada
autor: João Gabriel
criada: 2026-12-02
atualizada: 2026-12-02
branch: feature/external-ai-mcp-forge-20261202
pr:
peso: completa
---

# 0158 — CRUD completo do Forge pelo MCP do ÓRBITA

## 1. Contexto

O Forge guarda produtos, propostas (com itens, desconto e link público), contratos (com assinantes e link de
assinatura) e modelos de contrato. Pedido do time: os apps no MCP precisam de controle completo — criar, ler, editar e
apagar — e não só parte disso. O Forge é o primeiro app feito com essa regra desde o começo.

Criar e editar proposta e contrato moram nas rotas, com efeitos próprios: número sequencial, Stars ao criar e ao
enviar, alerta de mudança de status, efeitos de proposta paga e as travas de contrato já assinado.

## 2. Objetivo

Pela IA, a pessoa faz tudo que a tela faz com produtos, propostas, contratos e modelos de contrato, com as mesmas regras
e efeitos, e lê as configurações comerciais.

### Não-objetivos

- Catálogo de preços e simulador de licitação (só equipe da plataforma).
- Assinar contrato no lugar do cliente, registrar venda de balcão, gerar link de pagamento no gateway.
- Mudar a aparência da proposta e as configurações (inclusive as chaves dos gateways, que nunca saem).

## 3. Requisitos

### Funcionais

- **RF-1 — App novo no MCP**: entrada `forge` em `MCP_APPS`, liberada a quem pode ver o app `forge` ou `forge-contracts`
  na matriz de permissões da empresa. Chave nova ganha o escopo; chave antiga não. Na chave, só as empresas dela.
- **RF-2 — Permissão**: matriz da empresa (`resolveOrgPermissions` + `isOrgActionAllowed`, a mesma do Astro): app
  `forge` para produtos e propostas, `forge-contracts` para contratos e modelos; `view`, `create`, `edit`, `delete`.
- **RF-3 — Ferramentas (CRUD por recurso)**:

  | Recurso | Ler | Criar | Editar | Apagar |
  | --- | --- | --- | --- | --- |
  | Produto | `forge_list_products` | `forge_create_product` | `forge_update_product` | `forge_delete_product` |
  | Proposta | `forge_list_proposals`, `forge_get_proposal` | `forge_create_proposal` | `forge_update_proposal`, `forge_set_proposal_status` | `forge_delete_proposal` |
  | Contrato | `forge_list_contracts`, `forge_get_contract` | `forge_create_contract` | `forge_update_contract` | `forge_delete_contract` |
  | Modelo de contrato | `forge_list_contract_templates` | `forge_create_contract_template` | `forge_update_contract_template` | `forge_delete_contract_template` |
  | Configurações | `forge_get_settings` | — | — | — |
  | Automação (spec 0175) | `forge_get_automation` | — | `forge_update_automation_step`, `forge_set_notice_numbers`, `forge_set_default_contract_template` | — |

  Contrato tem cliente (`leadId`) em `forge_create_contract` e `forge_update_contract`. A automação só muda com dono, administrador ou moderador, com as mesmas regras da tela (`features/forge/server/event-rule-commands.ts`).

- **RF-4 — Regra de apagar (vale para todos os apps do MCP daqui para frente)**: apagar pede `confirm: true`; a
  instrução manda mostrar o item ao usuário e esperar o "sim". Bloqueios:
  - produto usado em proposta: recusa e sugere tirar das propostas antes;
  - proposta paga ou com contrato com assinatura: recusa e sugere cancelar;
  - contrato com alguma assinatura: recusa e sugere mudar a situação para cancelado.
- **RF-5 — Mesmos efeitos da tela**: criar e editar proposta e contrato passam pelas funções das rotas (D-1): número
  sequencial, Stars (criar proposta, enviar proposta, criar contrato), alerta de mudança de status, efeitos de proposta
  paga, travas de contrato assinado e assinatura nunca sobrescrita.
- **RF-6 — Referências da mesma empresa**: cliente (lead), responsável (membro), produtos, proposta e modelo de outra
  empresa são recusados. As rotas da tela hoje não conferem isso.
- **RF-7 — Totais**: `forge_get_proposal` e a lista devolvem os totais por `summarizeProposalTotals` (o cálculo da
  página pública), em reais.
- **RF-8 — Links**: proposta traz o link público (`/proposta/<token>`); contrato traz o link de assinatura de cada
  assinante (`/contrato/<token>`) e quem já assinou.
- **RF-9 — Registro com o nome da IA**: escritas entram no histórico de atividades com `(via <IA>)`.
- **RF-10 — Instruções do app**: confirmar antes de enviar proposta (cobra Stars), marcar paga (dispara efeitos),
  criar contrato (cobra Stars) e apagar qualquer coisa.

### Não-funcionais

- **RNF-1**: nenhuma tabela, migration, flag ou função do Inngest.
- **RNF-2**: as rotas `forge.proposals.create/update` e `forge.contracts.create/update` mudam só de lugar.

## 4. Critérios de aceite

- **CA-1**: criar produto, proposta com dois itens e desconto, e ler a proposta com o total igual ao da página pública.
- **CA-2**: editar itens da proposta troca a lista inteira; mudar para ENVIADA cobra Stars uma vez por chamada.
- **CA-3**: criar contrato a partir da proposta usa o total dela e o cliente como assinante, e devolve o link.
- **CA-4**: editar contrato com assinatura só aceita data de término; apagar é recusado.
- **CA-5**: apagar sem `confirm: true` é recusado; produto em uso não se apaga.
- **CA-6**: cliente, produto ou modelo de outra empresa é recusado.
- **CA-7**: sem a permissão certa (ex.: só ver), escrever é recusado.
- **CA-8**: chave antiga não recebe as ferramentas `forge_*`.

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | SKU repetido | Recusa: "Já existe um produto com esse SKU". |
| CB-2 | Proposta sem itens | Pode, como rascunho; enviar sem itens é recusado. |
| CB-3 | Valor do item omitido | Usa o valor do produto. |
| CB-4 | Status inválido para a transição (ex.: PAGA → RASCUNHO) | Recusa: só a tela volta proposta paga. |

## 6. Decisões de design

### D-1 — Criar e editar proposta e contrato viram funções do domínio

- `features/forge/server/proposal-commands.ts` e `contract-commands.ts`, chamadas pelas rotas e pelo MCP.

### D-2 — Produtos e modelos de contrato direto no MCP

- As rotas fazem um `create/update/delete` com `organizationId`, sem efeito nenhum; extrair seria indireção sem ganho.

## 7. Dívida e pendências

- As rotas do Forge não conferem se cliente, responsável, produtos, proposta e modelo são da empresa; o MCP confere.
- O roteador do Forge não aplica a matriz de permissões do app (`appRouterPermission`), só login e empresa.
- `forge_proposal_send` cobra Stars a cada mudança para ENVIADA, sem conferir se já tinha sido enviada (já era assim na
  tela). O MCP só chama quando o status muda de fato.
- Datas sem hora gravadas pela tela viram meia-noite UTC e aparecem como o dia anterior em Brasília (ex.: validade
  31/12 mostrada como 30/12). O MCP grava meio-dia de Brasília; a tela não foi mexida.
- Cálculo de total repetido em quatro lugares, um (Astro) ignorando descontos.

## Changelog

- 2026-12-02 — criada.
- 2026-12-02 — testada de ponta a ponta no banco local pelo `/api/mcp`, numa empresa descartável: CA-1 a CA-8
  conferidos (total da proposta igual à conta e à página pública, troca de itens, enviar sem cobrar de novo, contrato
  a partir da proposta com o cliente como assinante e link, travas de contrato com assinatura parcial e total, apagar
  sem confirm recusado, produto em uso não se apaga, referências de fora recusadas, membro só com ver recusado em
  criar e apagar, chave antiga sem as ferramentas). A página pública abriu a proposta criada pela IA.
| 2026-12-08 | João Gabriel (com Claude) | Automação da proposta e do contrato pelo MCP (spec 0175): `forge_get_automation`, `forge_update_automation_step`, `forge_set_notice_numbers`, `forge_set_default_contract_template`; cliente (`leadId`) nos contratos. |
