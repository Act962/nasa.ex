---
id: 0201
titulo: Papéis claros, MCP obedecendo às permissões e permissão por recurso dentro de cada app
dominio: permissions
status: aprovada
autor: Weydson
criada: 2026-12-27
atualizada: 2026-12-27
branch: feature/W-ponto-escala-de-trabalho-20261226
pr:
peso: completa
---

# 0201 — Papéis, MCP e permissão por recurso

## 1. Contexto

Configurações › Permissões tem a matriz por papel (Master, Adm, Single, Moderador × app × ver/criar/editar/excluir) e, desde a spec 0152, exceções por pessoa. Três problemas apareceram:

1. **A permissão é só por app inteiro.** O Master não consegue dizer "a Ana cria lead, mas não cria tag nova no Tracking". O Órbita tem muitos recursos dentro de cada app (tags, colunas, participantes, automações, exportar, excluir lead…) e o gestor quer controlar cada um por pessoa.
2. **O MCP fura as permissões em parte dos apps.** Financeiro, Forge, Formulários, Chat, Agenda, N-Box, Webhooks, Planner e FlowAstro conferem a matriz. **Tracking, Workspace e Jornada do cliente não conferem**: olham só se a pessoa participa do funil ou do workspace (trafeGO é só da equipe da ÓRBITA). Hoje um Single com "Excluir" desligado no Tracking manda lead para a lixeira pelo Claude ou pelo ChatGPT.
3. **O que a IA faz pelo MCP quase não deixa rastro.** Só Financeiro, Forge, Formulários, Workspace e FlowAstro gravam no histórico de atividade (com "(via Claude)" no rótulo). Tracking, Chat, Agenda, Planner, trafeGO, N-Box, Webhooks e Jornada do cliente não gravam nada.

Decisões do Weydson (27/12/2026):
- Adm e Single nascem com o acesso básico de hoje. Só quem gerencia permissões dá acessos a mais, inclusive a um Single.
- **Moderador tem acesso irrestrito, inclusive para mudar permissões**, como o Master. Os moderadores são a equipe da ÓRBITA (João Gabriel, Suellen Lima, Thannara Karolina e Weydson Lima).
- O MCP deve obedecer às permissões, e o gestor deve ver nas Atividades do Insights quem alterou o quê pelo MCP.

## 2. Objetivo

O gestor controla, por pessoa, o que cada uma pode fazer em cada recurso dos apps, e essa regra vale igual na tela, no link direto, no Astro e no MCP, com o que a IA alterou visível nas Atividades.

### Não-objetivos

- Permissão por registro (este funil sim, aquele não). Continua a regra de participante de cada funil/workspace, que soma à matriz.
- Cobrir todos os apps com recursos de uma vez: a Etapa 2 entrega Tracking, Chat, Formulários e Financeiro; os demais entram em specs ou PRs seguintes, app por app.
- Mudar o que Adm e Single podem por padrão hoje.
- Registrar consultas (leituras) do MCP nas Atividades.
- Tela de auditoria nova: usa as Atividades que já existem.

## 3. Requisitos

### Etapa 1 — papéis, MCP e rastro

| ID | Requisito |
| --- | --- |
| RF-1 | **Moderador = Master** nas permissões: pode tudo em todos os apps (sempre, sem exceção possível) e pode alterar permissões de papel e de pessoa. Não pode rebaixar nem remover um Master (regra de hoje para quem não é Master). |
| RF-2 | Ninguém muda as próprias permissões, e permissões de Master e de Moderador não são editáveis (eles sempre podem tudo). |
| RF-3 | Adm e Single seguem nascendo com os padrões atuais (`DEFAULT_PERMISSIONS`). Exceções por pessoa (spec 0152) continuam valendo, agora definidas por Master ou Moderador. |
| RF-4 | **Toda ferramenta do MCP confere a mesma matriz da tela** antes de agir, pelo resolvedor único (`getUserAppPermissions`/`resolveOrgPermissions`): ver para consultar; criar, editar ou excluir conforme a ferramenta. A regra de participante do funil/workspace continua, somada. |
| RF-5 | Cada ferramenta do MCP declara seu app e sua ação (ex.: `tracking_trash_lead` → `tracking`, excluir) num catálogo; o executor comum (`tool-runner`) faz a conferência. Ferramenta sem declaração não roda (falha fechada). |
| RF-6 | **"Pelo MCP: só consultar"** por pessoa, na janela de permissões. Ligado, a pessoa consulta pelo MCP mas qualquer criação, edição ou exclusão pelo MCP é recusada com mensagem clara. Padrão: desligado (a IA pode o que a pessoa pode). |
| RF-7 | **Toda ferramenta do MCP que altera algo grava no histórico de atividade** (`SystemActivityLog`): pessoa, app, ação, o que foi alterado e a IA usada (`metadata.via`, `metadata.source = "mcp"`). O registro sai do executor comum, depois do sucesso, sem depender de cada ferramenta lembrar. |
| RF-8 | **Atividades do Insights**: linha feita pelo MCP mostra o selo "MCP · {IA}" (ex.: "MCP · Claude"); novo filtro "Feito pelo MCP". |

### Etapa 2 — permissão por recurso e janela nova

| ID | Requisito |
| --- | --- |
| RF-9 | **Catálogo de recursos por app** em código (`app-permission-catalog`): cada recurso tem chave (`tracking:tags`), nome, descrição curta e quais ações fazem sentido (ex.: tags = criar, editar, excluir). |
| RF-10 | **Recurso herda do app** enquanto ninguém mexer. Ordem de resolução: Master/Moderador sempre pode → exceção da pessoa no recurso → exceção da pessoa no app → exceção do papel no recurso → exceção do papel no app → padrão do papel. |
| RF-11 | Recursos da primeira leva: **Tracking** (leads, mover lead entre colunas, excluir/arquivar lead, tags, colunas, participantes do funil, automações, exportar), **Chat** (responder, transferir conversa, ligar/desligar IA, respostas rápidas, encerrar conversa), **Formulários** (criar/editar formulário, publicar, ver respostas, excluir respostas) e **Financeiro** (lançar, aprovar, pagar, categorias, contas). A lista final fica na seção 6 (D-4) e pode mudar na implementação, com registro no changelog. |
| RF-12 | Cada recurso é conferido **no servidor** (procedure), **no MCP** e **na tela** (botão some ou fica desabilitado com aviso). Esconder só na tela não basta. |
| RF-13 | **Janela "Permissões de {nome}" nova**: busca por app ou recurso; apps em lista que abre e fecha mostrando os recursos; para cada linha, as ações como chaves; selo "Padrão do papel" ou "Personalizado"; atalhos por app "Só ver", "Padrão" e "Tudo"; "Voltar ao padrão" por app e geral; bloco "Pelo MCP: só consultar" no topo. |
| RF-14 | A matriz por papel (aba Permissões) ganha os mesmos recursos, abrindo dentro de cada app. |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | Sem tabela nova: recursos usam as tabelas de hoje (`OrgPermission` e `MemberAppPermission`) com a chave `app:recurso` no campo `appKey`; o "só consultar" do MCP é uma linha `appKey = "mcp"` em `MemberAppPermission` (criar/editar/excluir desligados). |
| RNF-2 | Conferência no MCP com no máximo 2 consultas por chamada (papel + exceções), reaproveitando `getUserPermissionsForApps`. |
| RNF-3 | Registro de atividade do MCP é best-effort: falha ao gravar não desfaz a alteração (regra 18). |

## 4. Critérios de aceite

Etapa 1:
- [ ] **CA-1** — Moderador abre Configurações › Permissões e altera a exceção de um Single: salva. Adm tenta: FORBIDDEN.
- [ ] **CA-2** — Moderador tenta editar permissões de um Master ou de outro Moderador: recusado ("sempre tem acesso a tudo").
- [ ] **CA-3** — Moderador exclui um lead e um lançamento do Financeiro pela tela: permitido (antes, excluir era negado ao Moderador).
- [ ] **CA-4** — Single com "Excluir" desligado no Tracking chama `tracking_trash_lead` pelo MCP: recusado com mensagem; o lead continua.
- [ ] **CA-5** — Single com "Ver" desligado no Workspace chama `workspace_list_workspaces` pelo MCP: recusado.
- [ ] **CA-6** — Pessoa com "Pelo MCP: só consultar" lista leads pelo MCP (ok) e tenta `tracking_create_lead` (recusado); pela tela, cria lead normalmente.
- [ ] **CA-7** — Ferramenta do MCP sem app/ação no catálogo: não roda (teste do catálogo falha se alguma ferramenta registrada ficar de fora).
- [ ] **CA-8** — Pessoa move um lead pelo Claude: aparece nas Atividades do Insights "Ana Souza moveu o lead … · MCP · Claude"; filtro "Feito pelo MCP" mostra só essas linhas.
- [ ] **CA-9** — Consulta pelo MCP (listar leads) não gera linha nas Atividades.

Etapa 2:
- [ ] **CA-10** — Master desliga "Criar" em Tracking › Tags para a Ana: o botão de nova tag some para ela; a rota de criar tag responde FORBIDDEN; `tracking_create_tag` pelo MCP é recusado; ela continua criando lead.
- [ ] **CA-11** — Recurso sem exceção segue o app: Ana com "Criar" no Tracking e nada em Tags cria tag.
- [ ] **CA-12** — Exceção do papel no recurso vale para todos os Singles sem exceção pessoal; exceção pessoal vence a do papel.
- [ ] **CA-13** — "Só ver" num app desliga criar/editar/excluir do app e de todos os recursos dele para a pessoa; "Voltar ao padrão" apaga as exceções do app e dos recursos.
- [ ] **CA-14** — Busca "tag" na janela mostra só Tracking › Tags.

## 5. Casos de borda

- **Empresa sem Master ativo** (só Moderador): o Moderador gerencia normalmente (RF-1).
- **Moderador numa empresa** que não é da ÓRBITA: o papel é atribuído pela empresa; vale a mesma regra. A tela de troca de papel avisa que Moderador tem acesso a tudo.
- **Chave de MCP com escopo de app** (Satélites › IA externa): continua valendo; a matriz soma. Pessoa sem "Ver" no app não usa o app pelo MCP mesmo com o escopo na chave.
- **Exceções antigas por app** (spec 0152) continuam valendo e passam a ser herdadas pelos recursos do app.
- **Recurso removido do catálogo** depois: linhas antigas com essa chave são ignoradas na leitura (validadas contra o catálogo).
- **Mesma pessoa em várias empresas pelo MCP**: a conferência usa a empresa do registro alterado, não uma empresa "padrão".
- **Ferramenta do MCP que altera vários registros** de uma vez: um registro de atividade por chamada, com a quantidade.

## 6. Decisões de design

### D-1 — Recurso na mesma tabela, chave `app:recurso`
Alternativa: tabela `MemberResourcePermission`. Descartada: as colunas são as mesmas (ver/criar/editar/excluir), e uma tabela a mais duplicaria resolvedor, migração e tela. Custo: `appKey` passa a aceitar dois formatos, validados contra o catálogo.

### D-2 — Conferência do MCP no executor comum, com catálogo de ferramentas
Alternativa: cada ferramenta conferir por conta própria (como hoje em parte dos apps). Descartada: é exatamente o que gerou o furo. Com o catálogo e falha fechada, ferramenta nova sem declaração não roda.

### D-3 — "Só consultar pelo MCP" como linha `appKey = "mcp"`
Alternativa: coluna nova em `Member`. Descartada: tabela de permissões já é por pessoa e por empresa e já tem tela, histórico e limpeza ao remover a pessoa (spec 0152, RF-7).

### D-4 — Lista de recursos da primeira leva
Tracking: `tracking:leads`, `tracking:mover-lead`, `tracking:excluir-lead`, `tracking:tags`, `tracking:colunas`, `tracking:participantes`, `tracking:automacoes`, `tracking:exportar`. Chat: `chat:responder`, `chat:transferir`, `chat:ia`, `chat:respostas-rapidas`, `chat:encerrar`. Formulários: `formularios:formularios`, `formularios:publicar`, `formularios:respostas`. Financeiro: `financeiro:lancamentos`, `financeiro:aprovar`, `financeiro:pagar`, `financeiro:categorias`, `financeiro:contas`.

### D-6 — No Tracking e no Workspace, o MCP recusa só o que foi desligado de propósito
Descoberto na implementação: as telas do Tracking e do Workspace também não conferem a matriz (só o papel no funil ou no workspace). O padrão do Single não tem "Editar", então aplicar a matriz inteira no MCP tiraria dele, pela IA, mover e editar leads que ele faz na tela. Decisão: nesses dois apps o MCP recusa só quando existe exceção configurada (da pessoa ou do papel na empresa) que desliga a ação. Quando a Etapa 2 levar a conferência para a tela, app por app, o MCP passa a seguir a matriz inteira junto. Planner e FlowAstro já conferiam (porteiro próprio) e o trafeGO é só da equipe da ÓRBITA.

### D-5 — Moderador com poder de Master
Decisão do Weydson. Risco aceito: essas pessoas passam a ter controle total dentro das empresas dos clientes. A troca de papel para Moderador fica registrada nas Atividades.

## 7. Impacto

- **Banco:** nenhuma migration (RNF-1).
- **Inngest / variável de ambiente / flag:** nenhum.
- **Código:** `features/permissions` (catálogo e resolvedor), `app/router/permissions/*` (Moderador gerencia), `features/external-ai/server/mcp/tool-runner.ts` + catálogo de ferramentas + as 16 famílias de ferramentas, `features/settings/components/tabs/permissions-tab/*` (janela nova), Atividades do Insights (selo e filtro), procedures e telas dos recursos da primeira leva.
- **Docs:** `docs/seguranca-auditoria-2026-08.md` (registrar o furo do MCP e a correção).

## 8. Plano de testes

- Script de conferência `scripts/permissions-qa-check.ts` com a ordem de resolução (CA-11, CA-12, CA-13), Moderador (CA-1, CA-2) e o catálogo de ferramentas do MCP completo (CA-7).
- Na porta 3000 (banco de desenvolvimento): CA-3, CA-8, CA-10, CA-14 na tela; CA-4, CA-5, CA-6, CA-9 pelo MCP local com usuário Single de teste.

## 9. Riscos e rollback

- **Mudança de comportamento no MCP:** pessoas que hoje alteram pelo MCP em Tracking, Workspace, Planner e trafeGO sem ter a permissão na matriz passam a ser recusadas. É a correção do furo, mas pode surpreender: o aviso cita a permissão que falta e quem pode liberar.
- **Moderador ganha excluir e gerenciar permissões** em todas as empresas onde tem esse papel.
- **Etapa 2 é grande:** cada recurso mexe em procedure, MCP e tela. Por isso sai app por app; um recurso que ficar só na tela é furo e não pode ir para produção.
- **Rollback:** Etapa 1 — reverter o PR; as linhas `appKey = "mcp"` podem ficar (ignoradas). Etapa 2 — reverter; linhas `app:recurso` são ignoradas pelo resolvedor antigo.

### Segurança

- Toda conferência no servidor e no MCP; a tela só reflete.
- Rotas de permissão aceitam só Master e Moderador da mesma empresa; `userId` de outra empresa → NOT_FOUND.
- Ninguém altera as próprias permissões nem as de Master/Moderador.
- O registro de atividade do MCP não grava conteúdo sensível (mensagem inteira, valores de campos): só o tipo de alteração e o nome do registro.

## 10. Changelog da spec

- 2026-12-27 — Criada (em revisão).
- 2026-12-27 — Aprovada. Etapa 1 implementada: Moderador com acesso total e gerenciando permissões; porteiro único do MCP (`mcp-guard.ts`) com "só consultar", conferência no Tracking/Workspace/Jornada e registro de toda alteração nas Atividades (selo "MCP · IA" e filtro "Feito pelo MCP"). D-6 adicionada; contexto corrigido (Planner e FlowAstro já conferiam). `getUserPermissionsForApps` passou a aplicar a exceção da pessoa (antes ignorava). Conferência em `scripts/permissions-qa-check.ts`.
- 2026-12-27 — Etapa 2 começou pelo Tracking. Recursos: funis, leads, mover lead, excluir/arquivar lead, tags (inclui grupos), colunas, participantes e exportar (`RESOURCES_BY_APP` em `app-permission-catalog.ts`). A tela confere por procedure (`resourceRouterPermission` + `tracking-resource-permissions.ts`) e o MCP do Tracking passou a seguir a matriz inteira pelo mesmo recurso (D-6 deixa de valer para o Tracking; segue para o Workspace). Para ninguém perder acesso no deploy, Adm e Single passam a ter tudo no Tracking por padrão (a tela não conferia); o Master restringe. Herança RF-10 em `resolvePermissionsWithResources`. Janela por pessoa ganhou busca, atalhos "Só ver / Padrão / Tudo", selo "Personalizado" e recursos por app; a matriz do papel mostra os recursos abaixo do app. Na tela, o campo de criar tag some sem permissão; os demais botões continuam visíveis e o servidor recusa com mensagem.
- 2026-12-27 — Etapa 2, Chat e Formulários. Chat: responder, iniciar conversa, apagar mensagem, respostas rápidas, encerrar e exportar; ligar/desligar a IA segue Tracking › Leads (é a mesma rota de editar lead). Formulários: formulários, publicar e respostas. Esses recursos têm `isOpenByDefault`: sem exceção no recurso nem no app, começam liberados para Adm e Single (a tela não conferia). MCP: `assertMcpToolResource` nas ferramentas de Chat e Formulários, chamado quando a empresa é descoberta. **Financeiro fica fora**: já tem acesso detalhado por pessoa (spec 0165, "Personalizar Financeiro"); duplicar em recursos criaria duas regras para a mesma coisa.
- 2026-12-27 — Aviso único de recusa: `PERMISSION_DENIED_MESSAGE` ("Você não tem autorização para executar esse recurso. Contate o gestor da sua empresa.") no servidor (matriz, recursos, Financeiro, Contábil, Ponto) e no MCP; no navegador, `MutationCache` mostra só esse aviso e tira o erro genérico da tela. Testado entrando como Ana (Single, senha de teste em `.env.local`).
- 2026-12-27 — App com recursos: na janela e na matriz, o app mostra só "Ver"; criar, editar e excluir ficam nos recursos. No MCP de Chat e Formulários, quando o recurso é conferido, o app só exige "Ver". O painel de respostas do formulário passou a exigir `formularios:formularios` › Editar.
- 2026-12-27 — Etapa 2, Workspace: workspaces (e pastas), ações, mover ação, excluir/arquivar ação, colunas, tags, membros e compartilhar. Automações do workspace seguem o app "Workspace (Automações)" que já existia (sem recurso duplicado). Adm e Single passam a ter tudo no Workspace por padrão (a tela não conferia). MCP do Workspace segue a matriz inteira pelo recurso; D-6 deixa de valer. `getConfiguredAppPermissions` removida.

- 2026-12-28 — ao juntar com a main, a spec 0195 (permissão "Etiquetas", PR #618) já cobria tags. O recurso `tracking:tags` desta spec foi retirado: criar, editar e apagar tags seguem só a chave "Etiquetas", na tela, nas rotas e no MCP.
- 2026-12-29 — correções da revisão da PR 619: nas listas do MCP que juntam várias empresas (workspaces, busca de cards, jornadas), a empresa em que a pessoa não pode ver o Workspace é pulada, em vez de recusar a lista inteira. Pedido de uma empresa ou workspace específico continua recusado.
- 2026-12-29 — segunda revisão (PR 620):
  - Desligar e religar o "Ver" de um app com recursos (Chat, Formulários) não tira mais direitos: os recursos guardam o que valiam. Pessoa sem o "Ver" continua sem nenhum recurso do app.
  - Ganho e perdido, histórico e tags pelo Chat passam a exigir "Leads › Editar"; criar e editar ação pelo lead seguem "Workspace › Ações".
