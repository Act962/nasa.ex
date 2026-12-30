---
id: 0213
titulo: Órbita Play — Foto Totem com várias molduras, edição da foto e slide no totem parado
dominio: play
status: aprovada
peso: completa
autor: Weydson (pedido) · Claude (spec)
data: 2026-12-29
relacionadas: [0204, 0206, 0211]
---

# 0213 — Molduras, edição e slide do Foto Totem

## 1. Problema

Em evento, o Foto Totem tem hoje uma moldura só, a foto sai do jeito que a câmera tirou e, quando ninguém está usando, o totem fica parado na tela inicial. O cliente quer:

- que o visitante **escolha entre várias molduras** cadastradas;
- que o visitante **edite a foto** antes de salvar: emojis, desenho a dedo e texto;
- que, com o totem parado, passe um **slide com as fotos tiradas**, só de quem aceitou;
- um conjunto de **molduras prontas** com a marca Órbita Play e o site orbitatec.com.br.

## 2. O que já existe e será reaproveitado

- **Moldura e montagem da foto no totem** (`games/photo-booth.tsx`): a foto já é montada num canvas com moldura e logo e só a versão final é enviada (spec 0206). A edição entra nesse mesmo canvas, antes do envio.
- **Envio e página do QR** (`server/play-photo.ts`, `/foto/<id>`): sem mudança. O download continua igual.
- **Aceite no cadastro rápido** (`totem/quick-registration.tsx`): já tem o aceite de uso de imagem. O aceite novo segue o mesmo modelo.
- **Tela de descanso** (`idleSeconds` do jogo): o totem já volta ao início depois de um tempo parado. O slide aparece nesse estado.
- **Engrenagem com senha** (`totem/totem-admin-panel.tsx`): ganha "Tirar do slide".
- **Aba Jogadas** (`panel/rounds-tab.tsx`): já lista as fotos. Ganha o mesmo botão e a aprovação.
- **Upload de imagem do painel** (`panel/media-field.tsx`): para cadastrar cada moldura.

## 3. Proposta

### 3.1 Várias molduras

- No painel, aba **Foto**, a moldura única vira uma **lista de até 8 molduras**, cada uma com nome e imagem (PNG com o miolo transparente). Dá para reordenar, remover e marcar uma como padrão.
- Cada moldura tem um formato: em pé (stories, 9:16) ou deitada (16:9). O totem mostra só as molduras do formato da foto configurado no jogo.
- No totem, depois do cadastro, aparece **"Escolha sua moldura"**: as molduras passam de lado, já com a câmera ao vivo por trás. Se o jogo tem só uma moldura, essa etapa não aparece.
- **Jogos que já existem:** a moldura de hoje (`frameUrl`) vira a primeira da lista. Nenhum jogo fica sem moldura.
- **Molduras prontas da Órbita:** um botão "Usar as molduras da Órbita" coloca as molduras do item 3.4 na lista.

### 3.2 Editar a foto antes de salvar

Depois de "Usar esta foto", entra a tela **"Deixe do seu jeito"**, com:

- **Emojis:** uma bandeja com uns 24 emojis. Toque para pôr na foto, arraste para mover, use dois dedos (ou as alças) para aumentar e girar.
- **Desenhar:** o dedo desenha por cima da foto. 6 cores e 3 espessuras.
- **Texto:** digitado no teclado do aparelho, com 6 cores. Arrasta e aumenta como o emoji.
- **Desfazer** (um passo por vez) e **"Pular"**, que salva a foto sem edição.
- **"Salvar"** monta a imagem final: foto + edição + moldura + logo, nessa ordem. A moldura fica sempre por cima, para a edição não cobrir a marca do cliente.
- Um tempo máximo de edição (padrão 90 s, configurável) evita que uma pessoa prenda o totem. No fim do tempo, salva o que já foi feito.
- No painel dá para desligar a edição por jogo.

### 3.3 Slide das fotos com o totem parado

- **Aceite novo e separado** no cadastro: "Aceito que minha foto apareça na tela do totem". Ele é diferente do aceite de uso de imagem (Instagram), porque a LGPD pede um aceite por finalidade. Os dois são opcionais e começam desmarcados.
- Quando o totem está parado (mesmo tempo de descanso do jogo), a tela inicial alterna com um **slide das fotos**: cada foto por 5 s (configurável de 3 a 15 s), com o botão "Tirar minha foto" sempre visível por cima. Qualquer toque volta ao jogo.
- **Quais fotos entram:**
  - só fotos deste jogo, com o aceite do slide;
  - só as recentes: por padrão das últimas 24 horas (opções: 6 h, 24 h, 3 dias);
  - no máximo 30, as mais novas primeiro;
  - nunca as tiradas do slide.
- **Moderação**, escolhida por jogo:
  - **Entra direto** (padrão): a foto vai para o slide assim que é salva, e o responsável pode **tirar do slide** a qualquer momento.
  - **Aprovar antes:** a foto só entra no slide depois que alguém aprova, na aba Jogadas ou na engrenagem do totem.
- **Tirar do slide** fica na engrenagem do totem (com a senha, mostrando as fotos do slide) e na aba Jogadas. Tirar do slide não apaga a foto nem o link de download do visitante.
- O slide nunca mostra nome, telefone nem nenhum dado do visitante: só a foto.

### 3.4 Molduras prontas "Órbita Play"

- 6 temas: **espaço, neon, festa, aniversário, corporativo e minimalista**. Cada tema em duas versões: em pé (1080×1920) e deitada (1920×1080). São 12 imagens.
- A arte de cada moldura é gerada no ChatGPT com o miolo vazio, sem logo e sem texto. Por cima colo o **logo oficial do Órbita Play** e escrevo **orbitatec.com.br**, sempre na faixa de baixo e legíveis.
- O miolo é recortado para ficar transparente, e a foto aparece por trás.
- Primeiro faço uma moldura para aprovação; as outras só depois do ok.
- As imagens ficam em `public/play/frames/`, como as molduras de teste de hoje.

### 3.5 Painel (aba "Foto")

- Lista de molduras (3.1) com o botão "Usar as molduras da Órbita".
- "Deixar editar a foto" (liga e desliga) e o tempo máximo de edição.
- Bloco **Slide do totem parado**: liga e desliga, tempo por foto, período (6 h, 24 h, 3 dias) e moderação (entra direto ou aprovar antes).
- O texto do aceite do slide é editável, como os outros aceites.

## 4. Modelo de dados

- **Sem tabela nova.**
- **Configuração do jogo (`settings.photo`, JSON de configuração):** `frames` (lista de até 8: id, nome, imagem, formato), `allowEdit`, `editSeconds`, `slideshow` (ligado, segundos por foto, período, moderação) e `screenConsentText`. O `frameUrl` antigo é lido como a primeira moldura enquanto existir.
- **Duas colunas novas em `play_rounds`** (migration aditiva):
  - `screen_consent` (boolean, padrão false): o visitante aceitou aparecer no slide;
  - `screen_status` (texto, nulo): `PENDING`, `APPROVED` ou `HIDDEN`. Nulo para jogadas sem aceite.
- **Índice** `(game_id, screen_status, played_at)` para buscar as fotos do slide.
- Por que colunas e não JSON: o slide filtra e ordena por esses campos em toda troca de foto.

## 5. Segurança

- **Slide só com o aceite:** o servidor só devolve fotos com `screen_consent = true` e `screen_status = APPROVED`. Na moderação "entra direto", a foto já nasce `APPROVED`; em "aprovar antes", nasce `PENDING`.
- **Quem pede o slide:** só o aparelho vinculado ao jogo (o token do totem), como as outras rotas do totem. Fotos de outra empresa nunca aparecem, porque a busca filtra pelo jogo e o jogo pela empresa.
- **Nada pessoal no slide:** a resposta devolve só o endereço da foto e a data. Sem nome, telefone ou id do lead.
- **Tirar do slide e aprovar:**
  - no totem, só com a senha do admin (o mesmo desbloqueio da engrenagem);
  - no painel, só quem pode editar o jogo, conferindo se a jogada é da empresa ativa.
- **Edição:** feita toda no aparelho e enviada como uma imagem só. O servidor continua aceitando apenas JPEG de até 4 MB, uma foto por jogada.
- **Retenção:** as fotos seguem a regra de 90 dias da pasta `play-photos/` (spec 0206). O slide mostra só o período escolhido.
- **Conteúdo ofensivo:** a moderação (3.3) é a proteção. O padrão "entra direto" depende de o responsável tirar a foto do slide; a opção "aprovar antes" existe para eventos onde isso é um risco.

## 6. Requisitos

- **RF-1** O admin cadastra até 8 molduras por jogo, com nome, imagem e formato.
- **RF-2** O visitante escolhe a moldura no totem quando houver mais de uma do formato do jogo.
- **RF-3** O jogo antigo com uma moldura continua igual.
- **RF-4** O visitante pode pôr emojis, desenhar e escrever antes de salvar, com desfazer e pular.
- **RF-5** A moldura fica sempre por cima da edição.
- **RF-6** O cadastro tem o aceite separado do slide, desmarcado por padrão.
- **RF-7** Com o totem parado, aparece o slide só com fotos aprovadas, com aceite, do período escolhido, no máximo 30.
- **RF-8** O responsável tira uma foto do slide pela engrenagem ou pela aba Jogadas, sem apagar o download.
- **RF-9** Na moderação "aprovar antes", a foto só entra depois de aprovada.
- **RF-10** As 12 molduras prontas têm o logo Órbita Play e o texto orbitatec.com.br.

## 7. Critérios de aceite

- **CA-1** Jogo com 3 molduras em pé: o totem mostra as 3 para escolher; a foto final sai com a escolhida.
- **CA-2** Jogo antigo com `frameUrl` e sem `frames`: a foto sai com a moldura de sempre, sem a etapa de escolha.
- **CA-3** Edição com emoji, desenho e texto: a imagem enviada tem os três e a moldura por cima deles.
- **CA-4** "Pular" envia a foto sem edição; o tempo máximo salva o que já foi feito.
- **CA-5** Visitante sem o aceite do slide: a foto nunca aparece no slide, mesmo aprovada.
- **CA-6** Foto tirada do slide some do slide em até uma troca de foto e o link de download continua abrindo.
- **CA-7** Moderação "aprovar antes": a foto nova não aparece no slide até ser aprovada.
- **CA-8** Foto mais antiga que o período escolhido não aparece no slide.
- **CA-9** Pedido do slide com token de outro jogo ou sem token: recusado. A resposta não traz nome nem telefone.
- **CA-10** Tirar do slide sem a senha (totem) ou sem permissão de editar (painel): recusado.

## 8. Fora de escopo

- Filtros de cor, figurinhas animadas, GIF e vídeo.
- Moldura diferente por visitante salva para depois.
- Impressão da foto.
- Slide em outro aparelho (telão separado do totem).

## 9. Custo e riscos

- **Custo:** uma migration com duas colunas e um índice. Sem Inngest, sem cron, sem variável nova. O slide busca as fotos a cada troca de lote (uma consulta a cada ~2 min com o totem parado).
- **Risco:** conteúdo ofensivo no slide (ver 5). Mitigado pela moderação.
- **Risco:** desempenho da edição num totem Android simples. A edição usa um canvas só e limita a 30 emojis e textos por foto.
- **Risco:** foto de evento antigo no slide. Mitigado pelo período (padrão 24 h).

## 10. Ordem de entrega

1. Várias molduras e a escolha no totem.
2. Edição da foto.
3. Aceite do slide, migration e slide com moderação.
4. Molduras prontas (uma para aprovar, depois as outras).

## Changelog

- 2026-12-29 — criada a partir do pedido do Weydson: várias molduras, edição com emoji, desenho e texto, slide com o totem parado (com aceite) e molduras prontas com Órbita Play e orbitatec.com.br. Moderação padrão "entra direto" com "tirar do slide", e a opção "aprovar antes".
- 2026-12-29 — implementação: várias molduras (escolha no totem), edição (emojis, desenho, texto, desfazer, pular, tempo máximo), aceite do slide, slide com o totem parado, moderação na engrenagem e na aba Jogadas. Molduras prontas passam a ser **overlay transparente imersivo** (enfeites podem entrar sobre a foto, sem retângulo), a pedido do Weydson. Primeiras: "2027 Festa", "Feliz 2027 (branca)" e "Espaço". Migration `20261229180000_play_photo_screen_slideshow`.
- 2026-12-29 — molduras prontas: + Aniversário, Casamento, Balada neon, Carnaval, São João e Corporativo (overlay transparente, logo pequeno branco no canto e site do outro lado; fundo escuro discreto atrás deles quando o canto tem enfeite). No painel, "Usar as molduras da Órbita" virou a **galeria "Molduras prontas da Órbita"**: o admin põe ou tira cada uma (até 8 no jogo); "Adicionar moldura" segue para a arte do próprio cliente.
- 2026-12-29 — versões deitadas (16:9) dos 9 temas prontos. A galeria mostra as deitadas quando o formato da foto é horizontal.
- 2026-12-30 — revisão do PR #621: falha no envio mantém a foto editada e oferece "Enviar de novo"; o slide busca no ritmo da troca de fotos (CA-6); a moldura vertical "Órbita Play" apontava para um arquivo que não existe.
- 2026-12-30 — ajustes pedidos depois do teste no tablet: foto do slide e do telão bem maior; **animação de troca** escolhida no painel (aparecer suave, aproximar, deslizar, subir ou sem animação; `photo.transition`, padrão "aparecer suave"); na câmera, a prévia ocupa quase toda a área, a escolha de moldura fica **por cima da prévia** com setas para os lados, e um botão no canto **gira** entre foto em pé e deitada (usa as molduras do outro formato); na edição, nenhuma ferramenta vem marcada e "Pular/Salvar" ficam sempre à vista no celular.
- 2026-12-30 — celular virado pela pessoa: a câmera passa para deitada com a moldura horizontal (e volta ao virar de novo), só na hora de enquadrar e só em aparelho de toque; totem e tablet presos começam no formato do jogo. O botão de girar continua.
- 2026-12-30 — contagem antes da foto configurável: 3, 5 ou 10 segundos (`photo.countdownSeconds`, padrão 3), na aba Foto.
