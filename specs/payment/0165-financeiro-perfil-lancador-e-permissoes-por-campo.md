---
id: 0165
titulo: Perfil "Lançador" e permissões por campo do Financeiro, por usuário
dominio: payment
status: aprovada
autor: Weydson
criada: 2026-12-04
atualizada: 2026-12-04
branch: feature/W-ponto-marcacao-adicional-20261203
pr:
peso: completa
---

# 0165 — Perfil "Lançador" e permissões por campo do Financeiro, por usuário

## 1. Contexto

Empresas como a EM ENG querem que um funcionário (ex.: quem compra material na obra) **lance despesas ou receitas** sem ver o saldo da empresa, o Painel, o Fluxo de caixa, a DRE nem o que os outros lançaram.

O que existe hoje:

- **Dois controles para o mesmo módulo**:
  1. `/settings/permissions` (tabelas `OrgPermission` por papel e `MemberAppPermission` por usuário, chave `financeiro`): Ver, Criar, Editar, Excluir, **Aprovar** e **Pagar**. Hoje só Aprovar/Pagar, os avisos e o perfil ERP do lead leem essa chave.
  2. **Acesso do Financeiro** (`PaymentAccess`, spec 0007): lista de quem entra no módulo, com papel (Visualizador, Editor, Administrador, Proprietário) e ajuste por área em `permissions` (Json): `dashboard`, `entries`, `accounts`, `categories`, `contacts`, `settings` × ver/criar/editar/excluir. Editado em Financeiro → Acesso (`access-panel.tsx`).
- O controle 2 **já é aplicado no servidor**: o middleware `requirePaymentAccess(recurso, ação)` guarda ~65 rotas, e `resolvePaymentPermissions` é a mesma resposta para as rotas, os anexos (REST), as ferramentas do Astro e o MCP.
- **O que falta para o caso "só lança"**:
  - "Ver lançamentos" é tudo ou nada: quem lança vê as receitas e despesas da empresa inteira.
  - "Criar lançamento" libera receita e despesa juntas.
  - Para lançar é preciso escolher a conta, e a lista de contas (`accounts.view`) traz o saldo.
  - A tela mostra todas as abas para todos; sem permissão, cada uma dá erro em vez de sumir.
  - Quem administra procura em `/settings/permissions` e não acha esse controle.

## 2. Objetivo

O Master define, por usuário, exatamente o que ele faz e vê no Financeiro. Existe um perfil pronto "Lançador": lança receitas e/ou despesas, vê só o que ele mesmo lançou e não vê saldos nem relatórios da empresa.

### Não-objetivos

- Unificar os dois controles numa tabela só (fica registrado como dívida; ver D-4).
- Permissão por conta bancária ou por categoria ("só lança na conta do caixa da obra"): próxima etapa, se pedirem.
- Mudar quem aprova ou paga (continua em Aprovar/Pagar, spec existente).

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | **Escopo dos lançamentos** por usuário: "Todos da empresa" (padrão, como hoje) ou **"Só os que ele lançou"** (`createdById` = ele). Vale para listar, abrir, editar, excluir, anexos, cobranças, lembretes e totais das listas. |
| RF-2 | **Tipos permitidos** por usuário: Receitas, Despesas ou as duas (padrão). Vale para criar, listar, editar e excluir. |
| RF-3 | **Escolher conta, categoria e contato sem ver valores**: quem pode criar lançamento recebe só id, nome e tipo das contas (sem saldo), mesmo sem "ver contas". |
| RF-4 | **Abas conforme a permissão**: Painel, Fluxo de caixa, Projeção, DRE e DRO só com "ver painel"; Contas só com "ver contas"; Conciliação e Extratos só com escopo "Todos"; Contábil só com "ver painel". Abas proibidas não aparecem (nem pela URL `?tab=`). A tela abre na primeira aba permitida. |
| RF-5 | **Perfil pronto "Lançador"**, aplicado com um clique: papel Editor + Painel, Contas (ver/editar), Configurações e Conciliação desligados; lançamentos criar/editar com escopo "Só os meus"; tipos escolhidos pelo Master. Depois o Master pode ajustar campo a campo. |
| RF-6 | **Em `/settings/permissions`**, no detalhe de cada usuário, o cartão Financeiro ganha **"Personalizar Financeiro"**: liga/desliga o acesso ao módulo, escolhe papel ou perfil e ajusta cada campo (a mesma matriz de Financeiro → Acesso, que continua existindo). |
| RF-7 | **Astro e MCP** respeitam escopo e tipos: as ferramentas que listam ou somam lançamentos filtram como a tela; as de painel, saldo e relatórios exigem "ver painel". |
| RF-8 | **Caminhos paralelos** respeitam "ver painel": indicadores financeiros do Insights (painel, métricas do layout, séries de receita/despesa, cruzamentos e relatório de funis) e a busca de lançamentos do Astro (`search-entities`, tipo `payment_entry`). |
| RF-9 | **Dar baixa** por usuário (`canSettle`): desligado, ele lança em aberto e não marca como pago (nem pela edição, nem pelo Astro). Padrão: ligado, como sempre. Anexar comprovante nos próprios lançamentos continua permitido. |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | O filtro é **sempre no servidor**, na mesma função que já resolve a permissão (`resolvePaymentPermissions`). A tela só esconde; quem decide é a rota. |
| RNF-2 | Sem tabela nova. Escopo e tipos entram no ajuste por usuário que já existe (`PaymentAccess.permissions`), lidos e validados pelo `resolveEffectivePermissions`. |
| RNF-3 | Usuários e ajustes que já existem continuam iguais (escopo "Todos", os dois tipos). |
| RNF-4 | Índice `(organizationId, createdById)` em `payment_entries` para o filtro "só os meus" não varrer a tabela. Única migration. |

## 4. Critérios de aceite

- [ ] **CA-1**: Dado o usuário Lançador da EM ENG, quando abre o Financeiro, então só vê as abas de lançamento permitidas; o Painel, o Fluxo de caixa, a DRE e as Contas não aparecem, nem por `?tab=dashboard`.
- [ ] **CA-2**: Dado o Lançador, quando chama `payment/entries/list` (pela tela ou direto pela rota), então só recebe lançamentos com `createdById` dele, e os totais da lista somam só esses.
- [ ] **CA-3**: Dado o Lançador só de Despesas, quando tenta criar uma receita pela rota, então recebe 403; na tela, o botão de receita não aparece.
- [ ] **CA-4**: Dado o Lançador, quando abre o formulário de lançamento, então escolhe a conta pelo nome e a resposta da rota não contém saldo.
- [ ] **CA-5**: Dado o Lançador, quando chama `payment/dashboard`, `getCashflow`, `getPaymentProjection`, `getIncomeStatement` ou `accounts/list`, então recebe 403.
- [ ] **CA-6**: Dado o Lançador, quando tenta editar, excluir ou anexar arquivo a um lançamento de outra pessoa pelo id, então recebe 404 (não revela que existe).
- [ ] **CA-7**: Dado o Lançador, quando pergunta ao Astro "qual o saldo da empresa?" ou "quanto gastamos este mês?", então o Astro responde que ele não tem acesso, e "o que eu lancei?" lista só os dele.
- [ ] **CA-8**: Dado o Lançador, quando abre o Insights, então os indicadores financeiros não aparecem.
- [ ] **CA-9**: Dado o Master, quando abre `/settings/permissions` → usuário → "Personalizar Financeiro" e aplica "Lançador", então a mudança vale na hora para as rotas (sem sair e entrar).
- [ ] **CA-10**: Dado um usuário que já tinha acesso antes desta mudança, então ele continua vendo e fazendo exatamente o mesmo.

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | Lançamento antigo sem `createdById` | Não entra em "só os meus" de ninguém. |
| CB-2 | Lançamento criado por automação (lead ganho, orçamento aprovado, cobrança) | `createdById` é quem disparou ou o responsável; só aparece para ele no escopo "só os meus". |
| CB-3 | Lançador altera a conta de um lançamento dele | Pode escolher qualquer conta ativa pelo nome; não vê saldo antes nem depois. |
| CB-4 | Lançador com escopo "só os meus" e "pagar" ligado | Paga só os dele. Aprovar continua pela regra de Aprovar. |
| CB-5 | Parcelas geradas a partir de um lançamento dele | Todas ficam com o `createdById` dele. |
| CB-6 | Master muda o perfil enquanto o Lançador está com a tela aberta | A próxima chamada já respeita; a tela recarrega as permissões ao receber 403. |
| CB-7 | Usuário fora da lista de acesso do Financeiro | Continua sem entrar no módulo (spec 0007); "Personalizar Financeiro" mostra "Sem acesso" com o botão para dar acesso. |
| CB-8 | Exportação, extrato ou conciliação | Exigem escopo "Todos"; o Lançador não vê essas opções. |

## 6. Decisões de design

### D-1: Escopo e tipos dentro da matriz que já existe

- **Escolha**: o Json `PaymentAccess.permissions` ganha `entryScope: "ALL" | "OWN"`, `entryTypes: { receivable, payable }` e `canSettle`. `resolveEntryRules` lê os três, com padrão "ALL", os dois tipos e baixa ligada; a matriz de áreas (`resolveEffectivePermissions`) não muda.
- **Por quê**: o Json já é a configuração livre por usuário dessa tela, é validado num só lugar e é lido por todos os caminhos (rotas, REST, Astro, MCP).
- **Descartado**: tabela nova de permissão por campo (terceiro controle para o mesmo módulo); colunas novas em `PaymentAccess` (nada filtra ou soma por elas; viraria migration sem ganho).

### D-2: "Lançador" é um perfil (atalho), não um papel novo

- **Escolha**: botão que preenche a matriz. O papel continua Editor.
- **Por quê**: sem migration de enum e o Master pode ajustar depois. Um papel novo duplicaria a matriz.

### D-3: Uma função para o filtro

- `paymentEntryScopeWhere(resolved)` devolve o pedaço do `where` (`createdById` e `type`). Toda rota, ferramenta do Astro ou do MCP que lista, soma ou abre lançamento por id usa a função. Sem ela, um caminho esquecido vaza valores (é o risco principal).

### D-5: Astro e MCP recusam por padrão quem é restrito

- `assertPaymentToolAccess` (Astro) e `assertFinanceAccess` (MCP) ganham `scopeAware`. Sem ele, quem só vê os próprios lançamentos é recusado. Só listar lançamentos, listar categorias/contatos e lançar declaram `scopeAware` e aplicam o filtro. Ferramenta nova nasce segura.
- Consequência: o Lançador não edita, não dá baixa e não usa extrato, caixa de entrada, lembretes e documentos pelo Astro; usa a tela.

### D-6: Restrito nunca vê painel nem contas

- `requirePaymentAccess("dashboard" | "accounts", "view")` recusa escopo restrito mesmo com o campo ligado: os dois mostram números da empresa inteira. Extrato, conciliação, caixa de entrada, cobranças, régua, contratos ativos e Contábil usam `requireFullEntryScope()`.

### D-4: Os dois controles continuam (dívida assumida)

- `/settings/permissions` passa a **editar** o `PaymentAccess` daquele usuário, sem criar uma cópia. Os interruptores de papel que já existem (Aprovar, Pagar) continuam onde estão.
- **Dívida**: dois lugares de verdade (`OrgPermission.financeiro` e `PaymentAccess`). O certo seria um só; fica para uma spec própria, porque mexe em aprovação e avisos.

## 7. Impacto

- [x] Schema / migration: só o índice `(organization_id, created_by_id)` em `payment_entries`.
- [x] Procedures oRPC: filtro de escopo/tipo nas rotas de lançamentos, anexos, cobranças, lembretes, clientes, inbox; nova `payment/accounts/listOptions` (id, nome, tipo); `getMyPaymentAccess` já devolve a matriz efetiva e passa a incluir escopo e tipos; `permissions` ganha a leitura/gravação do `PaymentAccess` de um membro (só Master/Proprietário).
- [x] UI: abas do Financeiro por permissão; formulário de lançamento com a lista de contas sem saldo; "Personalizar Financeiro" em `/settings/permissions`; perfil "Lançador" em Financeiro → Acesso.
- [x] Astro e MCP: filtros nas ferramentas de lançamentos; painel e relatórios exigindo "ver painel".
- [x] Insights: indicadores financeiros exigindo "ver painel".
- [ ] Automações (Inngest): nenhuma.
- [ ] Env vars: nenhuma.

## 8. Plano de testes

| Critério | Tipo | Como verificar |
| --- | --- | --- |
| CA-2, CA-3, CA-6, CA-10, CB-1 | automatizado | `scripts/payment-launcher-qa-check.ts`: `resolveEffectivePermissions` (padrões antigos iguais) e `paymentEntryScopeWhere`. |
| CA-1, CA-4, CA-5, CA-9 | manual (rota + tela) | Usuário de teste Lançador na EM ENG local: cada rota da seção 7 chamada direto, esperando 403/404 ou só os lançamentos dele. |
| CA-7, CA-8 | manual | Astro e Insights com o usuário Lançador. |

## 9. Riscos e rollback

- **Vazamento por caminho esquecido** (exportação, Astro, MCP, Insights, aviso por WhatsApp com valor): mitigado pela função única (D-3) e pela lista de rotas do plano de testes. Na implementação, um `grep` por `paymentEntry.` fora de `features/payment` entra no PR.
- **Tirar acesso de quem tinha**: o padrão é o comportamento de hoje (RNF-3, CA-10).
- **Rollback**: o Master aplica "Todos" e os dois tipos; o código antigo ignora as chaves novas do Json. O índice pode ficar.

## 10. Segurança de dados

- Toda rota continua com escopo por `organizationId` e passa a filtrar também por `createdById`/`type` quando o usuário é restrito.
- Lançamento de outra pessoa pelo id devolve 404, não 403, para não confirmar que existe.
- Só o Master/Proprietário do Financeiro altera o acesso de outro usuário (mesma regra de `updatePaymentPermissions`); a mudança entra no log de auditoria (`payment.access.permissions_changed`).
- Saldos de contas nunca saem pela lista de opções (RF-3).

## 11. Perguntas em aberto

1. ~~Anexar comprovante~~: sim, nos lançamentos dele (e nos arquivos soltos que ele mesmo enviou).
2. ~~Marcar como pago~~: desligado no perfil; o Proprietário liga em "Pode marcar como pago/recebido" (RF-9).

## 12. Changelog da spec

| Data | Autor | Mudança |
| --- | --- | --- |
| 2026-12-04 | Weydson (com Claude) | Criada a partir do pedido para a EM ENG: lançar sem ver saldo, painel e lançamentos dos outros. |
| 2026-12-04 | Weydson (com Claude) | Aprovada e implementada. Acrescentados RF-9 (baixa por usuário), D-5 (Astro/MCP recusam por padrão) e D-6 (painel e contas fechados para restrito). Corrigidos no caminho: o Insights mostrava os números do Financeiro para quem não tinha acesso ao Financeiro, a busca do Astro achava lançamentos sem checar acesso e "Resetar permissões" não limpava o ajuste. Teste das regras: `scripts/payment-launcher-qa-check.ts`. |
