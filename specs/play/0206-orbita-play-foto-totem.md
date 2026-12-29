---
id: 0206
titulo: Órbita Play, fase 5 — Foto Totem
dominio: play
status: aprovada
peso: completa
autor: Weydson (pedido) · Claude (spec)
data: 2026-12-28
relacionadas: [0204, 0205, 0137]
---

# 0206 — Foto Totem

## 1. Problema

Em evento e loja, o cliente quer que o visitante **tire uma foto no totem com a marca dele** e leve a foto para casa, e que a melhor foto apareça no Instagram da empresa. Hoje isso é feito com fotógrafo, celular emprestado ou um app de terceiro, sem cadastro do visitante e sem lead no funil.

## 2. O que já existe e será reaproveitado

| Já existe | Onde | Uso aqui |
|---|---|---|
| Totem, aparelho vinculado, senha do admin, volta ao início | 0204 (`totem-app.tsx`, `play-device.ts`) | mesma tela, novo tipo de jogo |
| Cadastro rápido, lead no funil, aceite da LGPD | 0204 (`play-quick-lead.ts`, `quick-registration.tsx`) | cadastro antes da foto |
| Aviso pelo WhatsApp oficial com modelo | 0204 (`sendOrganizationWhatsAppTemplate`) | enviar a foto (ou o link) |
| Kit da Marca (logo, cores) | Planner (`BrandKit`) | logo na foto |
| Post no Planner e fila de aprovação | `ensureDefaultPlanner`, `findDefaultInstagramAccountId`, `createPostsForInstagramAccounts`, `submitPostForApproval` | foto vai para o Instagram **da empresa** só depois de aprovada |
| Upload no R2 | `src/lib/s3-client.ts` (mesmo padrão de `upload-from-url.ts`) | guardar a foto |

**Nada de tabela nova.** Um tipo de jogo e três colunas na jogada.

## 3. Proposta

### 3.1 Fluxo no totem

1. Tela inicial: "Tire sua foto!" (texto editável).
2. **Cadastro rápido** (nome, telefone com máscara, LGPD) com um aceite a mais: **"Autorizo o uso da minha imagem"** (texto editável). Sem esse aceite, a foto ainda pode ser tirada e baixada pelo QR, mas **não** vai para o Instagram.
3. **Câmera** (frontal por padrão) com a **moldura do cliente** por cima (PNG transparente enviado no painel) e o logo do Kit da Marca. Contagem **3, 2, 1** e a foto.
4. **Revisão**: "Usar esta foto" ou "Tirar de novo" (até 3 tentativas, configurável).
5. A foto final (foto + moldura + logo, montada no próprio totem em um `canvas`) é enviada ao servidor.
6. **Resultado**:
   - **QR Code na tela** com o link para baixar a foto no celular (sempre).
   - **WhatsApp**: se a pessoa marcou "aceito receber", a foto é enviada para o número dela pelo número oficial do funil.
   - **Instagram da empresa**: se o jogo estiver com essa opção e a pessoa autorizou o uso da imagem, a foto vira **post no Planner e entra na fila de aprovação**. Ninguém publica sem alguém da equipe aprovar.
7. Volta ao início sozinho depois do tempo parado (como nos outros jogos).

### 3.2 Configuração no painel (aba "Foto")

- Moldura (PNG transparente, retrato ou paisagem), posição do logo, texto do aceite de imagem.
- Câmera frontal ou traseira; espelhar a prévia; tentativas.
- **Instagram**: ligado/desligado; formato (post 4:5 ou story 9:16); legenda padrão (com `{{nome}}` e `{{jogo}}`); conta do Instagram (padrão do Planner).
- **WhatsApp**: modelo aprovado com cabeçalho de imagem; se o modelo escolhido não tiver imagem, vai o link da foto no texto.

### 3.3 Prêmio

O Foto Totem não sorteia prêmio nesta fase (não é jogo de prêmio). A aba Prêmios fica escondida para esse tipo.

## 4. Modelo de dados

- Enum `PlayGameType` ganha `PHOTO`.
- `PlayRound` ganha:
  - `photoKey String?` — caminho da foto no R2 (`play-photos/<organizationId>/<roundId>.jpg`).
  - `plannerPostId String?` — post criado no Planner (sem FK, para o jogo não depender do Planner; o post pode ser apagado lá).
- Configuração em `settings.photo` (Zod `playPhotoSettingsSchema`): moldura, câmera, tentativas, Instagram, WhatsApp, textos.
- O aceite de imagem vai em `privacyAcceptedAt` + uma coluna nova `imageConsent Boolean @default(false)`.

## 5. Retenção (LGPD)

- Foto de pessoa é dado pessoal. As fotos ficam numa pasta própria do R2 (`play-photos/`) com **regra de validade de 90 dias só para essa pasta**, configurada no Cloudflare (sem cron).
- ⚠️ A regra é **só** para o prefixo `play-photos/`. Uma regra no bucket inteiro já apagou uploads (incidente de 08/12/2026). A configuração entra no `docs/orbita-play-totem.md` com esse aviso.
- Depois de 90 dias o link do QR responde "foto expirada"; o post publicado no Instagram continua lá (é da empresa).
- Apagar o jogo apaga as jogadas, mas não apaga os arquivos na hora: eles expiram pela regra.

## 6. Segurança

- **Envio da foto** só pelo aparelho vinculado (token do totem, 0204) e só para uma jogada daquele aparelho, ainda sem foto. Tamanho máximo 4 MB, só JPEG.
- **Link de download** com id difícil de adivinhar (o próprio caminho com o cuid da jogada); não lista outras fotos.
- **Instagram**: nunca publica direto; só cria post na fila de aprovação, e só com o aceite de imagem.
- **WhatsApp**: só com o aceite de contato, só pelo número oficial do funil, só a foto da própria pessoa.
- Toda leitura e escrita filtra pelo `organizationId` do jogo.

## 7. Regras da Meta

- **Instagram pessoal do visitante**: a Meta não permite publicar no perfil de outra pessoa. Só o perfil da empresa, conectado no Planner.
- **WhatsApp**: mensagem iniciada pela empresa exige modelo aprovado; com foto, o modelo precisa de **cabeçalho de imagem**. Uma mensagem por pessoa, só com o aceite. Sem envio em massa.
- **Instagram da empresa**: segue o fluxo do Planner (limite de publicações por dia da Meta; formatos 4:5 e 9:16).

## 8. Requisitos

- **RF-1** Tipo `PHOTO` na galeria, com capa e título padrão.
- **RF-2** Aba "Foto" no painel com moldura, câmera, Instagram e WhatsApp.
- **RF-3** Cadastro rápido com aceite de uso de imagem.
- **RF-4** Câmera com moldura, contagem 3-2-1, revisão e "tirar de novo".
- **RF-5** Foto montada (foto + moldura + logo) enviada e guardada no R2.
- **RF-6** QR Code para baixar a foto.
- **RF-7** Envio pelo WhatsApp oficial, com imagem ou link.
- **RF-8** Post no Planner na fila de aprovação, só com aceite de imagem.
- **RF-9** Totem sem câmera ou sem permissão: aviso claro, sem travar.
- **RF-10** Guia do Astro "Montar o Foto Totem".

## 9. Critérios de aceite

- **CA-1** A foto baixada pelo QR tem a moldura e o logo.
- **CA-2** Sem o aceite de imagem, nenhum post é criado no Planner.
- **CA-3** Com o aceite e o Instagram ligado, o post aparece na fila de aprovação do Planner, **não publicado**.
- **CA-4** Sem o aceite de contato, nada vai pelo WhatsApp.
- **CA-5** Modelo sem cabeçalho de imagem: vai o link da foto no texto.
- **CA-6** Reenviar a mesma foto (fila offline) não cria segunda foto nem segundo post.
- **CA-7** Sem o token do aparelho, não dá para enviar foto.
- **CA-8** Totem sem câmera mostra o aviso e volta ao início.

## 10. Fora de escopo

Filtros, figurinhas, GIF/boomerang, impressão da foto, galeria pública do evento, foto em grupo com várias pessoas cadastradas.

## 11. Custo e riscos

- **Custo**: um enum, três colunas na jogada, uma aba no painel, uma tela no totem. Sem tabela, sem Inngest, sem variável nova.
- **Risco**: navegador do totem sem permissão de câmera (o APK precisa pedir a permissão de câmera; o guia do APK é atualizado).
- **Risco**: a regra de validade do R2 configurada no lugar errado (ver seção 5).
- **Risco**: modelo de WhatsApp com imagem ainda não aprovado no cliente — cai no link.

## 12. Ordem de entrega

1. Migration, tipo `PHOTO`, aba Foto, câmera com moldura no totem, upload e QR (RF-1 a RF-6, RF-9).
2. WhatsApp e Planner (RF-7, RF-8).
3. Capa, guia do Astro, conferência dos CAs, guia do APK e da regra do R2.

## Changelog

- 2026-12-28 — teste na porta 3000 (câmera simulada no navegador): cadastro com aceite de imagem, contagem, revisão, envio, QR e página `/foto` ✔; CA-3 (post em PENDING_APPROVAL no Planner) ✔; CA-4 (sem aceite de contato, sem WhatsApp) ✔; CA-6 (reenvio devolve `already_saved`) ✔; CA-7 (token errado → 401; arquivo que não é JPEG → 400) ✔. Corrigido no teste: Foto Totem aparecia como "Prêmios esgotados"; post sem autor quando quem criou o jogo não existe mais (agora usa o dono da empresa); textos padrão do cadastro falando de prêmio; jogo novo de foto não ganha mais prêmios de exemplo. Não testados: câmera real, moldura vinda do R2, WhatsApp, CA-2 e CA-8.

- 2026-12-28 — implementação. Divergências: a cópia da foto usada no post do Planner fica em `play-planner/` (fora da pasta que expira), para o post não perder a imagem antes de ser aprovado — ela segue a retenção do Planner. O WhatsApp ganhou suporte a imagem no cabeçalho do modelo (`headerImageUrl`, aditivo). Página do QR em `/foto/<id>`.

- 2026-12-28 — criada a pedido do Weydson (fase 5 da 0204). Decidido: foto vai para a fila de aprovação do Planner, nunca publica sozinha.
- 2026-12-28 — Formato da foto: vertical passa a ser tamanho de stories (1080×1920, 9:16) e horizontal 1920×1080 (16:9), escolhido na aba Foto. Molduras de exemplo do Órbita Play em `public/play/frames/` (vertical e horizontal), montadas com o logo oficial.
- 2026-12-29 — correções da revisão da PR 619: o seletor de modelo mostra os modelos com imagem no cabeçalho, que é o que este envio usa.
