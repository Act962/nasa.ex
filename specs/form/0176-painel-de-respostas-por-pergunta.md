---
id: 0176
titulo: Painel de respostas por pergunta no formulário
dominio: form
status: aprovada
autor: Weydson (com Claude)
criada: 2026-12-09
atualizada: 2026-12-09
branch: feature/W-forge-orcamento-os-novo-lead-20261208
pr:
peso: leve
---

# 0176 — Painel de respostas por pergunta no formulário

## 1. Contexto

Hoje a página de respostas de um formulário (`/form/responses/<formId>`) só lista as fichas, uma a uma. Quem precisa saber "quantas pessoas escolheram a opção B" ou "quantos responderam a pergunta 3" tem de abrir ficha por ficha ou exportar. Além disso, na lista "Todos os formulários" não há atalho para esse relatório.

O painel das **fichas** (`form-records-dashboard.tsx`, spec 0075) já desenha gráficos de barra. Ele é usado como referência visual, mas mostra totais de fichas, não respostas por pergunta.

## 2. Objetivo

Na página de respostas, cada pergunta do formulário ganha um cartão com o resumo das respostas: gráfico e números nas perguntas de alternativas, quantidade nas de resposta livre. A equipe pode reordenar os cartões e ocultar os que não interessam, e todos veem o mesmo painel.

### Não-objetivos

- Filtro por período, por lead ou por tracking no painel (fica para uma próxima versão, reaproveitando `date-range-filter.tsx`).
- Média, mínimo e máximo de campos numéricos e de data.
- Painel diferente por usuário: a arrumação é do formulário, igual para a equipe (decisão do Weydson em 2026-12-09).
- Exportar o painel em PDF ou imagem.
- Lista das respostas livres dentro do cartão (as fichas abaixo já mostram).

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | Na lista "Todos os formulários", cada linha ganha um botão de ícone "Relatório" (ao lado do botão de parar/publicar) que leva para `/form/responses/<formId>`. |
| RF-2 | Na página `/form/responses/<formId>`, entre o cabeçalho e as fichas, aparece o painel com um cartão por pergunta, na ordem do formulário. |
| RF-3 | Perguntas de alternativas (`RadioSelect`, `Dropdown`, `Checkbox`, `StarRating`): o cartão mostra cada opção com a quantidade, a porcentagem e uma barra horizontal. Em `Checkbox` uma resposta pode marcar várias opções; a porcentagem é sobre quem respondeu a pergunta. |
| RF-4 | Perguntas de resposta livre (`TextField`, `TextArea`, `MaskedField`, `DatePicker`, `FileUpload` e qualquer tipo não listado em RF-3): o cartão mostra "X de Y responderam" e quantos ficaram em branco. |
| RF-5 | Blocos que não são pergunta (`Heading`, `Paragraph`, `PageBreak`, `RowLayout`) não geram cartão. Perguntas dentro de grupos entram achatadas, na ordem (`flattenBlocks`). |
| RF-6 | Cada cartão tem um botão de ocultar. Perguntas ocultas ficam numa linha "N perguntas ocultas — mostrar", que permite reexibir. |
| RF-7 | Os cartões podem ser arrastados para mudar a ordem (`@dnd-kit`, já usado no projeto). |
| RF-8 | Ordem e perguntas ocultas são salvas no formulário e valem para toda a equipe. Só quem pode editar o formulário reordena ou oculta; quem só vê as respostas vê o painel como está. |
| RF-9 | O total "Y" considera apenas respostas enviadas (`completedAt` preenchido). Rascunhos não entram. |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | As contas são feitas no servidor, numa procedure só. O navegador recebe só os totais, nunca a lista de respostas. |
| RNF-2 | Formulário com 10 mil respostas monta o painel em menos de 3 s. As respostas são lidas em lotes (`select` só de `jsonResponse`), sem `include`. |

## 4. Critérios de aceite

- [ ] **CA-1** — Dado um formulário na lista, quando clico no ícone de relatório, então abro `/form/responses/<formId>`.
- [ ] **CA-2** — Dado um formulário com uma pergunta de escolha única com opções A/B/C e 4 respostas enviadas (A, A, B e uma em branco), então o cartão mostra A = 2 (67%), B = 1 (33%), C = 0, e "3 de 4 responderam".
- [ ] **CA-3** — Dada uma pergunta `Checkbox` em que uma resposta marcou A e B, então A e B contam 1 cada, e "responderam" conta 1.
- [ ] **CA-4** — Dada uma pergunta de texto com 5 respostas enviadas e 2 em branco, então o cartão mostra "3 de 5 responderam" e "2 em branco", sem gráfico.
- [ ] **CA-5** — Dado um rascunho (resposta sem `completedAt`), então ele não entra em nenhum número.
- [ ] **CA-6** — Quando oculto uma pergunta e outro usuário da equipe abre a página, então a pergunta também está oculta para ele.
- [ ] **CA-7** — Quando arrasto um cartão para outra posição e recarrego, então a ordem nova permanece.
- [ ] **CA-8** — Dado um usuário de outra organização que tenta ler o painel passando o `formId`, então recebe "não encontrado".
- [ ] **CA-9** — Dado um usuário que só vê respostas (não edita o formulário), então ele vê o painel, mas sem os controles de ocultar e arrastar, e a procedure de salvar recusa o pedido dele.

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | Formulário sem respostas | Painel mostra os cartões com zeros e um aviso "Ainda sem respostas". |
| CB-2 | Resposta tem um valor que não existe mais nas opções (opção renomeada ou apagada) | Conta numa linha "Outras respostas" no fim do cartão, para o total bater. |
| CB-3 | Pergunta nova adicionada depois de existirem respostas | Respostas antigas contam como "em branco" nela. |
| CB-4 | Pergunta apagada do formulário, mas presente em respostas antigas | Não aparece no painel (o painel segue o formulário atual). |
| CB-5 | Configuração salva cita pergunta que não existe mais | É ignorada; perguntas novas que não estão na ordem salva entram no fim, visíveis. |
| CB-6 | Resposta antiga com valor em string crua (formato antigo) | Lida por `parseResponse`, que já trata os dois formatos. |
| CB-7 | `StarRating` | Opções de 1 a N estrelas, mesmo sem lista de opções no bloco. |
| CB-8 | Duas pessoas reordenando ao mesmo tempo | Vale a última gravação (configuração inteira substituída); sem erro. |
| CB-9 | Formulário sem `FormSettings` (formulários antigos) | Painel funciona com a ordem do formulário e nada oculto; a primeira gravação cria a configuração. |

## 6. Decisões de design

### D-1 — Configuração no `FormSettings`, não em tabela nova
Uma coluna `responsesDashboard Json?` em `FormSettings` guarda `{ order: string[], hidden: string[] }` (ids de bloco). É configuração livre da tela, não é filtrada nem somada, então o `Json` é adequado (CLAUDE.md, S3). **Descartado:** tabela própria (um registro por formulário não tem ciclo de vida próprio) e preferência por usuário (decisão do Weydson: a equipe toda vê o mesmo painel).

### D-2 — Contas no servidor, lendo `jsonResponse` em lotes
Não há coluna por pergunta para agrupar no banco; as respostas estão no `jsonResponse`. A procedure lê as respostas enviadas em lotes de 1.000 (só `jsonResponse`) e soma em memória. **Descartado:** mandar as respostas para o navegador (vaza dados e não escala) e somar via SQL em JSON (formato duplo, antigo e novo, deixa a query frágil). Se um formulário passar de ~50 mil respostas, revisitar com cache.

### D-3 — Reaproveitar o que existe
`parseResponse` e `flattenBlocks` (`form-records/lib/response-values.ts`) para ler respostas e perguntas; Recharts e o estilo de barra do `form-records-dashboard.tsx`; `@dnd-kit` para arrastar. Nenhuma lib nova.

## 7. Segurança de dados

- A procedure de leitura exige sessão e confere que o formulário é da organização ativa (`organizationId`), como CA-8.
- Só totais saem do servidor: nenhum nome, telefone ou texto de resposta livre aparece no painel.
- A procedure de salvar exige a mesma permissão de editar o formulário (CA-9).

## 8. Plano de implementação

1. Migration: coluna `responses_dashboard` (jsonb, nula) em `form_settings`.
2. Procedures em `src/app/router/form/`: `getResponsesSummary` (leitura) e `updateResponsesDashboard` (salvar ordem e ocultos).
3. Hook `use-form-responses-summary.ts` em `src/features/form/hooks/`.
4. Componentes em `src/features/form/components/responses-dashboard/`: painel, cartão de alternativas, cartão de resposta livre.
5. Ícone "Relatório" na linha da lista de formulários.
6. Âncora do guia do Astro no ícone e no painel (regra 21).

## 9. Changelog

- 2026-12-09 — Criada e aprovada. Decisão: painel igual para a equipe toda.
- 2026-12-09 — Implementada. O gráfico das alternativas é feito com barras simples, sem Recharts: uma série por cartão não precisa da biblioteca. Salvar ordem e ocultas exige a permissão "Formulários · editar".
