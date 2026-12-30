---
id: 0205
titulo: Órbita Play, fase 4 — Bingo interativo e Adedonha (partida ao vivo com celular)
dominio: play
status: aprovada
autor: Weydson (com Claude)
criada: 2026-12-27
atualizada: 2026-12-27
branch: feature/W-ponto-escala-de-trabalho-20261226
pr:
peso: completa
---

# 0205 — Órbita Play: Bingo interativo e Adedonha

## 1. Contexto

Os 8 jogos da fase 1 a 3 ([0204](0204-orbita-play-fase-1.md)) são de **uma pessoa por vez** no totem. Bingo e Adedonha são de **várias pessoas ao mesmo tempo**: um telão comanda a partida e cada pessoa joga no próprio celular. Em evento de loja, feira ou confraternização, isso junta dezenas de leads numa partida só.

O que já existe e é reaproveitado:

- **Jogo, prêmios com estoque, sorteio atômico e aviso ao ganhar** (`PlayGame`, `PlayPrize`, `drawPrizeForRound`, WhatsApp/e-mail da 0204).
- **Cadastro rápido** com LGPD e lead no funil (`QuickRegistration`, `registerTotemRound`).
- **Jogada** (`PlayRound`): cada jogador da partida é uma jogada, com lead, aceite e pontos (`score`).
- **Telão** com ranking (`/totem/[gameId]/telao`) e **senha do admin** (PIN com trava).
- **Tempo real** pela porta `RealtimePublisher` (Pusher) em `src/lib/realtime/`.
- **Visual da marca** (`GameStage`, Kit da Marca) e **galeria com capa** (capas novas de espaço para os dois jogos).

## 2. Problema

Sem partida ao vivo, não dá para:

1. Juntar vários jogadores numa mesma rodada, cada um no seu celular.
2. Mostrar no telão, ao mesmo tempo para todos, o número sorteado ou a letra da rodada.
3. Conferir quem ganhou de verdade (cartela de bingo, pontos da Adedonha) sem depender da palavra do jogador.

## 3. Proposta

### 3.1 Como uma partida funciona

1. No painel, o admin abre o jogo (Bingo ou Adedonha) e toca em **"Abrir partida"**. Abre a tela do **telão** com um **QR Code** e um código curto da sala (ex.: `K7P2`).
2. Cada pessoa lê o QR no celular, faz o **cadastro rápido** (nome, telefone com máscara, LGPD) e entra na sala. O lead cai no funil, como nos outros jogos. O telão mostra quantos entraram.
3. O admin (no telão, com a senha) toca em **"Começar"**. Daqui em diante ninguém novo entra (configurável: "aceitar quem chegar atrasado").
4. Durante a partida, o telão e os celulares se atualizam ao vivo. Se o celular perder a conexão, ao voltar ele **recarrega o estado inteiro** da partida (números sorteados, rodada atual), sem perder nada.
5. No fim, o telão mostra o vencedor (ou o ranking) e o prêmio sai do estoque com o mesmo sorteio atômico da 0204.

### 3.2 Bingo interativo

- **Cartela 5×5** gerada no servidor para cada jogador (B 1–15, I 16–30, N 31–45 com o centro livre, G 46–60, O 61–75). Fica guardada na jogada; o celular só mostra.
- **Sortear**: o admin toca no telão; o servidor escolhe um número que ainda não saiu, grava na partida e avisa todos. O telão mostra o número grande e o painel dos já sorteados.
- **Marcação**: o admin escolhe no jogo — **automática** (o número já aparece marcado) ou **manual** (a pessoa toca para marcar; marcar número que não saiu não vale).
- **Regra para ganhar** (configurável): **linha** (horizontal, vertical ou diagonal), **quatro cantos** ou **cartela cheia**.
- **"BINGO!"**: o jogador toca; o servidor confere a cartela contra os números sorteados. Valeu: a partida pausa, o telão mostra o nome abreviado do vencedor e o prêmio é sorteado do estoque (só prêmios de verdade). Não valeu: o celular mostra "Ainda não deu bingo" e a partida segue.
- **Mais de um prêmio**: o admin pode continuar a partida depois do primeiro bingo, valendo para o próximo (ex.: linha, depois cartela cheia).

### 3.3 Adedonha

Jogo do mesmo gênero do "Stop", com nome, visual e regras próprias do Órbita.

- **Categorias** configuradas no painel (padrão: Nome, Cidade, Fruta, Animal, Marca, Objeto). De 3 a 8.
- **Rodada**: o admin toca em "Sortear letra". O telão mostra a letra; cada celular mostra um campo por categoria e um cronômetro (padrão 60 s, configurável).
- **"Stop!"**: o primeiro que preencher tudo pode apertar; a rodada fecha para todos (ou fecha quando o tempo acaba). As respostas são enviadas ao servidor no fechamento.
- **Pontos por categoria** (calculados no servidor):
  - vazia ou não começa com a letra: **0**;
  - resposta só daquela pessoa: **10**;
  - resposta repetida por outro jogador: **5**.
  - A comparação ignora maiúsculas, acentos e espaços nas pontas ("São Paulo" = "sao paulo").
- **Juiz humano**: antes de confirmar os pontos da rodada, o admin vê no telão as respostas agrupadas por categoria e pode **anular** uma (vira 0). O sistema não sabe se "Xique-Xique" é cidade; o admin sabe.
- **Fim**: depois do número de rodadas configurado (padrão 5), o telão mostra o **ranking**. O 1º colocado leva o prêmio (ou os N primeiros, conforme o número de prêmios configurado). Empate: quem fez os pontos em menos tempo somado.
- **Letras difíceis** (K, W, X, Y, Z) ficam fora do sorteio por padrão; o admin pode incluí-las.

### 3.4 Telas

| Tela | Onde | O que mostra |
|---|---|---|
| Painel do jogo | `/play/[id]` | aba "Partida": regras do jogo (marcação, regra do bingo / categorias, tempo, rodadas, letras) e botão "Abrir partida" |
| Telão | `/totem/[gameId]/ao-vivo?t=` | QR + código da sala, jogadores que entraram, número/letra atual, histórico, ranking; controles do admin atrás da senha |
| Celular do jogador | `/jogar/[codigo]` | cadastro rápido → sala de espera → cartela ou campos da rodada → resultado |

## 4. Modelo de dados

**Uma tabela nova**, `PlayLiveSession` (partida ao vivo). Não pode ser coluna do `PlayGame` porque o mesmo jogo terá várias partidas, cada uma com começo, meio e fim.

| Campo | Tipo | Por quê |
|---|---|---|
| `id` | String cuid | |
| `gameId` / `organizationId` | String | escopo da empresa (consultas sempre filtram por `organizationId`) |
| `code` | String, único entre partidas abertas | código curto da sala no QR (4 caracteres, sem 0/O/1/I) |
| `status` | enum `PlayLiveStatus` (`LOBBY`, `RUNNING`, `PAUSED`, `FINISHED`) | estado da partida |
| `drawnNumbers` | `Int[]` | Bingo: números já sorteados, na ordem |
| `currentLetter` | `String?` | Adedonha: letra da rodada atual |
| `roundNumber` | `Int` | Adedonha: rodada atual |
| `roundEndsAt` | `DateTime?` | fim do cronômetro da rodada |
| `startedAt` / `finishedAt` / `createdAt` | DateTime | |

Índices: `(organizationId, gameId, createdAt)` e `code` único **parcial** (só partidas não finalizadas), para o código poder voltar a ser usado depois.

**`PlayRound` ganha** `liveSessionId String?` (FK, `onDelete: Cascade`) com índice `(liveSessionId, score)`. Cada jogador da partida é uma jogada.

**Dados por jogador** (cartela do bingo, respostas da Adedonha por rodada) ficam num campo `liveData Json?` da jogada. É dado opaco: o servidor lê para conferir o bingo e somar os pontos da partida, mas nunca filtra nem ordena por ele. O que precisa de ranking (`score`, `durationMs`) já é coluna.

**Configuração da partida** (marcação, regra do bingo, categorias, tempo, rodadas, letras) vai no `settings` do jogo, como o Quiz, validada por Zod (`playBingoSettingsSchema`, `playWordGameSettingsSchema`).

**Volume e retenção**: uma partida por evento, dezenas a poucas centenas de jogadores. Partida apagada junto com o jogo (`onDelete: Cascade`). Partida em `LOBBY` ou `RUNNING` parada há mais de 12 h é dada como encerrada na próxima leitura (sem cron).

**Enum `PlayGameType`** ganha `BINGO` e `WORD_GAME`.

## 5. Tempo real

- Canal **público** `play-live-<sessionId>` (o jogador não tem login, então não pode ser canal privado). Só leva dado que pode ser público: status, número sorteado, letra, fim da rodada, contagem de jogadores e o nome **abreviado** do vencedor (LGPD, igual ao telão do Quiz). Nunca telefone, e-mail ou resposta de outro jogador.
- O id da partida é um cuid (difícil de adivinhar); conhecer o canal só permite **ver** o que o telão já mostra.
- **Fonte da verdade é o banco.** O evento só avisa "mudou"; telão e celular buscam o estado pela rota (`getLiveState`). Se o Pusher falhar, o celular também consulta a cada 4 s enquanto a partida está aberta, então nada trava.

## 6. Segurança

- **Comandos do admin** (começar, sortear, sortear letra, anular resposta, confirmar rodada, encerrar) exigem o **aparelho vinculado** ao jogo (token do totem, como na 0204) **e** a senha do admin desbloqueada na sessão do telão. Pelo painel, exigem permissão de editar o Órbita Play.
- **Jogador** só age na própria jogada: ao entrar recebe um token de jogador (aleatório, guardado no celular); toda ação ("BINGO!", enviar respostas) leva esse token. Não dá para mandar resposta em nome de outro.
- **Bingo é conferido no servidor**: o jogador só diz "acho que ganhei". A cartela é a do banco, não a que o celular mandou.
- **Pontos da Adedonha** calculados no servidor, com todas as respostas da rodada.
- **Repetição**: "BINGO!" duas vezes ou duas pessoas ao mesmo tempo não geram dois prêmios — a confirmação do vencedor e o sorteio do prêmio correm numa transação que trava a partida (`SELECT ... FOR UPDATE` na linha da partida). O prêmio continua idempotente por jogada (0204).
- **Abuso**: limite de entrada por telefone (o `playLimit` do jogo vale por partida); limite de 1 "BINGO!" falso a cada 5 s por jogador.
- **Escopo**: toda leitura e escrita filtra por `organizationId` do jogo.

## 7. Regras da Meta

O aviso ao ganhar usa o mesmo envio da 0204 (só com o aceite "aceito receber o aviso" marcado; número da empresa; texto fixo do prêmio). Nada de mensagem em massa para quem participou e não ganhou.

## 8. Requisitos

- **RF-1** Tipos `BINGO` e `WORD_GAME` na galeria, com capa e título padrão.
- **RF-2** Aba "Partida" no painel com as regras de cada jogo.
- **RF-3** Abrir partida gera código da sala e QR; o telão mostra quem entrou.
- **RF-4** Entrada pelo celular com cadastro rápido e LGPD; lead no funil.
- **RF-5** Começar, pausar e encerrar a partida pelo telão, com a senha.
- **RF-6** Bingo: cartela gerada no servidor, sorteio sem repetir, marcação automática ou manual.
- **RF-7** Bingo: "BINGO!" conferido no servidor pela regra configurada; vencedor e prêmio no telão.
- **RF-8** Adedonha: letra sorteada, cronômetro, "Stop!" fecha para todos.
- **RF-9** Adedonha: pontos 10/5/0 no servidor; admin anula respostas antes de confirmar.
- **RF-10** Ranking ao vivo no telão; prêmio para o 1º (ou N primeiros).
- **RF-11** Celular que reconecta recupera o estado inteiro.
- **RF-12** Guia do Astro "Fazer uma partida de Bingo/Adedonha".

## 9. Critérios de aceite

- **CA-1** Dois celulares entram na mesma sala pelo QR e aparecem no telão.
- **CA-2** Sortear 75 vezes nunca repete número; a 76ª diz que acabaram.
- **CA-3** "BINGO!" com cartela que não fecha a regra é recusado; com cartela que fecha, vale e o prêmio sai do estoque uma vez só.
- **CA-4** Dois "BINGO!" válidos no mesmo instante: só um vence aquele prêmio.
- **CA-5** Na marcação manual, marcar número não sorteado não conta para o bingo.
- **CA-6** Adedonha: resposta única vale 10, repetida 5, letra errada ou vazia 0; acentos e maiúsculas não diferenciam.
- **CA-7** Resposta anulada pelo admin vira 0 e o ranking se ajusta.
- **CA-8** "Stop!" de um jogador fecha a rodada nos outros celulares.
- **CA-9** Celular que fica offline durante 3 sorteios, ao voltar, mostra os 3 números marcados.
- **CA-10** Sem o token do jogador, não dá para enviar resposta nem pedir bingo; sem o aparelho vinculado e a senha, não dá para sortear.
- **CA-11** O canal público não traz telefone, e-mail nem resposta de outro jogador.

## 10. Fora de escopo

- Bingo com cartelas impressas (papel) conferidas pelo celular do admin.
- Vídeo ou áudio do apresentador.
- Juiz automático de "é cidade de verdade?" (dicionário/IA) na Adedonha — pode vir depois.
- Partidas entre lojas diferentes ao mesmo tempo.

## 11. Custo e riscos

- **Custo**: 1 tabela (`play_live_sessions`), 2 colunas em `play_rounds`, 2 valores de enum. Uma migration só de acréscimo. Sem Inngest, sem cron, sem variável nova (Pusher já configurado).
- **Risco 1 — internet do evento**: celular com sinal ruim perde avisos. Mitigação: estado inteiro na reconexão e consulta a cada 4 s.
- **Risco 2 — muitos jogadores**: 300 celulares consultando a cada 4 s = 75 consultas/s por alguns minutos. A rota de estado é leve (uma linha da partida + a jogada do jogador). Se passar disso, aumenta o intervalo.
- **Risco 3 — Adedonha tem juiz humano**: sem o admin anulando, respostas inventadas pontuam. Está dito na tela de confirmação da rodada.

## 12. Ordem de entrega

1. Migration, partida ao vivo, entrada pelo QR, telão com sala de espera (RF-1 a RF-5, RF-11).
2. Bingo completo (RF-6, RF-7, RF-10).
3. Adedonha completa (RF-8, RF-9, RF-10).
4. Capas, guia do Astro, conferência dos CAs.

## Changelog

- 2026-12-27 — criada a pedido do Weydson (fase 4 da 0204).
- 2026-12-28 — aprovada e implementada. Divergências do texto original:
  - **Telão** é o próprio link do totem (`/totem/[gameId]?t=`): para Bingo e Adedonha ele abre o telão da partida, e o "Abrir partida" fica na engrenagem do telão (com a senha), não no painel. Assim reaproveita o aparelho vinculado da 0204 sem link novo. A aba "Partida" do painel tem as regras e o passo a passo.
  - **Celular**: `/jogar/[codigo]` e `/jogar` (digitar o código). Bingo e Adedonha usam o cadastro rápido; jogo sem funil configurado (ou em modo formulário) pede só o nome, sem lead.
  - **Token do jogador** é uma assinatura HMAC da jogada (sem coluna nova). A senha do admin no telão vale 6 h nas partidas ao vivo (15 min nos outros jogos).
  - **Colunas a mais** na `PlayLiveSession`: `usedLetters` (letra não repete), `roundStartedAt` (tempo de resposta para o desempate) e `roundClosedAt` (rodada em conferência), além de `updatedAt` (partida parada há 12 h).
  - **Adedonha**: o celular salva as respostas enquanto a pessoa digita; depois do "Stop!" ainda aceita por 5 s (o que estava digitado nos outros celulares) e só então o admin confirma os pontos.
  - **Vencedor sem estoque**: fica registrado como vencedor, sem prêmio.
  - **Adedonha encerrada antes da última rodada** (botão "Encerrar"): os primeiros do ranking levam o prêmio mesmo assim, se ao menos uma rodada foi confirmada.
  - **Teste na porta 3000 (28/12)**: CA-1, CA-2, CA-3, CA-4 (dois BINGO! válidos ao mesmo tempo: um vence, o outro recebe "partida pausada"), CA-6, CA-7, CA-8 e CA-10 conferidos com telão + celular + chamadas diretas.
  - **Conferência**: `scripts/play-live-qa-check.ts` cobre CA-2, CA-3, CA-5, CA-6 e CA-7 (funções puras). CA-1, CA-4 e CA-8 a CA-11 dependem do banco e do tempo real.
- 2026-12-29 — correções da revisão da PR 619: marcar número, gritar BINGO!, salvar, anular e confirmar respostas travam a linha da rodada antes de ler (`lockPlayRound`), para dois pedidos ao mesmo tempo não apagarem um ao outro.
- 2026-12-29 — pedidos do Weydson: (1) "Conferir com o Astro" na revisão do telão, por categoria (só o responsável, com a senha): a letra é conferida no código e a IA da plataforma diz se a resposta existe e é da categoria; 1 Star por categoria conferida (ação `play_word_check`, recurso `play.word_check`); o Astro só sugere, quem anula é o responsável. (2) Celular rola até o último campo no iPhone (a tela do jogador cresce com o conteúdo, sem `container-type:size`). (3) Percentual de respostas preenchidas de todos os jogadores, no celular e no telão. (4) Ranking geral do jogo (todas as partidas): soma por telefone; sem telefone, pelo nome completo. Nome abreviado, sem telefone.
- 2026-12-29 — saída da tela na rodada (pedido do Weydson): o celular percebe quando o jogador troca de app ou aba (acima de 3 s) e avisa; o telão mostra "saiu N× · Xs" na conferência. Regra por jogo (`wordGame.leavePolicy`): "só avisar" (padrão) ou "zerar a rodada". Não percebe pesquisa em outro aparelho. Guardado nos dados da jogada (`liveData`), sem migration.
- 2026-12-30 — revisão do PR #621: "Conferir com o Astro" só cobra Stars depois que a IA responde (antes, cobrava mesmo com erro).
