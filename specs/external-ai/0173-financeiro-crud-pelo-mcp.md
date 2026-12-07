---
id: 0173
titulo: Editar, dar baixa e cancelar no Financeiro pelo MCP do ÓRBITA
dominio: external-ai
status: em implementação
autor: João Gabriel
criada: 2026-12-07
atualizada: 2026-12-07
branch: feature/external-ai-mcp-finance-crud-20261207
pr:
peso: leve
---

# 0173 — Editar, dar baixa e cancelar no Financeiro pelo MCP do ÓRBITA

## 1. Contexto

A [spec 0144](0144-financeiro-pelo-mcp.md) deu à IA da pessoa leitura e criação no Financeiro, e deixou de fora editar,
dar baixa e cancelar (D-1: "dar baixa errado muda o saldo e não tem desfazer"). Na prática a IA cria um lançamento com
valor errado e não consegue corrigir, e não registra o pagamento que a pessoa conta na conversa. O CRUD completo do
Tracking pelo MCP (spec 0166 da branch do Tracking) já usa confirmação explícita para ações que mudam estado; a mesma
regra resolve o risco que a D-1 apontava.

## 2. Objetivo

A IA edita, dá baixa (total ou parcial), desfaz a baixa e cancela lançamentos, e edita e arquiva categorias e contatos,
com as mesmas permissões e os mesmos serviços da tela.

### Não-objetivos

- Excluir lançamento de vez (fica na tela).
- Aprovar ou recusar lançamento, PIX, boleto, régua, conciliação de extrato, contas bancárias, anexos.
- Corrigir a tela que deixa dar baixa em lançamento aguardando aprovação (ver Dívida).

## 3. Requisitos

- **RF-1 — Ferramentas novas**:

  | Ferramenta | O que faz | Permissão |
  | --- | --- | --- |
  | `finance_update_entry` | Descrição, valor, vencimento, categoria, contato, conta, documento e observação | `entries.edit` |
  | `finance_settle_entry` | Baixa total ou parcial, com data, conta e nota de como foi pago | `entries.edit` + `canSettle` |
  | `finance_undo_settlement` | Volta o lançamento pago ou parcial para pendente | `entries.edit` + `canSettle` |
  | `finance_cancel_entry` | Status "cancelado" (reversível pela tela) | `entries.delete` |
  | `finance_update_category` / `finance_archive_category` | Editar e arquivar categoria | `categories.edit` / `.delete` |
  | `finance_update_contact` / `finance_archive_contact` | Editar e arquivar contato | `contacts.edit` / `.delete` |

- **RF-2 — Mesmos serviços da tela**: edição por `updatePaymentEntryRecord`, baixa por `payPaymentEntryRecord`, desfazer
  por `updatePaymentEntryRecord` com valor pago zero. O cancelamento sai da rota para `cancelPaymentEntryRecord`,
  usado pela rota e pelo MCP. Contabilidade e PIX do banco acompanham, como na tela.
- **RF-3 — Escopo**: lançamento fora do escopo da pessoa (quem só vê os próprios) responde "não encontrado", como a tela.
- **RF-4 — Confirmação**: baixa, desfazer baixa, cancelar e arquivar só gravam com `confirm: true`. Sem ele, a ferramenta
  devolve o resumo do que vai acontecer (lançamento, valor, conta, avisos) e nada é gravado.
- **RF-5 — Conta da baixa**: sem `accountId`, vale a conta do lançamento. Sem nenhuma das duas, a baixa é recusada e a IA
  pergunta a conta (sem conta, o saldo das contas não muda).
- **RF-6 — Aprovação**: lançamento "Aguardando aprovação" não recebe baixa nem mudança de valor pelo MCP.
- **RF-7 — Registro**: toda ação entra no histórico com `(via <nome da IA>)`.

## 4. Critérios de aceite

- **CA-1**: baixa parcial de R$ 100 num lançamento de R$ 300 deixa PARCIAL com R$ 100 pago; outra de R$ 200 deixa PAGO.
- **CA-2**: baixa acima do que falta é recusada com o saldo devedor.
- **CA-3**: sem `confirm`, baixa, desfazer, cancelar e arquivar devolvem o resumo e não gravam.
- **CA-4**: pessoa sem `canSettle` recebe recusa na baixa e no desfazer.
- **CA-5**: lançamento aguardando aprovação recusa baixa e mudança de valor.
- **CA-6**: desfazer baixa volta para PENDENTE com pago zero e sem data de pagamento.
- **CA-7**: lançamento de outra empresa ou fora do escopo responde "não encontrado".
- **CA-8**: categoria e contato arquivados somem de `finance_list_*`.

## 5. Decisões

- **D-1 — Revê a D-1 da 0144**: com confirmação e com desfazer, o risco de um id trocado fica igual ao da tela.
- **D-2 — Resumo em vez de erro sem `confirm`**: a IA recebe o que mostrar ao usuário na mesma chamada.
- **D-3 — Sem exclusão definitiva**: cancelar resolve o caso de uso e tem volta.

## 6. Dívida e pendências

- A tela deixa dar baixa em lançamento "Aguardando aprovação" (`payPaymentEntryRecord` não confere). O MCP recusa antes;
  a correção no serviço é tarefa separada.
- Desfazer a baixa não recria o PIX ou boleto do banco que a baixa tirou do ar. A resposta avisa.

## Changelog

- 2026-12-07 — criada.
- 2026-12-07 — testada de ponta a ponta no banco local pelo `/api/mcp` com chaves (dono e perfil Lançador), numa empresa
  descartável: CA-1 a CA-8 conferidos. A rota da tela de cancelar passou a chamar `cancelPaymentEntryRecord`; ela não foi
  exercitada pela tela, só o serviço (pelo MCP).
- 2026-12-07 — renumerada de 0168 para 0173: o número 0168 já tinha sido usado por outras specs na main.
