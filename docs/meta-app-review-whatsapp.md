# App Review do WhatsApp — ÓRBITA HUB APP (Tech Provider)

App: **ÓRBITA HUB APP** — id `2031791361495152`, portfólio "Órbita Hub - Software" (`893604364707835`).
Objetivo: acesso **avançado** a `whatsapp_business_messaging` e `whatsapp_business_management`, para o cadastro incorporado (Embedded Signup) conectar o número de qualquer cliente, não só números de teste.

Situação em 2026-12-15: app publicado, empresa verificada (ORBITA HUB LTDA, CNPJ 69.758.472/0001-04), sem pendência de conformidade. O Instagram fica para um segundo envio, depois do WhatsApp.

**Progresso do rascunho (submission 2077335886940699), 2026-12-15:**
- ✅ Verificação, Configurações do app (categoria Negócios), Tratamento de dados
- ✅ Chamadas de teste das duas permissões contadas
- ✅ Descrição do negócio e descrição de uso das duas permissões
- ✅ Vídeos: messaging gravado no API Setup (token borrado); management gravado no WhatsApp Manager criando o modelo de teste `orbita_aviso_teste` (Utility, pt_BR)
- ✅ Configuração do Login for Business criada: "ORBITA Embedded Signup", `config_id` **1924828752285216** (Cloud API + Marketing Messages API, token de system user que **nunca expira** — o código não renova token; só WhatsApp accounts; só as duas permissões do WhatsApp)
- ✅ Login for Business → Settings: JS SDK ligado; redirect e domínio do SDK = `https://orbita.nasaex.com/`
- ✅ Secret `NEXT_PUBLIC_ENV` (GitHub) com `NEXT_PUBLIC_META_APP_ID` e `NEXT_PUBLIC_META_LOGIN_CONFIG_ID` (eram 13 chaves, passam a 15)
- 🚧 Coolify: `META_APP_ID`/`META_APP_SECRET` estavam com um app antigo (`985831321038815`, sem acesso da equipe) e passam para o ÓRBITA HUB APP. Decisão de 2026-12-16: ninguém usa o "Conectar com Facebook/Meta" das integrações (`meta-config.ts`), que dependia do app antigo; com o ÓRBITA HUB APP esse login pede permissões de anúncios/páginas não aprovadas e falha para clientes. Os webhooks de Instagram e WhatsApp já estão cadastrados no ÓRBITA HUB APP, então o secret precisa ser dele
- ✅ **APROVADO em 2026-12-17**: acesso avançado ativo nas duas permissões (`whatsapp_business_messaging` e `whatsapp_business_management`). Números de clientes já podem conectar pelo "Conectar via Meta"
- ✅ **Pedido enviado em 2026-12-16**: submissão `2077335886940699`, status PENDING. Se a Meta pedir o envio feito dentro do ÓRBITA, regravar o vídeo 1 com um número oficial conectado
- Operadores declarados: OpenAI, Anthropic, Google, Cloudflare, Inngest, Pusher, Resend, PostHog, Hostinger (VPS em Campinas/BR). Ao trocar ou incluir um serviço que recebe dados do WhatsApp, atualizar essa lista no painel.

## 1. Antes de enviar (no painel do app)

- [ ] **Ativar Tech Provider**: Casos de uso → WhatsApp → Personalizar → *Tech Provider onboarding* → **Onboard without a partner**. Enquanto o app estiver como "uso só da própria empresa", a Meta não deixa pedir acesso avançado.
- [ ] **Configurações → Básico**: confirmar o e-mail de contato; preencher
  - Termos de uso: `https://orbita.nasaex.com/termos`
  - Exclusão de dados: `https://orbita.nasaex.com/privacidade` (seção de exclusão) ou página própria
  - Categoria: trocar "Messenger Bot" por **Negócios e páginas** (Business and Pages)
- [ ] **Chamada de teste**: a Meta exige ao menos 1 chamada à API com cada permissão. Enviar uma mensagem pelo *API Setup* do WhatsApp no painel resolve as duas.
- [ ] **Login for Business → Configurações**: criar a configuração do tipo *WhatsApp Embedded Signup* e anotar o `config_id`.
- [ ] **Login for Business → URIs de redirecionamento OAuth válidos**: `https://orbita.nasaex.com/`.
- [ ] **Webhook do WhatsApp**: callback `https://orbita.nasaex.com/api/chat/webhook/official`, token = `META_VERIFY_TOKEN_GLOBAL`, campo `messages` assinado.

## 2. Textos para colar no pedido (em inglês, como a Meta pede)

### whatsapp_business_messaging

> ÓRBITA HUB is a CRM and customer-service platform for small and medium businesses in Brazil. Our clients connect their own WhatsApp Business number to ÓRBITA through Embedded Signup. We use whatsapp_business_messaging to send and receive messages on behalf of each client: their sales and support team replies to customers from the ÓRBITA chat inbox, sends approved template messages (appointment reminders, order updates, campaigns the customer opted into) and our automations answer common questions. Messages are only sent from the client's own phone number, to contacts that started the conversation or opted in, and inbound messages arrive in the inbox through our webhook.

### whatsapp_business_management

> We use whatsapp_business_management to manage the WhatsApp Business Accounts our clients onboard through Embedded Signup: read the WABA and its phone numbers after onboarding, subscribe our app to the WABA webhooks, register the phone number, and let the client create, list and check the status of message templates from inside ÓRBITA (Campaigns > Templates). We also read message pricing analytics so each client can see their messaging costs. We only access WABAs that the client explicitly shared with us in the Embedded Signup flow.

## 3. Roteiro dos vídeos

Regras do guia da Meta (screen-recordings): interface **em inglês** quando possível (Facebook → Configurações → Idioma → English antes de gravar); legendas em inglês marcando o momento exato em que cada permissão é usada; resolução 1080p ou mais, largura de tela até 1440; **sem áudio**; mouse em vez de teclado, cursor grande; mostrar a ação de ponta a ponta (enviar → ver chegando; criar modelo → ver na lista). Legendas podem ser postas depois no Clipchamp (vem no Windows 11). 1–3 min cada, sem cortes no meio da ação.

**Vídeo 1 — enviar mensagem**
1. Login no ÓRBITA (`orbita.nasaex.com`).
2. Abrir o atendimento (chat) de um tracking com número oficial conectado.
3. Escrever e enviar uma mensagem para um número de teste.
4. Mostrar o celular (ou WhatsApp Web) recebendo a mensagem.
5. Responder pelo celular e mostrar a resposta chegando no ÓRBITA.

**Vídeo 2 — criar modelo de mensagem**
1. No ÓRBITA, abrir Campanhas → Modelos → Novo modelo.
2. Preencher nome, categoria (Utility), idioma e texto com uma variável.
3. Enviar e mostrar o modelo aparecendo com status "Em análise"/"Aprovado".

Plano B aceito pela Meta: gravar o envio pelo cURL do *API Setup* e a criação do modelo pelo WhatsApp Manager. Usar só se a tela do ÓRBITA não estiver pronta.

**Vídeo 3 (recomendado) — cadastro incorporado**
Mostrar o cliente clicando em "Conectar WhatsApp oficial", passando pela janela da Meta, escolhendo o número e voltando ao ÓRBITA conectado. Não é exigido, mas reduz recusa por "não entendemos o uso".

## 4. Depois da aprovação

- Deploy: `NEXT_PUBLIC_META_APP_ID=2031791361495152`, `NEXT_PUBLIC_META_LOGIN_CONFIG_ID=<config_id>`, `META_APP_ID`/`META_APP_SECRET` deste app e `META_VERIFY_TOKEN_GLOBAL`. As `NEXT_PUBLIC_*` vão no secret `NEXT_PUBLIC_ENV` do GitHub (regra 24b do CLAUDE.md).
- Testar o cadastro incorporado com o número de um cliente real.
- **Coexistência ("Conectar mantendo o app no celular"):** no teste de 2026-12-17, o app do celular respondia "Código de acesso não reconhecido" ao código ou QR da janela até o número ser cadastrado antes na **conta de anúncios** do portfólio do cliente (Gerenciador de Negócios). Feito isso, o fluxo completou. Não está na documentação da Meta; foi o que funcionou na prática. Requisitos da Meta: app WhatsApp Business 2.24.17 ou mais novo, QR lido no celular principal do número.
- Abrir o segundo pedido: Instagram (ativar antes, no caso de uso Instagram, `instagram_business_basic`, `instagram_business_manage_messages`, `instagram_business_manage_comments`).
