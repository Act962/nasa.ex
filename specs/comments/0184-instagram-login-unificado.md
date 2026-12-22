---
id: 0184
titulo: Conectar o Instagram pelo login unificado da Meta (app ÓRBITA HUB SOCIAL)
dominio: comments
status: implementada
autor: João Gabriel + Claude
criada: 2026-12-18
atualizada: 2026-12-18
branch: claude/instagram-unified-login
pr:
peso: completa
---

# 0184 — Conectar o Instagram pelo login unificado da Meta

## 1. Contexto

Hoje uma conta do Instagram entra no ÓRBITA de dois jeitos:

- **Passo a passo manual** (specs 0024/0047): o cliente cria o próprio app na Meta e cola token, chave secreta e verify token.
- **Conexão da Meta dos Satélites** (spec 0061, modo `META_LOGIN`): usa o token de página guardado em `MetaPublishAccount`, vindo do login do Facebook com o `META_APP_ID`.

O `META_APP_ID` agora é o ÓRBITA HUB APP, aprovado como Provedor de Tecnologia do WhatsApp. Para não arriscar o WhatsApp numa punição ligada ao Instagram, o Instagram ganhou um app próprio na Meta, o **ÓRBITA HUB SOCIAL** (`1188562523721871`), no mesmo portfólio verificado.

A Meta recomenda, para integrações novas, a **API do Instagram com login unificado**. O cliente entra pelo Instagram ou pelo Facebook, sem precisar de página do Facebook, e o ÓRBITA recebe um token de usuário do sistema da empresa do cliente, que não expira. As permissões são as `instagram_*` (`instagram_basic`, `instagram_manage_messages` e `instagram_manage_comments`). A configuração no painel da Meta já existe: `config_id` `1595598685734496`, com retorno em `https://orbita.nasaex.com/api/oauth/instagram/callback`.

## 2. Objetivo

O cliente conecta o Instagram com um botão, sem token, sem página do Facebook e sem configurar nada na Meta. O que já funciona hoje (passo a passo manual e conexão `META_LOGIN`) continua igual.

### Não-objetivos

- Migrar contas já conectadas pelos outros dois jeitos.
- Publicação, insights e anúncios pelo app novo (pedidos de análise seguintes).
- Tirar o `META_LOGIN` ou o passo a passo manual.
- Renovar o token pela API de gestão de tokens (o token configurado não expira).

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | `GET /api/oauth/instagram/start` exige sessão e admin da organização ativa, grava o `state` assinado e redireciona para a janela de login da Meta com `client_id`, `config_id`, `redirect_uri`, `response_type=code` e `state`. |
| RF-2 | `GET /api/oauth/instagram/callback` confere o `state`, troca o `code` por token no `graph.facebook.com` com o ID e a chave secreta do ÓRBITA HUB SOCIAL, lê `client_business_id` e `/me/assigned_instagram_accounts`, e conecta cada conta compartilhada. |
| RF-3 | Conta conectada assim é salva com `authMode = UNIFIED_LOGIN`, sem app secret, verify token nem página, e com o `clientBusinessId` nas credenciais cifradas. |
| RF-4 | O gateway de canais `UNIFIED_LOGIN` é o de `graph.facebook.com` pelo ID da conta do Instagram (`FacebookGraphInstagramChannelGateway`): DM em `/{ig-id}/messages` e inscrição em `/{ig-id}/subscribed_apps`. |
| RF-5 | O webhook único `/api/social/webhook/meta` aceita a assinatura do ÓRBITA HUB SOCIAL. Evento assinado por ele só vai para conta `UNIFIED_LOGIN`; evento assinado pelo `META_APP_SECRET` só vai para conta `META_LOGIN`. |
| RF-6 | Onde o código trata `META_LOGIN` como "conta do app da plataforma" (rota antiga do webhook, chat, renovação, verify token, tela), `UNIFIED_LOGIN` recebe o mesmo tratamento. A escolha do gateway por `pageId` continua só do `META_LOGIN`. |
| RF-7 | A tela de contas do Instagram (Satélites) e o card de conexão do Comments mostram "Conectar Instagram" quando as variáveis do app novo estão configuradas. Ao voltar da Meta, a tela avisa quantas contas foram conectadas ou mostra o erro. |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | Fail-closed: sem `META_SOCIAL_APP_ID`, `META_SOCIAL_APP_SECRET`, `META_SOCIAL_LOGIN_CONFIG_ID` e `META_WEBHOOK_VERIFY_TOKEN`, o botão não aparece e o início do login redireciona com erro. |
| RNF-2 | Nenhum token vai para o navegador, URL ou log. O token é cifrado como os demais (`encryptSecret`). |
| RNF-3 | Sem migration: as credenciais já são JSON cifrado. Sem função nova no Inngest. |
| RNF-4 | As variáveis do WhatsApp (`META_APP_ID`, `META_APP_SECRET`, `NEXT_PUBLIC_META_*`) não mudam de papel. |

## 4. Critérios de aceite

- [ ] **CA-1** — Dado admin com as variáveis configuradas, quando clica "Conectar Instagram" e termina a janela da Meta, então cada conta compartilhada fica ATIVA com `authMode = UNIFIED_LOGIN` e inscrita nos eventos.
- [ ] **CA-2** — Dado conta `UNIFIED_LOGIN`, quando chega comentário ou DM assinado pelo ÓRBITA HUB SOCIAL no webhook único, então a automação roda e a DM entra no chat.
- [ ] **CA-3** — Dado evento assinado pelo ÓRBITA HUB SOCIAL para uma conta `META_LOGIN` (ou o contrário), então ele é ignorado.
- [ ] **CA-4** — Dado conta manual (`INSTAGRAM_LOGIN`) ou `META_LOGIN`, então tudo segue igual.
- [ ] **CA-5** — Dado assinatura que não bate com nenhum app da plataforma, então o webhook único responde 401.
- [ ] **CA-6** — Dado usuário que não é admin, quando abre o início do login, então volta com erro e nada é gravado.

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | Cliente cancela a janela da Meta | Volta para a tela com o erro da Meta; nada gravado. |
| CB-2 | Nenhuma conta do Instagram compartilhada | Volta com erro "nenhuma conta"; nada gravado. |
| CB-3 | Conta já conectada pelo passo a passo na mesma empresa | Reaproveita a linha e troca a credencial; a rota antiga deixa de aceitar (sem app secret). |
| CB-4 | Conta já conectada em outra empresa | Essa conta falha com "já conectada"; as outras seguem. |
| CB-5 | Inscrição nos eventos falha | Conecta mesmo assim; a tela avisa e o botão "Reparar" da conta reenvia. |
| CB-6 | `state` vencido ou de outro fluxo | Volta com `invalid_state`. |
| CB-7 | Teto de 20 contas por rede | A conta excedente falha com o erro de limite; as outras seguem. |

## 6. Decisões de design

### D-1 — App da Meta separado do WhatsApp
Uma restrição por política do Instagram derrubaria o app inteiro, e o WhatsApp sustenta os clientes. Mesmo portfólio verificado, apps diferentes.

### D-2 — Login unificado, não o login do Instagram
A Meta indica o login do Instagram (`instagram_business_*`) só para quem já usa. O unificado é o único que recebe funções novas, não exige página e dá um token da empresa do cliente que não expira. A spec 0061 descartou um segundo login porque exigiria outra análise; com o app separado, essa análise já é necessária.

### D-3 — Modo novo `UNIFIED_LOGIN` em vez de reaproveitar `META_LOGIN`
`META_LOGIN` exige `pageId` e escolhe o gateway da página. O unificado não tem página e é assinado por outro app. Um valor novo deixa as duas formas convivendo sem mudar a que já funciona. As regras de "conta do app da plataforma" passam por um helper (`isPlatformAppChannel`).

### D-4 — Webhook único com assinatura por app
A Meta permite uma URL por app; os dois apps da plataforma apontam para `/api/social/webhook/meta`. A assinatura diz de qual app o evento veio, e cada app só alimenta as contas do seu modo (CA-3).

### D-5 — Sem cache de sessão em memória
O fluxo antigo da Meta guarda a escolha das contas em memória do processo. O unificado já traz só as contas que o cliente escolheu na janela da Meta, então o callback conecta todas direto, sem segunda tela e sem estado no processo.

## 7. Plano de implementação

- `src/modules/social/domain/types.ts`, `infra/schemas.ts`: `UNIFIED_LOGIN`, `clientBusinessId`, `isPlatformAppChannel`.
- `src/modules/social/index.ts`: gateway e publicador do modo novo.
- `connect-channel.ts`, `maintain-channel.ts`, `prisma-channel-repository.ts`: regras de "conta da plataforma".
- `src/features/social-accounts/server/instagram-unified-login.ts`: config, URL de login, troca do código, contas e conexão.
- `src/app/api/oauth/instagram/start` e `callback`.
- `src/features/comments/server/meta-webhook.ts`, `instagram-app-webhook.ts`, `send-instagram-from-chat.ts`, `instagram-graph-lookups.ts`, router `social-accounts`.
- UI: botão "Conectar Instagram" e aviso de retorno.
- Docs: `CLAUDE.md` (variáveis), `docs/comments-meta-producao.md`.

## 8. Produção

1. No Coolify, criar `META_SOCIAL_APP_ID=1188562523721871`, `META_SOCIAL_LOGIN_CONFIG_ID=1595598685734496` e `META_SOCIAL_APP_SECRET` (painel da Meta → Configurações do app → Básico).
2. Deploy.
3. No app ÓRBITA HUB SOCIAL, aba do login unificado → Configurar webhooks: URL `https://orbita.nasaex.com/api/social/webhook/meta`, o mesmo `META_WEBHOOK_VERIFY_TOKEN`, campos `comments` e `messages`.
4. Testar com uma conta da equipe (papel no app), depois pedir a análise das 3 permissões.

## 9. Changelog

- 2026-12-18 — criada e implementada.
- 2026-12-22 — primeiro teste em produção: a conta conecta e lista os posts, mas o direct não chega ao Chat. O webhook passa a registrar cada aviso recebido (conta e tipo, sem texto nem remetente) e a recusa por assinatura; o comentário é lido também de `comment_id`, o nome do campo na documentação do login unificado.
