---
id: 0169
titulo: Comentários do TikTok como canal do Comments
dominio: comments
status: rascunho
autor: Weydson
criada: 2026-12-06
atualizada: 2026-12-06
branch: # definida no /start da implementação
pr:
peso: completa
---

# 0169 — Comentários do TikTok como canal do Comments

## 1. Contexto

Parte dos clientes da Órbita posta vídeos no TikTok, e os comentários desses
vídeos ficam sem resposta: a equipe só vê se abrir o app do TikTok em cada conta.
Comentário é onde aparece a pergunta de preço, o "tem entrega?" e a reclamação
pública.

O que já existe:

- **Comments** só tem Instagram. O núcleo (`src/modules/social/`) foi desenhado
  para outros canais: um canal novo é um gateway, um translator e um valor de
  enum (spec 0024, §11, Fase 3.5, D-10). A spec 0168 (Google) é o segundo canal
  e abre o caminho para canais sem mensagem direta.
- **TikTok hoje é só rótulo**: origem de lead (`LeadSource.TIKTOK`), filtros do
  tracking-chat, Insights e rede do Planner. Nenhuma conexão com a API do TikTok.
- **Card enganoso no catálogo**: `src/data/integrations.ts` tem o item `tiktok`
  como "disponível", prometendo "capture leads e mensagens do TikTok" e pedindo
  Client Key e Client Secret. Nada usa essas chaves. O hub de Satélites já
  esconde o item, mas a página de integrações ainda o mostra.
- **Cron de varredura de hora em hora agrupado** (`polling-ticker-hourly` em
  `src/inngest/functions/crons/polling-tickers.ts`): cada tick custa 1 execução,
  independentemente de quantas varreduras rodam dentro dele.
- **Resposta sugerida por IA** cobrada em Stars (`infra/stars-ai-reply-generator.ts`)
  e **notificações** pelo sino (`createOrgNotification`).

Não existe branch nem spec do time sobre TikTok (conferido em 2026-12-06 em
todas as branches do `upstream`).

## 2. Objetivo

A equipe vê os comentários dos vídeos do TikTok de cada empresa no Comments **e no
Chat**, é avisada dos novos e responde, oculta ou apaga por qualquer um dos dois,
com o Astro sugerindo o texto.

### Não-objetivos

- **Resposta automática** por palavra-chave (as regras do Instagram da spec
  0024). A API permite responder, então cabe numa fase 2, depois de a equipe usar
  a v1 e de conferir as regras do TikTok para automação.
- **Mensagem direta (DM)** do TikTok. É outra API (Business Messaging), com
  acesso e regras próprios. Spec separada, se houver demanda.
- **Publicar vídeo** no TikTok pelo Planner. Outra API (Content Posting); a spec
  0071 deixou o encaixe pronto.
- **Comentários de anúncios** (Ads Manager). Só vídeos orgânicos da conta.
- **Conta pessoal** do TikTok. A API só atende conta comercial (Business).
- **Criar lead automaticamente** de quem comentou. No Chat há o botão manual
  "Virar lead" (RF-14).

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | Em **Satélites → TikTok**, a pessoa clica "Conectar TikTok", autoriza a conta comercial no TikTok e a conta fica ligada à empresa ativa. |
| RF-2 | Cada conta autorizada vira um `SocialChannel` com `provider = TIKTOK` e `externalAccountId` = id da conta comercial no TikTok. |
| RF-3 | No Comments, o seletor de conta mostra as contas do TikTok ao lado das outras. Com uma conta escolhida, a tela lista os **vídeos recentes** e, em cada vídeo, os **comentários**: autor, texto, data, curtidas e as respostas. Filtro padrão: "sem resposta da conta". |
| RF-4 | Vídeos e comentários são lidos **direto do TikTok** a cada abertura, paginados, sem copiar comentários para o banco (D-2). |
| RF-5 | **Responder**: campo de texto e "Publicar resposta", com confirmação ("a resposta fica pública no TikTok"). |
| RF-6 | **Ocultar / mostrar** um comentário e **apagar** uma resposta da própria conta, com confirmação. |
| RF-7 | **"Sugerir com o Astro"** gera um rascunho a partir do comentário, da legenda do vídeo e do Kit da Marca. Cobra Stars como o gerador atual. Publicar sempre exige clique. |
| RF-8 | **Aviso de comentário novo** no sino para os membros da empresa, agrupado por vídeo ("3 comentários novos em *Promoção de sábado*"), com link para o vídeo no Comments. |
| RF-9 | A descoberta de comentários novos usa o aviso do TikTok (webhook) **se ele existir** para comentários; se não existir, é uma varredura dentro do `polling-ticker-hourly` que já existe (D-3). |
| RF-10 | Desconectar apaga o `SocialChannel` e revoga o token no TikTok. |
| RF-11 | O item `tiktok` do catálogo de integrações (Client Key/Secret) é removido; o único caminho passa a ser o "Conectar TikTok" de Satélites. |

#### No Chat (Tracking Chat)

| ID | Requisito |
| --- | --- |
| RF-12 | O canal **TikTok**, que já existe no filtro do Chat (hoje mostra as conversas de leads com origem TikTok), ganha duas abas: **Conversas**, como hoje, e **Comentários**, que abre o painel de vídeos e comentários das contas da empresa, o mesmo componente do Comments. |
| RF-13 | Na aba Comentários dá para ler, responder (com confirmação), ocultar, apagar a resposta e pedir sugestão ao Astro, igual ao Comments. Os comentários são da empresa, não do tracking: aparecem em qualquer tracking aberto. |
| RF-14 | Cada comentário tem o botão **"Virar lead"**: cria um lead no tracking aberto, no primeiro status, com o nome de quem comentou, `source = TIKTOK` e uma nota com o texto e o link do vídeo. Se já existe lead criado a partir desse comentário, o botão vira "Abrir lead". |
| RF-15 | O ícone do TikTok no Chat soma os comentários **sem resposta** aos leads sem resposta de hoje, e o número entra na bolinha do menu lateral (spec 0030, RF-10). A contagem vem do banco (avisos dos últimos 30 dias ainda não respondidos), sem chamar o TikTok a cada 30 s (D-6). |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | Nenhuma tabela nova. Só o valor `SocialProvider.TIKTOK` (e `SocialInboundStatus.ANSWERED`, se a spec 0168 ainda não tiver criado), numa migration só de acréscimo. `SocialEventType.COMMENT_CREATED` já existe. |
| RNF-2 | Nenhuma função nem cron novo no Inngest (S11). A varredura entra no `polling-ticker-hourly`: 0 execução a mais por dia. |
| RNF-3 | A varredura é limitada: só canais `ACTIVE`, só vídeos dos últimos 7 dias (no máximo 10 por conta), só comentários depois do último visto. Sem canal TikTok ligado, sai na hora sem chamar a API. |
| RNF-4 | Token e refresh token do TikTok cifrados em `SocialChannel.credentials` com o `credential-cipher` atual, nunca em texto puro nem em log. |
| RNF-5 | Toda procedure filtra por `organizationId` da sessão. `channelId`, `videoId` ou `commentId` de outra empresa devolvem "não encontrado": o vídeo e o comentário são conferidos contra a conta do canal antes de responder, ocultar ou apagar. |
| RNF-6 | Cada comentário avisa uma vez só: `SocialInboundEvent` com `externalEventId` = id do comentário (`@@unique([provider, externalEventId])`, que já existe). O evento não guarda texto, como hoje. |
| RNF-7 | Webhook do TikTok (se usado) só aceita requisição com assinatura válida do app. Sem segredo configurado, recusa tudo (fail-closed). |
| RNF-8 | A tela abre em menos de 2 s no p95 para uma conta com 10 vídeos recentes e até 500 comentários por vídeo (paginado no TikTok). |

## 4. Critérios de aceite

- [ ] **CA-1**: Dada uma conta comercial do TikTok, quando a pessoa conecta em Satélites, então a conta aparece no seletor do Comments da empresa ativa.
- [ ] **CA-2**: Dada uma conta ligada na empresa A, quando alguém da empresa B tenta conectar a mesma conta, então recebe "esta conta já está ligada a outra empresa" e nada é gravado.
- [ ] **CA-3**: Dada uma conta pessoal (não comercial), quando a pessoa tenta conectar, então vê "o TikTok só libera comentários para conta comercial" com o passo para trocar o tipo de conta.
- [ ] **CA-4**: Dado um comentário novo num vídeo dos últimos 7 dias, quando passa o próximo tick de hora em hora (ou chega o webhook), então os membros recebem o aviso no sino, uma vez só.
- [ ] **CA-5**: Dada a mesma varredura rodando 2 vezes sobre o mesmo comentário, então só 1 aviso existe.
- [ ] **CA-6**: Quando a pessoa publica uma resposta, então ela aparece no TikTok sob o comentário e o comentário sai do filtro "sem resposta da conta".
- [ ] **CA-7**: Quando a pessoa oculta um comentário, então ele some para o público no TikTok e aparece como "oculto" no Comments, com opção de mostrar de novo.
- [ ] **CA-8**: Quando a pessoa clica "Sugerir com o Astro", então o campo recebe um rascunho, o saldo de Stars cai no valor do gerador e nada é publicado sem clique.
- [ ] **CA-9**: Dado um token expirado com refresh válido, quando o ÓRBITA chama a API, então renova o token e segue; com refresh vencido ou revogado, o canal vira `NEEDS_RECONNECT` e a tela mostra "Reconectar".
- [ ] **CA-10**: Dado um usuário da empresa B, quando chama listar, responder, ocultar ou apagar com ids da empresa A, então recebe "não encontrado".
- [ ] **CA-11**: Sem nenhum canal TikTok no sistema, a varredura do tick de hora em hora não faz nenhuma chamada ao TikTok.
- [ ] **CA-12**: Dada uma empresa com conta TikTok ligada, quando a pessoa abre o canal TikTok no Chat, então vê as abas Conversas (igual a hoje) e Comentários, e consegue responder um comentário por ali.
- [ ] **CA-13**: Dado um comentário novo sem resposta, então o ícone do TikTok e a bolinha do menu lateral aumentam em 1; quando ele é respondido (pelo ÓRBITA ou no app do TikTok, conferido ao abrir o painel), diminuem.
- [ ] **CA-14**: Quando a pessoa clica "Virar lead" num comentário, então um lead é criado no tracking aberto com origem TikTok e nota com o comentário; um segundo clique abre o mesmo lead, sem duplicar.

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | Comentário em vídeo com mais de 7 dias | Não gera aviso (fora da varredura). Aparece na tela ao abrir o vídeo. Com webhook, avisa normalmente. |
| CB-2 | Rajada: vídeo viraliza com 300 comentários na hora | Um aviso agrupado por vídeo por tick, não 300 notificações (RF-8). A varredura para em 200 comentários novos por vídeo por tick; o resto entra no próximo. |
| CB-3 | Comentário apagado pelo autor antes da resposta | Resposta falha com "comentário não existe mais" e a lista recarrega. |
| CB-4 | Resposta ou ocultação feita direto no app do TikTok | A tela mostra o estado do TikTok, porque lê ao vivo (D-2). |
| CB-5 | Respostas de um comentário oculto | A API não lista respostas de comentário oculto. A tela mostra "comentário oculto: respostas indisponíveis". |
| CB-6 | Limite de chamadas do TikTok estourado (429) | Tela mostra "o TikTok limitou as consultas, tente em 1 minuto". A varredura daquela conta para e retoma no próximo tick. |
| CB-7 | Resposta acima do limite de caracteres do TikTok | Bloqueada no campo, antes de enviar. Conferir o limite atual na documentação na implementação. |
| CB-8 | Agência: a Órbita administra a conta do cliente | A conta é autorizada uma vez e ligada à empresa do cliente. O login do TikTok é de quem autorizou; o canal pertence à empresa. |
| CB-9 | Saldo de Stars zerado ao pedir sugestão | Mensagem de saldo insuficiente. Responder manualmente continua livre. |
| CB-10 | App da Órbita ainda não aprovado no TikTok | "Conectar TikTok" mostra "integração do TikTok em aprovação" e não grava canal. |
| CB-11 | Comentário com dado pessoal (telefone, endereço) | Aparece como está no TikTok. O ÓRBITA não copia o texto para o banco nem para o lead. |

## 6. Decisões de design

### D-1: Canal do Comments, pela API do TikTok for Business

- **Escolha**: `SocialProvider.TIKTOK` no módulo `social`, com
  `infra/tiktok/` (gateway + translator), usando a API de contas do TikTok for
  Business: listar vídeos, listar comentários e respostas, responder, ocultar e
  apagar.
- **Alternativas descartadas**: serviços de raspagem de comentários públicos (sem
  autorização do dono, quebram as regras do TikTok e não permitem responder); e
  agregadores pagos de terceiros (Ayrshare e afins), que seriam mais um
  fornecedor e um custo por conta para algo que a API oficial faz.
- **Consequência**: precisa de um app da Órbita aprovado no portal de
  desenvolvedores do TikTok for Business, com as permissões de vídeo e de
  comentários. `sendDirectMessage` devolve `ok: false` ("canal sem mensagem
  direta"), como no Google.

### D-2: Comentários lidos ao vivo, sem copiar para o banco

- **Escolha**: a lista vem do TikTok a cada abertura. O banco guarda só o
  `SocialInboundEvent` de cada aviso, que já existe e não guarda texto.
- **Alternativas descartadas**: tabela `TikTokComment` sincronizada. Tabela nova
  (S4), sincronização para manter e cópia de dado de terceiros sem necessidade.
- **Consequência**: filtros dependem do que a API devolve. O filtro "sem resposta
  da conta" é calculado sobre a página carregada.

### D-3: Aviso por webhook se existir; senão, varredura no tick de hora em hora

- **Escolha**: na implementação, conferir na documentação do TikTok se há aviso
  (webhook) de comentário novo para contas comerciais. Se houver, usar, como no
  Instagram. Se não houver, a varredura entra como job `tiktok-comments` no
  `HOURLY_JOBS` do `polling-tickers.ts`.
- **Alternativas descartadas**: cron próprio a cada 5 ou 15 min. Seriam 288 ou
  96 execuções/dia a mais, quase sempre sem nada (S11). Ficar só com a leitura ao
  abrir a tela, sem aviso, era aceitável, mas a equipe não abre o Comments
  sozinha para procurar comentário.
- **Consequência**: sem webhook, o aviso chega em até 1 hora. Para comentário de
  vídeo é aceitável; a resposta imediata, se for necessária, é a fase 2
  (automação). Custo no Inngest: **0 execução a mais** (o tick já roda 24
  vezes/dia). Custo em chamadas ao TikTok: por tick, 1 chamada de vídeos + até 10
  de comentários por conta; com 20 contas, ~4.800 chamadas/dia, dentro dos
  limites publicados (conferir na implementação).

### D-4: Na v1, a pessoa sempre aprova a resposta

- **Escolha**: o Astro só sugere. Publicar, ocultar e apagar exigem clique e
  confirmação.
- **Por quê**: resposta pública errada fica à vista no vídeo; e as regras do
  TikTok para automação ainda precisam ser conferidas (§6.1).
- **Consequência**: as regras automáticas (fase 2) viram spec própria,
  reaproveitando o motor de regras da spec 0024.

### D-5: Remover o item `tiktok` do catálogo

- **Escolha**: apagar o item que pede Client Key/Secret e não faz nada (RF-11).
- **Por quê**: promete uma integração que não existe e coleta chave do cliente
  sem uso. Com a conexão real em Satélites, o item é só confusão.

### D-6: No Chat como painel, sem criar conversa nem lead automático

- **Escolha**: igual ao Google (spec 0168, D-6) e ao E-mail (spec 0030): o canal
  TikTok do Chat ganha a aba Comentários, lida ao vivo, reaproveitando o
  componente e as procedures do Comments. Lead só pelo botão "Virar lead".
- **Alternativas descartadas**: cada comentário virar `Lead` + `Conversation`. Um
  vídeo com 300 comentários criaria 300 leads sem contato, bagunçando o funil, o
  Insights e os gatilhos "lead novo".
- **Contador**: `getUnansweredCounts` soma os `SocialInboundEvent` dos canais
  `TIKTOK` da empresa, dos últimos 30 dias, que não estão `ANSWERED`. Responder
  pelo ÓRBITA marca `ANSWERED`; ao abrir o painel, comentários que já têm
  resposta da conta também são marcados. Nenhuma chamada ao TikTok no polling de
  30 s.
- **Consequência**: o contador depende do aviso (RF-8/RF-9). Se a v1 sair sem o
  aviso (Q-1), o canal TikTok no Chat mostra só o contador de leads, como hoje.

### 6.1 Regras do TikTok (para não perder o acesso)

- **Acesso**: o app da Órbita precisa ser criado no portal de desenvolvedores do
  TikTok for Business e passar pela revisão do TikTok para as permissões de
  vídeo e comentários, com vídeo mostrando o uso no ÓRBITA. Até a aprovação, só
  contas de teste do app funcionam.
- **Conta comercial**: só contas Business. Conta pessoal precisa ser trocada no
  app do TikTok (gratuito).
- **Uso**: o ÓRBITA só lê e responde comentários de contas que a própria empresa
  autorizou. Nada de comentar em vídeo de terceiros, curtir em massa ou enviar a
  mesma resposta em série. Respostas seguem as Diretrizes da Comunidade do TikTok.
- **Dados**: comentários e perfis de quem comentou não são copiados para o banco
  nem usados para outro fim (D-2). Desconectar revoga o token (RF-10).

### 6.2 Segurança de dados

- Token só no servidor, cifrado (RNF-4). Nada de token no navegador ou em log.
- Toda ação confere que o vídeo e o comentário pertencem à conta do canal da
  empresa da sessão (RNF-5), para ninguém responder ou ocultar em nome de outra
  empresa passando um id.
- O aviso no sino vai só para membros da empresa dona do canal e traz só trecho
  curto do comentário.
- Quem pode conectar, responder, ocultar e apagar: as mesmas permissões que já
  valem para o Instagram no Comments.

## 7. Impacto

- [x] Schema / migration: 1 valor de enum (`SocialProvider.TIKTOK`), migration só de acréscimo
- [x] Procedures oRPC: `comments.tiktok.listVideos`, `comments.tiktok.listComments`, `comments.tiktok.reply`, `comments.tiktok.setHidden`, `comments.tiktok.deleteReply`, `comments.tiktok.suggestReply`, `comments.tiktok.createLead`; em Satélites, `socialAccounts.tiktok.connect` (início e retorno do OAuth) e `socialAccounts.tiktok.disconnect`; no Chat, `conversation.unansweredCounts` e `unansweredTotal` passam a somar os comentários
- [ ] Realtime (Pusher / event-bus)
- [x] Automações (Inngest): só um job a mais no `polling-ticker-hourly` existente, sem função nova
- [x] Env vars novas: `TIKTOK_BUSINESS_APP_ID` e `TIKTOK_BUSINESS_APP_SECRET` (app da Órbita no TikTok for Business); `TIKTOK_WEBHOOK_SECRET` só se D-3 usar webhook. Ausentes = TikTok não aparece em Satélites e a varredura sai na hora. Não é feature flag: é configuração obrigatória do canal.
- [ ] Breaking change para clientes existentes
- [ ] Documentação obrigatória (CLAUDE.md itens 10 / 14 / 16)
- [x] Guia do Astro (regra 21): âncoras em "Conectar TikTok" e "Publicar resposta", e guia "responder comentário do TikTok"
- [x] CLAUDE.md: as env vars na lista de variáveis

### Arquivos previstos

| Arquivo | O quê |
| --- | --- |
| `src/modules/social/infra/tiktok/channel-gateway.ts` | Vídeos, comentários, responder, ocultar, apagar, perfil da conta, renovação de token |
| `src/modules/social/infra/tiktok/comment-sweep.ts` | Varredura do tick de hora em hora (ou translator do webhook, conforme D-3) |
| `src/inngest/functions/crons/polling-tickers.ts` | Job `tiktok-comments` em `HOURLY_JOBS` |
| `src/features/comments/components/tiktok-panel.tsx` | Vídeos, comentários, resposta, ocultar e sugestão |
| `src/features/integrations/components/satellites/...` | Cartão "Conectar TikTok" |
| `src/data/integrations.ts` | Remover o item `tiktok` (D-5) |
| `src/features/tracking-chat/components/conversation-filters.tsx` e `conversations-list.tsx` | Abas Conversas / Comentários no canal TikTok |
| `src/app/router/conversation/unanswered-counts.ts` | Contador de comentários a partir dos avisos |

## 8. Plano de testes

| Critério | Tipo | Como verificar |
| --- | --- | --- |
| CA-1, CA-2, CA-3 | manual | Conta comercial de teste do app; ligar na empresa A, tentar na B; tentar com conta pessoal |
| CA-4, CA-6, CA-7 | manual | Comentar num vídeo da conta de teste por outro perfil; conferir aviso, resposta e ocultação no app do TikTok |
| CA-5, CA-11 | automatizado | Teste da varredura: mesmo comentário 2 vezes; nenhum canal → nenhuma chamada |
| CA-8 | manual | Saldo de Stars antes e depois |
| CA-9 | manual | Revogar o acesso no app do TikTok e abrir a tela |
| CA-10 | automatizado | Procedures com ids de outra organização |
| CA-12, CA-13, CA-14 | manual | Abrir o canal TikTok no Chat, responder pela aba Comentários, conferir contador e criar lead duas vezes |

## 9. Riscos e rollback

- **Revisão do app no TikTok demora ou é negada**: nada quebra; sem as env vars
  o canal não aparece. Por isso o app é criado e enviado para revisão antes de
  implementar.
- **Endpoints mudam**: a API de contas do TikTok for Business muda com
  frequência. Conferir caminhos, permissões, limites e validade do token no
  portal oficial na hora de implementar e atualizar esta spec.
- **Volume de comentários baixo**: se os clientes quase não recebem comentário no
  TikTok, a v1 pode sair sem o aviso (só a tela), economizando a varredura. Decidir
  com os números da Q-1.
- **Rollback**: remover as env vars esconde o canal e a varredura sai na hora. O
  valor de enum fica. Remover de vez = migration separada, depois de apagar os
  canais `TIKTOK`.

## 10. Perguntas abertas

- **Q-1**: quantos clientes postam no TikTok e quantos comentários recebem por
  semana? Define se a v1 precisa do aviso (RF-8/RF-9) ou só da tela.
- **Q-2**: o TikTok tem webhook de comentário novo para contas comerciais? Define
  o caminho de D-3.
- **Q-3**: quem cria o app no portal do TikTok for Business e em qual conta (Órbita
  ou João)? O app é da plataforma, não de cada cliente.

## 11. Changelog da spec

| Data | Autor | Mudança |
| --- | --- | --- |
| 2026-12-06 | Weydson (com Claude) | Criada. Nenhuma branch ou spec do time sobre TikTok; item `tiktok` do catálogo encontrado sem uso. |
| 2026-12-06 | Weydson (com Claude) | Comentários também no Chat: RF-12 a RF-15, CA-12 a CA-14, D-6. |
