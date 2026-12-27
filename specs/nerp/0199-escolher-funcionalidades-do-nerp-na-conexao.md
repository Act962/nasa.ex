---
id: 0199
titulo: NERP — escolher na conexão quais funcionalidades vão para a empresa no ÓRBITA
dominio: integrations
status: aprovada
autor: Weydson
criada: 2026-12-26
atualizada: 2026-12-26
branch: feature/W-ponto-escala-de-trabalho-20261226
pr:
peso: completa
---

# 0199 — NERP: escolher na conexão quais funcionalidades vão para o ÓRBITA

## 1. Contexto

Empresas que precisam de **estoque simples** não devem ganhar um segundo estoque dentro do ÓRBITA: o NERP já cuida disso, e o ÓRBITA já lê o estoque de lá (`/nerp/stocks`). A decisão (conversa de 26/12/2026) foi: **estoque no NERP, dinheiro no ÓRBITA**.

O problema é que, ao conectar, a empresa recebe **tudo** do NERP de uma vez. O menu do NERP no ÓRBITA (`nerp-shell.tsx`) mostra 9 telas: Visão geral, Dashboard, Organização, Produtos, Categorias, Catálogo, Estoque, Clientes, Vendas e Ranking de Equipes. A central de integração (`nerp-integration-hub.tsx`) também lista Catálogo online, ERP, Estoque, Clientes, Financeiro e Catálogo promocional. Para uma empresa que só quer controlar estoque, isso parece um sistema grande e confuso, que é exatamente o que ela queria evitar.

Como a conexão funciona hoje:

- Login no NERP (`/api/integrations/nerp/start` → `callback`), gravado em `PlatformIntegration` (uma por empresa, `platform = NERP`), com as credenciais e os escopos em `config`.
- Toda rota do NERP no ÓRBITA chama `getNerpConfig(orgId)` (`src/app/router/nerp/_helpers.ts`), que confere se a integração está ativa. É o ponto único por onde passa o acesso (30 arquivos usam).
- No Financeiro existe a chave `Organization.nerpFinancialEnabled` ("NERP financeiro"), que hoje **não faz nada**: o NERP ainda não oferece faturas e recebimentos por API.

## 2. Objetivo

Ao conectar o NERP, e depois a qualquer momento, o administrador escolhe quais funcionalidades do NERP aparecem para a empresa no ÓRBITA. O que não foi escolhido some do menu e o servidor recusa o acesso.

### Não-objetivos

- **"Modo simples" dentro do próprio NERP:** é no repositório do NERP, à parte.
- **Ligação de compras e vendas do NERP com o Financeiro** (conta a pagar e a receber): depende de API do NERP que ainda não existe. A chave "NERP financeiro" continua como está.
- **Permissão por pessoa** (Ana vê estoque, Bruno não): esta spec decide o que vai **para a empresa**. Por pessoa fica para depois, se for pedido.
- **Mudar o que o NERP faz:** desligar uma funcionalidade aqui não apaga nem desliga nada no NERP.

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | Funcionalidades escolhíveis: **Produtos e categorias**; **Estoque**; **Clientes** (inclui importar a carteira do ERP); **Vendas** (inclui aprovação de vendas); **Catálogo online** (configurações, pedidos e integração); **Ranking de equipes**; **Dashboard**. "Visão geral" e "Organização" aparecem sempre (são a própria conexão). |
| RF-2 | Estoque, Vendas e Catálogo online dependem de Produtos e categorias: ao marcar um deles, Produtos e categorias é marcado junto e não pode ser desmarcado enquanto um deles estiver marcado. |
| RF-3 | **Depois de conectar**, o ÓRBITA abre a escolha antes de mostrar o menu, com tudo marcado e uma frase sobre cada item. Exemplo: "Estoque: entradas, saídas e saldo dos produtos". |
| RF-4 | Na "Visão geral" do NERP, botão **"Escolher funcionalidades"** para mudar depois. |
| RF-5 | Só dono e administradores da empresa (`requireOrgAdmin`) escolhem. Os outros veem o resultado. |
| RF-6 | O menu do NERP (`nerp-shell.tsx`), a central de integração (`nerp-integration-hub.tsx`) e o card do app NERP mostram só o que está ligado. |
| RF-7 | O servidor recusa rota de funcionalidade desligada com uma mensagem clara ("Estoque do NERP não está ligado para esta empresa. Peça a um administrador."). A conferência fica em `getNerpConfig(orgId, feature)`. |
| RF-8 | Abrir pelo link uma tela desligada mostra a mesma mensagem, com o botão "Escolher funcionalidades" para administradores. |
| RF-9 | **Conexões que já existem continuam com tudo ligado** até alguém mudar. |
| RF-10 | Desconectar e conectar de novo mantém a escolha anterior. |
| RF-11 | Âncora do Astro no botão "Escolher funcionalidades" e guia "Ligar só o estoque do NERP" (Regra 21). |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | A escolha fica em `PlatformIntegration.config` (configuração da integração, lida sempre junto com as credenciais). Sem tabela nova, sem variável de ambiente, sem Inngest. |
| RNF-2 | A conferência não adiciona consulta: `getNerpConfig` já lê o `config`. |
| RNF-3 | A lista de funcionalidades é uma constante tipada no código (`NERP_FEATURES`), usada pelo menu, pela central, pela tela de escolha e pelo servidor. |

## 4. Critérios de aceite

- [ ] **CA-1** — Dada uma empresa recém-conectada, quando volta do login do NERP, então vê a escolha de funcionalidades com tudo marcado antes do menu.
- [ ] **CA-2** — Dado que o administrador marcou só Estoque, então Produtos e categorias fica marcado junto, e o menu mostra só Visão geral, Organização, Produtos, Categorias e Estoque.
- [ ] **CA-3** — Dado Vendas desligado, quando alguém chama a rota de vendas pelo navegador ou pela API, então o servidor recusa com a mensagem do RF-7.
- [ ] **CA-4** — Dado Vendas desligado, quando alguém abre `/nerp/sales` pelo link, então vê a mensagem e, se for administrador, o botão para ligar.
- [ ] **CA-5** — Dada uma conexão que já existia antes desta mudança, então tudo continua aparecendo.
- [ ] **CA-6** — Dado um membro comum, quando tenta salvar a escolha, então o servidor recusa.
- [ ] **CA-7** — Dada uma escolha salva, quando a empresa desconecta e conecta de novo, então a escolha volta como estava.
- [ ] **CA-8** — Dado Catálogo online desligado, então a central de integração não mostra o catálogo e as rotas do catálogo recusam.

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | Desligar Catálogo online com catálogo publicado e pedidos em andamento | Antes de salvar, aviso: "o catálogo online sai do ar para novos pedidos". Pedidos já feitos continuam sincronizando com o NERP (as funções do Inngest não olham a escolha), para nenhum pedido ficar pela metade. |
| CB-2 | Desligar Clientes com importação da carteira do ERP em andamento | A importação que já começou termina; novas importações são recusadas. |
| CB-3 | Desligar Vendas com aprovações de venda pendentes | As aprovações pendentes continuam no NERP; no ÓRBITA a tela some. Aviso antes de salvar se houver pendentes. |
| CB-4 | Desmarcar tudo | Não é permitido: pelo menos uma funcionalidade. Para não usar nada, o caminho é desconectar. |
| CB-5 | `config` com valor desconhecido (funcionalidade removida do código) | Ignorado na leitura. |
| CB-6 | Dois administradores salvando ao mesmo tempo | Vale o último a salvar. A escolha é pequena e os dois veem o resultado na tela. |
| CB-7 | Integração desativada (`isActive = false`) | Continua como hoje: tudo recusado, com a mensagem de integração desconectada. |

## 6. Decisões de design

### D-1 — Escolha guardada em `PlatformIntegration.config`

- **Escolha**: `config.enabledFeatures: string[]`, ausente = todas ligadas.
- **Alternativas descartadas**: colunas em `Organization` (o dado é da integração e some junto com ela); tabela nova (lista curta, sempre lida com a integração). O `config` já é a configuração da integração; ninguém filtra ou soma por esse campo, só lê.
- **Consequência**: CA-5 sai de graça (ausente = tudo).

### D-2 — Conferência em `getNerpConfig`

- **Escolha**: `getNerpConfig(orgId, feature)` recusa quando a funcionalidade está desligada.
- **Alternativas descartadas**: conferir em cada rota (30 lugares, fácil esquecer um); esconder só no menu (o link continuaria abrindo).
- **Consequência**: rotas que hoje não passam por `getNerpConfig` (ranking, aprovações de venda, pedidos do catálogo) ganham a conferência explícita. A implementação lista cada rota do `nerpRouter` e marca a funcionalidade dela.

### D-3 — Funções do Inngest não olham a escolha

- **Escolha**: sincronização de pedido já criado segue mesmo com o Catálogo desligado.
- **Alternativas descartadas**: parar tudo na hora (pedido pago sem chegar ao NERP).

### D-4 — Por empresa, não por pessoa

- **Escolha**: a escolha vale para a empresa toda.
- **Alternativas descartadas**: por pessoa nesta etapa (o pedido é deixar o NERP simples para a empresa; por pessoa exige tela de permissões e entra se alguém pedir).

## 7. Impacto

- [ ] Schema / migration: não (usa `config` que já existe).
- [x] Procedures oRPC: nova rota para salvar a escolha; `getConnectionStatus` devolve `enabledFeatures`; rotas do NERP passam a conferir.
- [ ] Realtime
- [ ] Automações (Inngest): nenhuma função nova; as existentes não mudam (D-3).
- [ ] Env vars novas
- [ ] Breaking change: não (CA-5).
- [x] Guias do Astro (Regra 21).

## 8. Plano de testes

| Critério | Tipo | Como verificar |
| --- | --- | --- |
| CA-1, CA-2, CA-4, CA-8 | manual | Conectar uma empresa de teste ao NERP local, escolher só Estoque, conferir menu e links. |
| CA-3, CA-6 | manual | Chamar a rota desligada e a de salvar com um membro comum. |
| CA-5 | manual | Empresa já conectada no banco de desenvolvimento: tudo aparece sem mudar nada. |
| CA-7 | manual | Desconectar e conectar de novo. |
| RF-2, CB-4, CB-5 | automatizado | Caso no script de conferência para a função que normaliza a escolha (dependências, vazio, valor desconhecido). |

## 9. Riscos e rollback

- **Rota esquecida** sem conferência: o dado do NERP continua acessível pelo link. Mitigação: D-2 e a lista de rotas na implementação.
- **Rollback**: marcar tudo de novo na tela desfaz o efeito; sem migration para reverter.

## Segurança de dados

- Toda rota continua presa à empresa ativa (`requireOrgMiddleware`) e às credenciais dela; a escolha só **restringe**, nunca dá acesso a mais.
- Só dono e administradores mudam a escolha, conferido no servidor.

## 10. Changelog da spec

| Data | Autor | Mudança |
| --- | --- | --- |
| 2026-12-26 | Weydson | Criada |
| 2026-12-26 | Weydson | Aprovada e implementada. A conferência fica num passo único (`requireNerpFeature`) em todas as 46 rotas do NERP, não só no `getNerpConfig`; sem integração, a rota segue a regra dela (o ranking funciona por planilha). O "Conectar" da Visão geral passou a voltar para `/nerp`, onde a escolha abre. |
