---
id: 0210
titulo: Órbita Play — nenhum jogo perde o que o jogador fez (retomar e rever o resultado)
dominio: play
status: aprovada
peso: leve
autor: Weydson (pedido) · Claude (spec)
data: 2026-12-29
relacionadas: [0204, 0207, 0209]
---

# 0210 — Retomar qualquer jogo

## 1. Problema

Hoje só o quebra-cabeça salva o andamento (spec 0209). Nos outros jogos, se o jogador fecha o aparelho, perde a bateria ou a tela volta ao início, o que ele fez some:

- **Memória, Caça-palavras e Quiz**: os pares achados, as palavras achadas e as respostas se perdem, e ele começa do zero.
- **Roleta, Raspadinha, Baú e Plinko**: o prêmio já foi sorteado e gravado, mas, se a tela fecha antes de ele ver, ao voltar ele recebe "Você já participou" e nunca vê o que ganhou nem o código do prêmio.

Pedido: nenhum jogo deve perder o que o jogador estava fazendo quando ele entra de novo.

## 2. O que já existe e será reaproveitado

- **Coluna de progresso da jogada** (`puzzle_progress` e `puzzle_saved_at`, spec 0209). No Prisma, o campo passa a se chamar `gameProgress`/`gameProgressSavedAt`, mantendo o mesmo nome no banco (`@map`). **Sem migration.**
- **Retomada pelo telefone**: a mesma regra do quebra-cabeça (spec 0209 e PR #621). No totem, o mesmo telefone retoma. No link online, o mesmo navegador retoma, e em outro celular só com a confirmação por WhatsApp.
- **Rotas de salvar** `totem.savePuzzle` e `online.savePuzzle`: viram `saveProgress`, com as mesmas regras (até 200 KB, uma gravação a cada 2 s, só a jogada em andamento e só de quem a abriu).
- **Bingo e Adedonha**: já recarregam a partida ao reconectar (spec 0205). Ficam como estão.

## 3. Proposta

### 3.1 Jogos com andamento: salvar e retomar

O jogo salva **3 segundos depois da última ação** e sempre que o jogador sai da tela, como o quebra-cabeça. Ao voltar, aparece "Continuando de onde você parou".

| Jogo | O que é salvo | Como volta |
|---|---|---|
| Memória | ordem das cartas, pares achados, jogadas e tempo | mesmas cartas no mesmo lugar, pares já virados |
| Caça-palavras | a grade sorteada e as palavras achadas | mesma grade, palavras marcadas |
| Quiz | as respostas já dadas e em qual pergunta parou | continua na pergunta seguinte à última respondida |

**Quiz, regra contra trapaça:** a pergunta que estava na tela quando o jogador saiu **conta como não respondida**. Assim, sair e voltar não dá mais tempo para procurar a resposta. As respostas continuam conferidas só no servidor, e o gabarito nunca vai para o aparelho.

### 3.2 Jogos de um toque: rever o resultado

Roleta, Raspadinha, Baú e Plinko não têm andamento: o sorteio acontece no servidor no momento do toque. O que muda é a volta:

- Se a jogada já foi sorteada, ao entrar de novo o jogador **vê o mesmo resultado e o código do prêmio**, em vez de "Você já participou".
- Não há novo sorteio, e o estoque não muda.

**Por segurança, rever o resultado tem limites**, porque o código do prêmio funciona como vale (seção 4):

- **Totem**: até **30 minutos** depois do sorteio. Cobre a tela que fechou sem querer, mas impede que alguém digite o telefone de outra pessoa no dia seguinte para retirar o prêmio dela.
- **Link online**: no mesmo navegador, sempre. Em outro celular, só com a confirmação por WhatsApp.
- Passado o limite, volta a mensagem "Você já participou".

### 3.3 Quebra-cabeça

Continua como na spec 0209. Ganha também o "rever o resultado" da seção 3.2 depois do sorteio.

## 4. Segurança

- **Ninguém retoma a jogada de outra pessoa só sabendo o telefone**: no link online, retomar ou rever em outro celular exige o código do WhatsApp. No totem, rever o prêmio vale só por 30 minutos.
- **O progresso salvo não dá prêmio**: no Memória, no Caça-palavras e no Quiz, o sorteio continua dependendo das mesmas conferências de hoje. Progresso salvo não substitui a conferência do servidor. O Quiz soma os pontos só pelas respostas conferidas no servidor.
- **Escopo**: salvar e ler o progresso exige o aparelho vinculado (totem) ou o segredo da jogada (online), sempre conferidos contra o jogo e a empresa da jogada.
- **Dado pessoal**: o progresso não guarda nome, telefone nem resposta digitada de outra pessoa. É só o estado do jogo.

## 5. Regras da Meta

Não envia mensagem nova. O código de confirmação usa o fluxo da spec 0207, sem mudança.

## 6. Requisitos

- **RF-1** Memória, Caça-palavras e Quiz salvam o andamento 3 s após a última ação e ao sair da tela.
- **RF-2** O mesmo telefone retoma o andamento, com as regras de canal da spec 0209 (totem; online no mesmo navegador ou com o código do WhatsApp).
- **RF-3** No Quiz, a pergunta aberta ao sair conta como não respondida.
- **RF-4** Nos jogos de um toque e no quebra-cabeça, jogada já sorteada mostra de novo o resultado e o código, com o limite de 30 minutos no totem.
- **RF-5** O campo de progresso é renomeado no Prisma sem mudar o banco. As rotas de salvar servem a todos os jogos.

## 7. Critérios de aceite

- **CA-1** Memória com 3 pares achados: fecha a aba, cadastra de novo com o mesmo telefone e vê as mesmas cartas, com os 3 pares virados.
- **CA-2** Caça-palavras com 2 palavras achadas volta com a mesma grade e as 2 palavras marcadas.
- **CA-3** Quiz respondido até a pergunta 2, saindo na 3: volta na 4, e a 3 conta como errada.
- **CA-4** Roleta sorteada e aba fechada: o mesmo telefone, em 10 min no totem, vê o mesmo prêmio e código. Com 40 min, vê "Você já participou". O estoque não muda.
- **CA-5** Link online sem confirmação, em outro celular com o mesmo telefone: não retoma nem mostra o resultado.
- **CA-6** Salvar progresso de jogada de outra empresa, ou sem aparelho e sem segredo: recusado.

## 8. Fora de escopo

- Bingo e Adedonha (já recarregam).
- Foto Totem: a foto é enviada na hora. Se a tela fecha depois, o QR fica na página da foto (spec 0206).
- Retomar no totem uma jogada começada no link online, e vice-versa.

## 9. Custo e riscos

- **Banco**: sem migration e sem tabela nova. O campo existente ganha nome genérico no Prisma.
- **Inngest**: nenhum. **Variável nova**: nenhuma.
- **Volume**: a mesma gravação com espera de 3 s já usada no quebra-cabeça. Quiz e Caça-palavras geram poucos salvamentos por jogada.
- **Risco**: a regra do Quiz ("saiu, conta como não respondida") pode frustrar quem perdeu a conexão sem querer. É o preço para não abrir uma brecha de trapaça.

## Changelog

- 2026-12-29 — criada a pedido do Weydson ("nenhum jogo o jogador deve perder o que estava fazendo após entrar novamente").
- 2026-12-29 — implementação. Diferenças do texto acima: (1) o campo no Prisma e as rotas de salvar mantêm os nomes do quebra-cabeça (`puzzleProgress`, `savePuzzle`, `loadPuzzle`), agora aceitando todos os jogos com andamento — assim um celular com a página aberta durante o deploy continua salvando (RF-5 sem renomear); (2) no link online, a jogada de todos os jogos fica guardada no navegador (`localStorage`), não só a do quebra-cabeça; (3) rever o resultado só acontece quando a pessoa não pode jogar de novo (limite de jogadas atingido); com "sem limite", ela simplesmente joga outra vez; (4) salvar andamento no online passa a exigir o código do WhatsApp quando ele está ligado. Testes no banco de desenvolvimento: CA-1 a CA-5 por script e CA-1 também na tela (memória retomada com as mesmas cartas e 2 pares).
- 2026-12-30 — revisão do PR #621: no link online com código, quem digita o telefone de alguém que já confirmou não tira mais a partida dele. O pedido fica guardado (`PlayRound.claimTokenHash`) e só vira dono depois do código; antes disso não recebe andamento nem resultado. A tela ganhou "Jogar com outro telefone", e o totem mostra o código do prêmio que saiu pelo link. Conferência: `scripts/play-online-claim-check.ts`.
- 2026-12-30 — revisão automática do PR #623: o andamento sai um envio por vez, sempre o mais novo (`lib/ordered-saver.ts`). Antes, um envio lento, ou repetido depois de falhar, podia gravar por cima do seguinte. Conferência: `scripts/play-ordered-save-check.ts`.
