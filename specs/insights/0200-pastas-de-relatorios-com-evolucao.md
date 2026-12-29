---
id: 0200
titulo: Pastas de relatórios salvos com gráfico de evolução
dominio: insights
status: aprovada
autor: Weydson (com Claude)
criada: 2026-12-27
atualizada: 2026-12-27
branch: feature/W-ponto-escala-de-trabalho-20261226
pr:
peso: completa
---

# 0200 — Pastas de relatórios salvos com gráfico de evolução

## 1. Contexto

Hoje "Relatórios salvos" é uma lista única com todos os relatórios da empresa. Cada relatório é uma "foto" dos números no dia em que foi salvo (`SavedInsightReport.snapshot`). A única forma de ver números ao longo do tempo é a "Evolução de campanhas", que só serve para tráfego da Meta e confundiu na prática: o usuário escolheu dois relatórios de Tracking e Formulários e o gráfico ficou vazio.

O que o usuário quer: salvar relatórios periodicamente sobre o assunto que interessa a ele (vendas de um funil, formulários, financeiro, tráfego) e ver, num lugar só, como esses números evoluíram.

## 2. Objetivo

Cada usuário organiza os relatórios que salvou em pastas, e cada pasta mostra um gráfico com a evolução dos números desses relatórios, com a lista de relatórios embaixo.

### Não-objetivos

- Pastas compartilhadas com a equipe. As pastas são de cada pessoa.
- Guardar relatórios de colegas nas próprias pastas (exigiria uma segunda tabela; ver D-2).
- Relatório em mais de uma pasta.
- Gráfico com dado ao vivo. O gráfico usa só os números que cada relatório guardou ao ser salvo.
- Salvar relatórios automaticamente de tempos em tempos (seria cron no Inngest; fica para depois, se pedirem).
- Mudar o conteúdo do relatório salvo ou a página de ver um relatório.

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | O usuário cria, renomeia e apaga pastas suas. Só ele vê as próprias pastas. |
| RF-2 | Ao salvar um relatório ("Salvar relatório"), o usuário escolhe uma pasta sua (opcional; padrão: sem pasta). |
| RF-3 | O autor de um relatório pode movê-lo para outra pasta sua ou tirá-lo da pasta. Quem não é o autor não move. |
| RF-4 | Apagar uma pasta não apaga os relatórios: eles ficam "sem pasta". |
| RF-5 | A página "Relatórios salvos" mostra, à esquerda ou no topo, as pastas: "Todos os relatórios" (fixa, tudo da empresa, como hoje), "Evolução de campanhas" (fixa), e as pastas do usuário. |
| RF-6 | Dentro de uma pasta: no topo, um gráfico com um ponto por relatório, em ordem da data salva; embaixo, os relatórios da pasta em lista ou bloco, com o mesmo cartão de hoje (ver, copiar link, apagar). |
| RF-7 | O usuário escolhe o número do gráfico entre os indicadores do catálogo do Insights que existem nos relatórios da pasta, só dos apps marcados em cada relatório. Só aparecem os que pelo menos 2 relatórios têm. O gráfico abre no primeiro indicador que mudou entre os relatórios. |
| RF-8 | Com menos de 2 relatórios que tenham o número escolhido, o gráfico explica que precisa de pelo menos 2 e como salvar. |
| RF-9 | A pasta "Evolução de campanhas" junta sozinha os relatórios da empresa salvos com o app Satélites e mostra o gráfico por campanha que já existe hoje. Ela não é gravada no banco. |
| RF-10 | A escolha entre lista e bloco fica lembrada no navegador. |
| RF-11 | O Astro aprende a mostrar onde criar pasta (guia na tela, regra 21). |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | Listar uma pasta faz no máximo 2 consultas, sem N+1. O gráfico lê só os campos necessários do `snapshot`, no servidor. |
| RNF-2 | Toda leitura e escrita filtra por `organizationId` da sessão e, para pastas, por `userId` da sessão. |
| RNF-3 | Nada de Inngest, env var ou flag. |

## 4. Critérios de aceite

- [ ] **CA-1** — Dado o usuário A, quando ele cria a pasta "Vendas", então ela aparece só para A; o usuário B da mesma empresa não a vê nem a acessa pelo id.
- [ ] **CA-2** — Dado que A salva um relatório escolhendo "Vendas", quando abre a pasta, então o relatório aparece na lista e conta como ponto no gráfico.
- [ ] **CA-3** — Dado um relatório de B, quando A tenta movê-lo para uma pasta sua (pela tela ou chamando a rota), então é recusado.
- [ ] **CA-4** — Dado que A apaga a pasta "Vendas" com 3 relatórios, então os 3 continuam em "Todos os relatórios", sem pasta.
- [ ] **CA-5** — Dada uma pasta com 3 relatórios de Tracking salvos em dias diferentes, quando A escolhe "Leads ganhos", então o gráfico mostra 3 pontos em ordem de data com os valores guardados em cada relatório.
- [ ] **CA-6** — Dada uma pasta com relatórios só de Formulários, então "Investido" não aparece na escolha de número.
- [ ] **CA-7** — Dada uma pasta com 1 relatório, então o gráfico mostra a explicação de que precisa de 2.
- [ ] **CA-8** — A pasta "Evolução de campanhas" mostra só relatórios com o app Satélites e o gráfico por campanha de hoje continua funcionando.
- [ ] **CA-9** — "Todos os relatórios" mostra exatamente o que a página mostra hoje.
- [ ] **CA-10** — Um usuário de outra empresa não lista, não abre e não altera pasta nem relatório passando o id.

## 5. Casos de borda

- **Relatórios antigos** (salvos antes desta mudança): ficam sem pasta e aparecem em "Todos os relatórios". Funcionam no gráfico se forem movidos para uma pasta e tiverem o número.
- **Snapshot sem o número** (relatório salvo sem aquele app, ou formato antigo): o relatório entra na lista mas não vira ponto daquele número.
- **Relatório de autor que saiu da empresa**: continua em "Todos os relatórios"; pastas desse autor somem junto com o usuário.
- **Dois relatórios no mesmo dia**: viram dois pontos, com a hora no rótulo.
- **Nome de pasta repetido**: permitido (é só do usuário); limite de 60 caracteres.
- **Pasta "Evolução de campanhas" vazia**: mostra a explicação que existe hoje.
- **Usuário sem pastas**: vê só as duas pastas fixas e o botão "Nova pasta".

## 6. Decisões de design

### D-1 — Tabela nova pequena em vez de coluna de texto

Uma coluna `folderName` no relatório evitaria a tabela, mas não deixa criar pasta vazia nem renomear sem mexer em vários relatórios, e misturaria pastas de pessoas diferentes. As pastas existentes no schema (`NBoxFolder`, `WorkspaceFolder`, `WorkflowFolder`) são de outros apps, com campos e regras próprios; reaproveitar uma delas acoplaria domínios. A tabela nova é pequena: `id`, `organizationId`, `userId`, `name`, `createdAt`, `updatedAt`; índice `(organizationId, userId)`; apaga em cascata com o usuário e a empresa. Volume esperado: poucas linhas por usuário.

### D-2 — `folderId` no relatório, só o autor arquiva

`SavedInsightReport` ganha `folderId String?` com `onDelete: SetNull` e índice. Como cada relatório tem um autor, só ele o coloca nas próprias pastas. Deixar qualquer pessoa arquivar relatório de colega em pasta própria exigiria uma tabela de ligação (pasta ↔ relatório); fica fora até alguém precisar.

### D-3 — "Evolução de campanhas" é pasta virtual

Gravar a pasta para cada usuário criaria linhas para todo mundo e um caso especial para "não deixe apagar". Ela é montada na tela a partir dos relatórios com o app Satélites, reaproveitando `CampaignsEvolution` e `getCampaignsEvolution`.

### D-4 — Números do gráfico lidos do snapshot que já existe

O relatório já guarda `snapshot.tracking` (totais), `snapshot.apps` (resumo por app) e `snapshot.metaAds`. Um leitor único no servidor (`readReportMetrics(snapshot)`) extrai a lista fixa de números do RF-7, devolvendo só o que existir. Não se cria campo novo nem `Json` novo; o `snapshot` continua sendo payload congelado, e só esse leitor conhece o formato.

## 7. Impacto

- **Schema**: model `InsightReportFolder` + coluna `folder_id` em `saved_insight_report`. Migration só aditiva.
- **Rotas oRPC** (`src/app/router/insights/saved-reports/`): `listFolders`, `createFolder`, `renameFolder`, `deleteFolder`, `moveReport`, `getFolderEvolution`; `saveReport` e `listSavedReports` ganham `folderId` opcional.
- **Tela**: página `/insights/relatorios` com seletor de pastas, gráfico e lista/bloco; diálogo "Salvar relatório" com escolha de pasta. Hooks em `src/features/insights/hooks/use-insights-report-folders.ts` (regra 9).
- **Astro**: âncoras e guia "Organizar relatórios em pastas".
- Sem Inngest, sem env var.

## 8. Plano de testes

- Script `scripts/insights-report-folders-qa-check.ts` com os casos do leitor de números (CA-5, CA-6, CA-7 e snapshot antigo) e das regras de dono (CA-1, CA-3, CA-10).
- Conferência na tela, porta 3000: criar pasta, salvar relatório nela, mover, apagar pasta, trocar lista/bloco, pasta de campanhas.

## 9. Riscos e rollback

- **Risco**: o formato do `snapshot` mudou ao longo do tempo; relatórios antigos podem não ter alguns números. Mitigação: o leitor tolera ausência e o relatório só não vira ponto.
- **Risco**: alguém esperar que a pasta seja vista pela equipe. A tela diz "Suas pastas".
- **Rollback**: a coluna é opcional e a tabela é nova; voltar o código deixa os relatórios como hoje. Remoção da tabela/coluna em migration separada, se descartado.

## 10. Changelog da spec

- 2026-12-27 — Criada.
- 2026-12-27 — Aprovada e implementada. As pastas ficam como etiquetas no topo da página "Relatórios salvos" (endereço `?pasta=`). O gráfico lê no máximo os 120 relatórios mais recentes da pasta. A lista passou a usar hooks (regra 9) e ganhou a troca blocos/lista. Conferência em `scripts/insights-report-folders-qa-check.ts`.
- 2026-12-27 — RF-7 e D-4 mudaram: a lista fixa de 10 números deixava o gráfico zerado quando o relatório tinha outros números. Agora o gráfico oferece todos os indicadores do catálogo do Insights (`insights-metric-catalog`, os mesmos que a tela do relatório mostra), só dos apps marcados no relatório, e abre no primeiro indicador que mudou entre os relatórios.
- 2026-12-27 — RF-5 e CA-9 mudaram, a pedido: as pastas viraram cards do mesmo tamanho dos relatórios, na própria grade, mostrando os relatórios guardados nelas; "Nova pasta" fica no canto superior direito; dentro da pasta, "← Todos os relatórios" volta. A tela inicial mostra as pastas e, depois, os relatórios que não estão em pastas do usuário (os que estão aparecem dentro do card da pasta). Ganhou "Editar nome" do relatório, só para o autor.
- 2026-12-27 — Imprimir e compartilhar em folha A4 (a pedido): cards de relatório e de pasta (e o topo da pasta aberta) ganharam os ícones Imprimir e Compartilhar (PDF A4 ou PNG; "Copiar link público" quando o relatório tem link). Versões para imprimir em `/insights/imprimir/relatorio/[id]` e `/insights/imprimir/pasta/[id]`, só para quem está logado na empresa (pasta: só o dono). "Ver" passa a abrir a versão para imprimir, então relatório sem link público também abre. Captura com `html2canvas-pro` (o `html2canvas` comum falha com as cores oklch/lab do tema). Conteúdo do relatório extraído para `saved-report-document.tsx`, usado também pela página pública.
- 2026-12-27 — Página Modelos ganha 24 modelos (6 gerais e um ou mais por app), com filtro por app. Tocar num modelo abre a Visão Geral com apps, período e Gráfico Cruzado prontos e sugere o nome ao salvar. Catálogo em `lib/report-templates.ts`, sem tabela.
- 2026-12-29 — revisão da PR 620: o PDF é desenhado folha por folha e comprimido (pasta longa saía em branco por passar do limite de imagem do navegador). PNG muito comprido sai inteiro, com menos definição.
