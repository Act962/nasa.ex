---
id: 0168
titulo: Avaliações do Google (Perfil da Empresa) como canal do Comments
dominio: comments
status: rascunho
autor: Weydson
criada: 2026-12-06
atualizada: 2026-12-06
branch: # definida no /start da implementação
pr:
peso: completa
---

# 0168 — Avaliações do Google (Perfil da Empresa) como canal do Comments

## 1. Contexto

Os clientes de varejo da Órbita (Armazém Carvalho, SEMPRE MIX, Ki Preço, Nacional
Carnes…) recebem avaliações no Google Maps, o antigo "Google Meu Negócio", hoje
Perfil da Empresa no Google. Ninguém responde de forma organizada: a avaliação
negativa fica dias sem resposta, e a positiva nunca é agradecida. Para mercado e
loja de bairro, a nota no Google pesa mais na decisão de compra que comentário em
rede social.

O que já existe:

- **Comments** só tem Instagram. O núcleo (`src/modules/social/`) já foi
  desenhado para receber outros canais: "cada canal novo é um translator + um
  gateway + um valor de enum" (spec 0024, §11, Fase 3.5, e D-8/D-10).
- **Login Google de integrações** em `src/features/integrations/lib/oauth/google-config.ts`
  (Gmail, Calendar, Ads), com pedido de escopo extra por chamada
  (`buildGoogleAuthUrl(state, scopes)`) e renovação de token.
- **Integração Google Maps** com campo "Place ID (Google Business)" que hoje não
  busca avaliação nenhuma.
- **Resposta sugerida por IA** cobrada em Stars (`infra/stars-ai-reply-generator.ts`).
- **Notificações** pelo sino (`createOrgNotification`, `src/features/admin/lib/notification-service.ts`).
- **Cron diário do Comments** (`src/inngest/functions/social/channels-daily-maintenance.ts`, 08:30).

Não existe branch nem spec do time sobre Google ou TikTok (conferido em
2026-12-06 em todas as branches do `upstream`).

## 2. Objetivo

A equipe vê as avaliações do Google de cada empresa no Comments **e no Chat**, é
avisada quando chega uma nova e responde por qualquer um dos dois, com o Astro
sugerindo o texto.

### Não-objetivos

- **Resposta automática** sem pessoa aprovando. Fica para uma fase 2, depois de
  conferir a política do Google (ver §6, D-5) e de a equipe usar a v1.
- **Pedir avaliação** ao cliente (link ou QR "avalie a gente"). Cabe nos
  Gatilhos Automáticos com o link público do perfil; não depende desta spec.
- **Editar o perfil** (horário, fotos, posts do Google). Outra API, outra spec.
- **Perguntas e respostas** do perfil. Conferir se a API ainda existe antes de pensar nisso.
- **TikTok.** Spec própria: [0169](0169-comentarios-do-tiktok-no-comments.md).
- **Criar lead automaticamente** a partir de quem avaliou. A avaliação não traz
  telefone. No Chat há o botão manual "Virar lead" (RF-14).

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | Em **Satélites → Google**, quem já conectou a conta Google concede a permissão extra do Perfil da Empresa (`business.manage`) e escolhe quais perfis (locais) ligar à empresa ativa. |
| RF-2 | Cada local escolhido vira um `SocialChannel` com `provider = GOOGLE_BUSINESS` e `externalAccountId = "locations/<id>"`. |
| RF-3 | No Comments, o seletor de conta mostra os locais do Google ao lado das contas do Instagram. Com um local escolhido, a tela mostra a **lista de avaliações**: nome e foto de quem avaliou, estrelas, texto, data e a resposta, se houver. Filtros: "sem resposta" (padrão), estrelas e período. |
| RF-4 | A lista é lida **direto do Google**, paginada (50 por página), sem copiar avaliações para o banco (D-2). |
| RF-5 | **Responder**: campo de texto e botão "Publicar resposta", com confirmação ("a resposta fica pública no Google"). Também dá para editar e apagar a resposta. |
| RF-6 | **"Sugerir com o Astro"** gera um rascunho a partir da avaliação, das estrelas e do Kit da Marca da conta. Cobra Stars como o gerador atual. A pessoa sempre revisa antes de publicar. |
| RF-7 | **Aviso de avaliação nova**: notificação no sino para os membros da empresa, com estrelas, trecho do texto e link para a avaliação no Comments. Avaliação de 1–2 estrelas vem marcada como urgente. |
| RF-8 | O aviso chega pelo **Pub/Sub do Google** (o Google avisa o ÓRBITA quando a avaliação entra), sem rotina rodando de tempos em tempos (D-3). |
| RF-9 | O cron diário que já existe confere, para cada local, as avaliações das últimas 48 h que não geraram aviso e avisa o que faltou (rede de segurança se o Pub/Sub falhar). |
| RF-10 | Selo no seletor de conta com a quantidade de avaliações sem resposta, calculado pelo Google ao abrir a tela (sem contador no banco). |
| RF-11 | Desconectar um local apaga o `SocialChannel`. A configuração de aviso no Google só é desligada quando nenhum local da mesma conta Google continuar ligado. |

#### No Chat (Tracking Chat)

| ID | Requisito |
| --- | --- |
| RF-12 | O filtro de canais do Chat ganha o canal **Google** (ícone do Google; cinza quando a empresa não tem local ligado). Como o E-mail (spec 0030), não vira query de conversa: abre o painel de avaliações dos locais da empresa, o mesmo componente do Comments. |
| RF-13 | No painel do Chat dá para ler, filtrar, responder (com confirmação), editar e apagar a resposta e pedir sugestão ao Astro, igual ao Comments. As avaliações são da empresa, não do tracking: aparecem em qualquer tracking aberto. |
| RF-14 | Cada avaliação tem o botão **"Virar lead"**: cria um lead no tracking aberto, no primeiro status, com o nome de quem avaliou, `source = GOOGLE_MAPS` e uma nota com estrelas, texto e link da avaliação. Se já existe lead criado a partir dessa avaliação, o botão vira "Abrir lead". |
| RF-15 | O ícone do Google no Chat mostra quantas avaliações estão **sem resposta**, e esse número entra na bolinha do menu lateral (spec 0030, RF-10). A contagem vem do banco (avisos dos últimos 30 dias ainda não respondidos), sem chamar o Google a cada 30 s (D-6). |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | Nenhuma tabela nova. Só valores novos de enum (`SocialProvider.GOOGLE_BUSINESS`, `SocialEventType.REVIEW_CREATED` e `REVIEW_UPDATED`, `SocialInboundStatus.ANSWERED`), numa migration só de acréscimo. |
| RNF-2 | Nenhuma função ou cron novo no Inngest (S11). O aviso roda na própria rota do Pub/Sub, que é rápida: uma leitura no Google e uma notificação. A conferência diária entra no cron que já existe. |
| RNF-3 | A rota do Pub/Sub só aceita mensagem assinada pelo Google para a conta de serviço configurada (token OIDC conferido: emissor, `audience` e `email`). Sem env configurada, recusa tudo (fail-closed). |
| RNF-4 | Token Google cifrado em `SocialChannel.credentials` com o `credential-cipher` atual, nunca em texto puro nem em log. |
| RNF-5 | Toda procedure filtra por `organizationId` da sessão. Passar `channelId` de outra empresa devolve "não encontrado". |
| RNF-6 | Mensagem do Pub/Sub repetida não gera aviso duplicado: a mesma avaliação (`externalEventId` = nome da avaliação + `updateTime`) é registrada uma vez só (`@@unique([provider, externalEventId])`, que já existe). |
| RNF-7 | A tela de avaliações abre em menos de 2 s no p95, com um local de até 2.000 avaliações (paginada no Google). |

## 4. Critérios de aceite

- [ ] **CA-1**: Dada uma conta Google que administra 3 perfis, quando a pessoa concede a permissão em Satélites, então vê os 3 locais e liga só os que escolher à empresa ativa.
- [ ] **CA-2**: Dado um local ligado na empresa A, quando alguém da empresa B tenta ligar o mesmo local, então recebe "este perfil já está ligado a outra empresa" e nada é gravado.
- [ ] **CA-3**: Dado um local ligado, quando chega uma avaliação nova no Google, então em até 1 minuto os membros da empresa recebem o aviso no sino com estrelas e trecho.
- [ ] **CA-4**: Dada a mesma mensagem do Pub/Sub entregue 2 vezes, então só 1 aviso é criado.
- [ ] **CA-5**: Dada uma requisição na rota do Pub/Sub sem token válido do Google, então a resposta é 401 e nada é gravado.
- [ ] **CA-6**: Dada uma avaliação sem resposta, quando a pessoa publica uma resposta, então ela aparece no Google Maps e a avaliação sai do filtro "sem resposta".
- [ ] **CA-7**: Quando a pessoa clica "Sugerir com o Astro", então o campo recebe um rascunho, o saldo de Stars cai no valor do gerador e nada é publicado sem o clique em "Publicar resposta".
- [ ] **CA-8**: Dado o Pub/Sub fora do ar no dia, quando o cron diário roda, então as avaliações das últimas 48 h sem aviso geram aviso, uma vez cada.
- [ ] **CA-9**: Dado um token revogado pelo dono no Google, quando o ÓRBITA tenta ler ou responder, então o canal vira `NEEDS_RECONNECT` e a tela mostra "Reconectar".
- [ ] **CA-10**: Dado um usuário da empresa B, quando chama a procedure de listar ou responder com o `channelId` da empresa A, então recebe "não encontrado".
- [ ] **CA-11**: Dada uma empresa com local ligado, quando a pessoa abre o Chat e clica no canal Google, então vê as mesmas avaliações do Comments e consegue responder por ali.
- [ ] **CA-12**: Dada uma avaliação nova sem resposta, então o ícone do Google e a bolinha do menu lateral aumentam em 1; quando ela é respondida (pelo ÓRBITA ou direto no Google, conferido ao abrir o painel), diminuem.
- [ ] **CA-13**: Quando a pessoa clica "Virar lead" numa avaliação, então um lead é criado no tracking aberto com nome, origem Google Maps e nota com a avaliação; um segundo clique abre o mesmo lead, sem duplicar.

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | Avaliação só com estrelas, sem texto | Aparece normalmente com "(sem texto)". O Astro sugere um agradecimento curto. |
| CB-2 | Cliente edita a avaliação (muda estrelas ou texto) | Chega `UPDATED_REVIEW` e gera novo aviso ("avaliação alterada: 5★ → 2★"). O `externalEventId` inclui o `updateTime`, então não colide com o aviso anterior. |
| CB-3 | Avaliação apagada pelo cliente ou removida pelo Google | Some da lista na próxima leitura. Resposta pendente falha com "avaliação não existe mais". |
| CB-4 | Resposta editada direto no Google Maps, fora do ÓRBITA | A lista mostra o que está no Google, porque lê ao vivo (D-2). |
| CB-5 | Agência: a conta Google da Órbita administra perfis de vários clientes | Cada local é ligado à empresa do cliente certo. O token se repete cifrado em cada `SocialChannel` (D-4). Aviso roteado pelo local, não pela conta. |
| CB-6 | Perfil sem verificação ou suspenso no Google | Não aparece para escolha, ou aparece com aviso "perfil não verificado: o Google não deixa responder". |
| CB-7 | Pub/Sub manda aviso de um local que não está ligado a nenhuma empresa | Responde 200 (para o Google não reenviar) e descarta, com log. |
| CB-8 | A cota da API do Google estoura (429) | Lista mostra "o Google limitou as consultas, tente em 1 minuto". Aviso do Pub/Sub responde 500 para o Google reenviar depois. |
| CB-9 | Resposta com mais de 4.096 caracteres | Bloqueada no campo, antes de enviar. |
| CB-10 | Duas pessoas respondem a mesma avaliação ao mesmo tempo | A última sobrescreve: a API tem uma resposta por avaliação. A tela recarrega e mostra a resposta atual. Aceito na v1. |
| CB-11 | Saldo de Stars zerado ao pedir sugestão | Mensagem de saldo insuficiente. Responder manualmente continua livre. |
| CB-12 | A permissão `business.manage` não foi concedida (pessoa desmarcou na tela do Google) | Satélites mostra "falta a permissão do Perfil da Empresa" e o botão para pedir de novo. |
| CB-13 | O app ainda não tem acesso aprovado à API (cota 0) | O Google devolve erro de cota ou permissão. Satélites mostra "integração do Google em aprovação" e não grava canal. |

## 6. Decisões de design

### D-1: Canal do Comments, não app novo

- **Escolha**: o Google entra como `SocialProvider.GOOGLE_BUSINESS` no módulo `social`, com `infra/google-business/` (gateway + translator), como a spec 0024 previu.
- **Alternativas descartadas**: app "Avaliações" separado, que duplicaria conexão, permissão, seletor de conta e IA; e a integração "Google Maps" com Place ID, que só lê as 5 avaliações públicas da Places API e não permite responder.
- **Consequência**: o `ChannelGateway` ganha `listReviews` como método opcional. `sendDirectMessage` devolve `ok: false` ("canal não tem mensagem direta").

### D-2: Avaliações lidas ao vivo, sem copiar para o banco

- **Escolha**: a lista vem da API do Google a cada abertura (paginada). O banco guarda só o `SocialInboundEvent` de cada aviso, que já existe e não guarda texto.
- **Alternativas descartadas**: tabela `GoogleReview` sincronizada. É tabela nova (S4), precisaria de sincronização e ficaria desatualizada quando a resposta é editada no Maps (CB-4).
- **Consequência**: filtros e contagens dependem do que a API devolve. Relatório histórico de nota fica para depois, se for pedido.

### D-3: Aviso por Pub/Sub, conferência no cron que já existe

- **Escolha**: um tópico Pub/Sub único da Órbita no Google Cloud. Cada conta Google ligada recebe `notificationSetting` com `NEW_REVIEW` e `UPDATED_REVIEW` apontando para esse tópico. Uma assinatura *push* entrega em `/api/social/webhook/google`.
- **Alternativas descartadas**: cron a cada 15 min lendo avaliações de todos os locais. Com 50 locais, seriam ~4.800 execuções/dia, quase sempre sem nada (S11).
- **Consequência**: precisa de um projeto no Google Cloud com Pub/Sub. A conta `mybusiness-api-pubsub@system.gserviceaccount.com` publica no tópico. O cron diário existente faz a conferência de 48 h (RF-9). Custo de Pub/Sub nesse volume: dentro da cota grátis.

### D-4: Um `SocialChannel` por local, token repetido

- **Escolha**: o canal é o local (`locations/<id>`), não a conta Google. O `@@unique([provider, externalAccountId])` garante um local por empresa.
- **Alternativas descartadas**: guardar a conta Google uma vez e ligar locais por tabela ponte. Seria tabela nova para economizar alguns bytes de token.
- **Consequência**: ao reconectar a conta, todos os canais dela recebem o token novo (atualização por `connectedById` + conta).

### D-5: Na v1, a pessoa sempre aprova a resposta

- **Escolha**: o Astro só sugere. Publicar exige clique.
- **Por quê**: resposta pública com erro (preço, promessa, dado do cliente) fica no Google Maps à vista de todos. A política do Google para respostas também precisa ser conferida antes de automatizar (§6.1).
- **Consequência**: a fase 2 (resposta automática para 4–5★ com regra) vira spec própria.

### D-6: No Chat como painel, sem criar conversa nem lead automático

- **Escolha**: o Google entra no Chat como o E-mail entrou (spec 0030): um canal
  no filtro que abre um painel lido ao vivo, reaproveitando o componente e as
  procedures do Comments. Lead só pelo botão "Virar lead".
- **Alternativas descartadas**: cada avaliação virar `Lead` + `Conversation`. Toda
  conversa do Chat exige um lead; a avaliação não traz contato, então o funil, o
  Insights e os gatilhos "lead novo" se encheriam de leads sem telefone.
- **Contador**: `getUnansweredCounts` soma os `SocialInboundEvent` dos canais
  `GOOGLE_BUSINESS` da empresa, dos últimos 30 dias, que não estão `ANSWERED`.
  Responder pelo ÓRBITA marca `ANSWERED`; ao abrir o painel, avaliações que já
  têm resposta no Google também são marcadas. Nenhuma chamada ao Google no
  polling de 30 s.
- **"Virar lead" sem duplicar**: a nota do lead guarda o nome da avaliação
  (`locations/…/reviews/…`); antes de criar, procura lead da empresa com essa
  referência.

### 6.1 Regras do Google (para não perder o acesso)

- **Acesso à API**: as APIs do Perfil da Empresa vêm com cota 0. É preciso pedir acesso pelo formulário do Google com um projeto do Google Cloud. Passo a passo em [`docs/google-perfil-da-empresa-acesso-api.md`](../../docs/google-perfil-da-empresa-acesso-api.md).
- **Login**: `business.manage` é escopo que exige verificação do app OAuth pelo Google. Acrescentar o escopo ao app atual exige reenviar a verificação, com vídeo da tela de consentimento e da funcionalidade.
- **Uso**: o ÓRBITA só lê e responde avaliações de perfis que a pessoa administra no Google. Não incentiva, compra nem filtra avaliações. Respostas seguem a política de conteúdo do Google (sem dado pessoal do cliente, sem ofensa, sem propaganda enganosa).
- **Dados do avaliador**: nome e foto já são públicos no Maps. O ÓRBITA não guarda esses dados, só mostra na hora (D-2).

## 7. Impacto

- [x] Schema / migration: 3 valores de enum, migration só de acréscimo
- [x] Procedures oRPC: `comments.reviews.list`, `comments.reviews.reply`, `comments.reviews.deleteReply`, `comments.reviews.suggestReply`, `comments.reviews.createLead`; em Satélites, `socialAccounts.google.listLocations` e `socialAccounts.google.connectLocations`; no Chat, `conversation.unansweredCounts` e `unansweredTotal` passam a somar o Google
- [ ] Realtime (Pusher / event-bus)
- [x] Automações (Inngest): só uma etapa nova no cron diário existente, sem função nova
- [x] Env vars novas: `GOOGLE_BUSINESS_PUBSUB_TOPIC` (`projects/<id>/topics/<nome>`), `GOOGLE_BUSINESS_PUBSUB_AUDIENCE` (URL da rota), `GOOGLE_BUSINESS_PUBSUB_SA_EMAIL` (conta de serviço da assinatura push). Ausentes = o Google não aparece em Satélites e a rota recusa tudo. Não é feature flag: é configuração obrigatória do canal.
- [ ] Breaking change para clientes existentes
- [ ] Documentação obrigatória (CLAUDE.md itens 10 / 14 / 16)
- [x] Guia do Astro (regra 21): âncoras no botão "Conectar Google" em Satélites e no "Publicar resposta", e guia "responder avaliação do Google"
- [x] CLAUDE.md: as 3 env vars na lista de variáveis

### Arquivos previstos

| Arquivo | O quê |
| --- | --- |
| `src/modules/social/infra/google-business/channel-gateway.ts` | `listReviews`, `replyToComment` (PUT reply), `fetchAccountProfile`, `subscribeToEvents` (`notificationSetting`) |
| `src/modules/social/infra/google-business/pubsub-translator.ts` | Confere o token OIDC e traduz a mensagem em `InboundEvent` |
| `src/app/api/social/webhook/google/route.ts` | Rota da assinatura push |
| `src/features/comments/components/reviews-panel.tsx` | Lista, filtros, resposta e sugestão |
| `src/features/social-accounts/...` | Conectar e escolher locais |
| `src/inngest/functions/social/channels-daily-maintenance.ts` | Etapa de conferência de 48 h |
| `src/features/tracking-chat/utils/channel-filter.ts` e `components/conversation-filters.tsx` | Canal `GOOGLE` no filtro, abrindo o painel |
| `src/app/router/conversation/unanswered-counts.ts` | Contador do Google a partir dos avisos |

## 8. Plano de testes

| Critério | Tipo | Como verificar |
| --- | --- | --- |
| CA-1, CA-2 | manual | Conta Google de teste com 2+ perfis; ligar na empresa A e tentar na B |
| CA-3, CA-6 | manual | Avaliação real num perfil de teste (pedir a um colega), aviso e resposta conferidos no Maps |
| CA-4, CA-5 | automatizado | Teste do translator: payload repetido e token inválido |
| CA-7 | manual | Saldo de Stars antes e depois |
| CA-8 | manual | Rodar a etapa do cron com o Pub/Sub desligado |
| CA-9 | manual | Revogar o acesso em myaccount.google.com e abrir a tela |
| CA-10 | automatizado | Procedure com `channelId` de outra organização |
| CA-11, CA-12, CA-13 | manual | Abrir o Chat, responder pelo painel, conferir contador e criar lead duas vezes |

## 9. Riscos e rollback

- **Aprovação do Google demora ou é negada**: nada de código quebra. O canal não aparece enquanto as env vars não estiverem definidas. Por isso o pedido de acesso sai antes da implementação.
- **Verificação do OAuth**: acrescentar `business.manage` ao app atual pode reabrir a revisão do Google para o app todo, incluindo Gmail. Mitigação: pedir o escopo só nesta tela (escopo incremental), sem tocar em `GOOGLE_SCOPES`. Se a revisão travar o app principal, usar um app OAuth separado só para o Perfil da Empresa, via as env `GOOGLE_INTEGRATIONS_*`, que já existem.
- **Resposta errada publicada**: fica pública. Mitigação: confirmação antes de publicar e botão de editar e apagar (RF-5).
- **Rollback**: remover as env vars esconde o canal e desliga a rota. Os valores de enum ficam (não quebram nada). Remover de vez = migration separada, depois de apagar os canais `GOOGLE_BUSINESS`.

## 10. Changelog da spec

| Data | Autor | Mudança |
| --- | --- | --- |
| 2026-12-06 | Weydson (com Claude) | Criada. Nenhuma branch ou spec do time sobre Google ou TikTok encontrada; TikTok fica para spec própria. |
| 2026-12-06 | Weydson (com Claude) | Avaliações também no Chat: RF-12 a RF-15, CA-11 a CA-13, D-6. |
