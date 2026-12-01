---
id: 0155
titulo: Dashboard "Uso de IA" no Admin, por empresa, app, função e modelo
dominio: ia
status: implementada
autor: João Gabriel (com Claude)
criada: 2026-11-30
atualizada: 2026-11-30
branch: feature/ia-dashboard-uso-admin-20261130
pr:
peso: leve
---

# 0155 — Dashboard "Uso de IA" no Admin

## 1. Contexto

Os donos da plataforma não têm uma visão única de quem usa IA, quanto e em quê. O Admin mostra só "Quem consumiu (30 dias)" em Créditos de IA, uma lista fixa de 30 dias sem filtro, gráfico ou detalhe por função. O Insights de cada empresa (spec 0093) mostra o consumo só para a própria empresa. A decisão sobre limitar o uso de algum cliente depende de enxergar isso antes.

Toda chamada de IA já grava uma linha em `usage_event` com empresa, usuário, app, função (`feature`/`action`), provedor, modelo, chave (plataforma ou empresa), tokens, custo em US$ e R$, Stars cobradas e receita. O cadastro `AI_RESOURCES` traduz `feature`/`action` em app e nome de função.

## 2. Objetivo

Uma página "Uso de IA" no Admin mostra, para qualquer período, quanto cada empresa usou de IA, em quais apps, funções e modelos, quanto isso custou à plataforma e quanto foi cobrado em Stars.

### Não-objetivos

- Limitar uso de cliente (debate separado).
- Tabela nova, agregação pré-calculada ou cron: lê `usage_event` na hora (D-1).
- Uso que não grava `usage_event` não aparece; a página avisa isso.
- Mensagens de WhatsApp (`kind = MESSAGE`), armazenamento e e-mail ficam fora: não são IA.

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | Aba "Uso" da página de IA do Admin (`/admin/ai-credits?tab=uso`, aba padrão), ao lado da aba "Créditos"; só admin do sistema. O menu tem um item só, "Uso e créditos de IA". |
| RF-2 | Período: hoje, 7 dias, 30 dias, este mês ou personalizado (até 366 dias), contado no horário de Brasília. |
| RF-3 | Filtros: empresa, app, IA (provedor) e chave (todas, plataforma, empresa). |
| RF-4 | Indicadores: tokens, custo para a plataforma (R$ e US$), receita em Stars (R$), margem, empresas ativas e chamadas, com variação contra o período anterior de mesmo tamanho. |
| RF-5 | Gráfico de uso por dia ou por semana, empilhado por app, em tokens ou em custo. |
| RF-6 | Ranking de empresas (tokens, custo, receita, chamadas, app principal), com link para o detalhe. |
| RF-7 | Quebra por app e função, e por IA e modelo, com participação no total e origem da chave. |
| RF-8 | Detalhe da empresa em `/admin/ai-credits/<id>`: os mesmos blocos filtrados nela, mais quem usou (usuários) e onde (funis). |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | Agregação no banco (uma consulta agrupada por dia, empresa, recurso, modelo e chave), nunca linha a linha. |
| RNF-2 | Usa o índice existente `(kind, created_at)`; sem migration. |
| RNF-3 | Custo da chave da empresa é estimado pelos tokens (o evento grava zero), como no relatório da spec 0093; uso sem preço conhecido é sinalizado, não somado como zero. |

## 4. Critérios de aceite

- [ ] **CA-1** — Período e filtros mudam todos os blocos de forma coerente: a soma do ranking de empresas é igual ao total de tokens.
- [ ] **CA-2** — Eventos `MESSAGE` não entram em nenhum número.
- [ ] **CA-3** — Uso com chave da empresa aparece com custo estimado e marcado como "chave da empresa".
- [ ] **CA-4** — Período personalizado acima de 366 dias, ou com fim antes do início, é recusado.
- [ ] **CA-5** — Usuário que não é admin do sistema não acessa a página nem a API.

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | `feature`/`action` fora do cadastro | Aparece com o próprio nome técnico, no app do `app_slug`. |
| CB-2 | Modelo sem preço (voz por minuto, por exemplo) | Custo mostrado como parcial, com aviso. |
| CB-3 | Período sem uso | Indicadores zerados e mensagem de vazio, sem erro. |
| CB-4 | Empresa apagada | O `onDelete: Cascade` já apaga os eventos; não há órfão. |

## 6. Decisões de design

### D-1 — Ler `usage_event` na hora, sem tabela de resumo
O volume atual cabe numa consulta agrupada. Tabela de resumo exigiria cron (S11) e migration (S4). Se a consulta passar de ~2 s em produção, a primeira resposta é um índice; resumo diário só depois de medir.

### D-2 — App e função vêm do cadastro `AI_RESOURCES`
É o mesmo cadastro que a tela "IA da empresa" e o Insights usam; o nome da função é o que o cliente vê.

## 9. Changelog

- 2026-11-30 — criada.
- 2026-11-30 — o filtro de app lista todos os apps do cadastro `AI_RESOURCES`, mesmo sem uso no período. Passam a registrar uso (só registro, sem cobrar Stars): montar o atendimento a partir de um roteiro (`astro.build-attendance`) e a amostra de voz do bot (`attendance.speech`).
- 2026-11-30 — "Créditos de IA" e "Uso de IA" viraram uma página só com abas no parâmetro `tab` da URL (nuqs), a pedido do time.
- 2026-11-30 — implementada e conferida em dev com o banco local (visão geral, detalhe de empresa, filtro de app, semana). Registros antigos sem provedor (ou "nasa_default") têm a IA deduzida pelo modelo (`toKnownAiProvider`, agora compartilhado com Créditos de IA), e o filtro de IA é aplicado depois dessa dedução. Funções fora do cadastro entram no app do mesmo prefixo. Verificação: `pnpm tsx --require ./scripts/_setup-server-only.cjs scripts/verify-ai-usage-dashboard.ts`.
