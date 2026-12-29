---
id: 0209
titulo: Órbita Play — Quebra-cabeça de verdade (peças com encaixe, mesa livre e progresso salvo)
dominio: play
status: aprovada
peso: completa
autor: Weydson (pedido) · Claude (spec)
data: 2026-12-28
relacionadas: [0204, 0207]
---

# 0209 — Quebra-cabeça de verdade

## 1. Problema

O Quebra-cabeça de hoje só troca peças quadradas de lugar numa grade de 3×3 ou 4×4. O Weydson quer um quebra-cabeça parecido com o de papel. Qualquer foto vira quebra-cabeça, com peças de encaixe (orelha e buraco), na quantidade escolhida: 9 a 2000 peças. As peças ficam espalhadas numa mesa, se arrastam e giram, e se grudam ao encaixar. O jogador pode parar e continuar depois.

## 2. O que já existe e será reaproveitado

- **Tipo `PUZZLE` e imagem do jogo:** `PlayGame.type = PUZZLE` e `settings.puzzleImageUrl` (spec 0204), já com envio de imagem pelo painel.
- **Jogada (`PlayRound`), sorteio e cadastro:** o mesmo fluxo de hoje. O sorteio (`drawPrizeForRound`) acontece quando o quebra-cabeça é terminado.
- **Totem, aparelho, link online e segredo da jogada:** specs 0204, 0207 e 0208. O segredo da jogada online já existe e prova quem é o dono da jogada.
- **Visual, fundo e prévia do totem:** a mesa usa o fundo e as cores do jogo.

## 3. Proposta

### 3.1 Peças com encaixe
- **Grade:** a foto é dividida em linhas e colunas que seguem o formato dela, e o número real de peças fica o mais perto possível do escolhido. Exemplo: 1000 peças numa foto deitada viram 40×25. O painel mostra o número real ("≈ 1000 · 40×25").
- **Encaixes:** cada borda interna recebe uma orelha para dentro ou para fora, sorteada uma vez a partir de uma semente. A peça vizinha recebe o buraco com o mesmo desenho. As bordas da foto ficam retas.
- **Corte:** cada peça é a própria foto recortada pelo contorno (orelhas incluídas). O desenho das peças não é ilustração feita à mão: é um corte geométrico da imagem enviada.
- **Mesma montagem para todos:** a semente fica salva na jogada. Quem continua depois vê as mesmas peças.

### 3.2 Quantidades
Opções no painel: **9, 18, 50, 100, 250, 500, 1000 e 2000**.
- **No totem: até 250.** Numa tela de totem, 2000 peças teriam cerca de 1 cm, pequenas demais para o dedo.
- **500 a 2000: só no link online e no computador,** com zoom.
- Se o jogo estiver com mais de 250 peças, o totem usa 250 e o painel avisa.

### 3.3 Mesa e área de montagem
- **Peças espalhadas** em volta da área de montagem, sem sobrepor a área.
- **Arrastar:** uma peça, ou o grupo grudado a ela, vai para qualquer lugar da mesa.
- **Girar de 90 em 90 graus** com um botão "Girar" quando há seleção, ou com dois toques rápidos na peça. O giro pode ser desligado em cada jogo (padrão: ligado). Com o giro desligado, todas as peças começam na posição certa.
- **Ímã:**
  - quando uma peça ou grupo fica perto da vizinha certa, com o mesmo giro, os dois se grudam e viram um grupo;
  - quando a peça chega perto do **seu lugar certo** na área de montagem, ela vai para o lugar e fica **fixa**.
- **Revelar:** um botão que liga e desliga a foto inteira, clarinha, por baixo da área de montagem. O jogo pode tirar esse botão.
- **Fim:** todas as peças fixas no lugar certo. Então vem o sorteio do prêmio, como hoje.

### 3.4 Gestos — o que nunca pode atrapalhar
| Gesto | O que faz |
|---|---|
| Toque numa peça solta | Seleciona a peça e as grudadas nela |
| Toque longo (0,6 s) num espaço vazio | Seleciona todas as peças soltas da mesa |
| Arrastar com um dedo começando num espaço vazio | Desenha um retângulo e seleciona as peças soltas dentro dele |
| Arrastar com um dedo começando numa peça | Move a seleção (ou a peça e o grupo dela) |
| Dois dedos (pinça e arrastar) | Zoom e movimento da mesa; nunca move peça |

Regras de proteção:
- **Peça fixa no lugar certo é intocável:** não é selecionada, não é arrastada, não entra no retângulo nem no "selecionar todas". O toque nela conta como espaço vazio.
- **O retângulo só começa em espaço vazio** e só pega peças soltas. Começar o arrasto em cima da área de montagem já completa também é espaço vazio.
- **Pinça cancela o arrasto:** se um segundo dedo encosta durante um arrasto, a peça volta ao ponto de partida daquele arrasto e vale só o zoom. Nenhuma peça se move com dois dedos.
- **Zoom** entre 1× e 6×, sempre mantendo a área de montagem alcançável. Botão "Ver tudo" volta para 1×.
- **No computador:** a roda do mouse dá zoom e o botão direito (ou espaço + arrastar) move a mesa.

### 3.5 Continuar depois
- **O que é salvo:** posição, giro e grupo de cada peça, as peças fixas, o zoom e o tempo de jogo.
- **Quando salva:** 3 segundos depois que o jogador para de mexer, e sempre que ele sai da tela ou fecha o app. Mexidas seguidas viram um salvamento só.
- **Como retomar:**
  - **online:** o mesmo navegador retoma sozinho; em outro aparelho, o mesmo telefone com o código de confirmação (spec 0207) retoma;
  - **totem:** quem se cadastrar de novo com o mesmo telefone continua a montagem, em qualquer dia.
- **Tempo máximo opcional no totem**, para a fila andar. Ao acabar o tempo, o progresso fica salvo e a tela volta ao início.

### 3.6 Desempenho
- As peças são desenhadas num **canvas**: cada peça é recortada uma vez numa imagem própria e depois só é desenhada na posição dela. Isso aguenta 2000 peças.
- A foto é reduzida no servidor ao tamanho certo para a quantidade (no máximo 4096 px no lado maior).
- **Meta:** 30 quadros por segundo ao arrastar 250 peças num totem Android simples, e 2000 peças num computador.

## 4. Modelo de dados
- **Sem tabela nova.**
- **`PlayRound.puzzleProgress Json?`:** estado salvo da montagem (semente, grade, posição, giro, grupo e fixação das peças, zoom, tempo). É um estado opaco do jogo: não é filtrado nem somado no banco, só lido e gravado inteiro. Por isso `Json` é aceitável aqui. Tamanho esperado: cerca de 60 KB com 2000 peças.
- **`PlayRound.puzzleSavedAt DateTime?`:** para descartar jogadas pendentes vencidas e evitar gravar estado velho por cima de um novo.
- **Configuração (`settings`, sem migration):**
  - `puzzlePieces` (9 | 18 | 50 | 100 | 250 | 500 | 1000 | 2000; padrão 50) substitui `puzzleGrid`. Jogos antigos com `puzzleGrid` 3 viram 9 e com 4 viram 18;
  - `puzzleRotation` (padrão ligado);
  - `puzzleReveal` (padrão ligado);
  - `puzzleTimeLimitMinutes` (opcional).
- **Migration pequena e só aditiva:** as duas colunas na jogada.

## 5. Segurança
- **Salvar e retomar** exigem o mesmo dono da jogada: o aparelho vinculado no totem ou o segredo da jogada no online. Um id sozinho não lê nem grava progresso de outra pessoa.
- **Fim conferido no servidor:** o servidor só sorteia o prêmio se o progresso salvo tiver todas as peças fixas e se o tempo de jogo for possível. Exemplo: 1000 peças em 20 segundos é recusado. Isso impede pular direto para o prêmio chamando o sistema de fora.
- **Limite de salvamento:** no máximo 1 a cada 2 segundos por jogada e 200 KB por salvamento. Isso evita encher o banco.
- **Imagem pública:** a foto do quebra-cabeça é a imagem do jogo, que já é pública no totem. Nenhum dado de jogador vai para o progresso.

## 6. Regras da Meta
Não se aplica: o quebra-cabeça não envia mensagem. O código de confirmação para retomar em outro aparelho é o da spec 0207, com as regras dela.

## 7. Requisitos
- **RF-1** Cortar a foto em peças com encaixe, com grade próxima da quantidade escolhida e bordas retas.
- **RF-2** Quantidades 9, 18, 50, 100, 250, 500, 1000 e 2000, com o número real mostrado no painel; no totem, até 250.
- **RF-3** Mesa livre: arrastar, girar de 90 em 90 graus (opcional) e ímã entre vizinhas e no lugar certo.
- **RF-4** Gestos da tabela 3.4 com as regras de proteção.
- **RF-5** Botão Revelar (opcional).
- **RF-6** Salvar progresso com espera de 3 segundos e ao sair; retomar no online e no totem.
- **RF-7** Fim e sorteio conferidos no servidor.
- **RF-8** Jogos antigos de 3×3 e 4×4 continuam abrindo, convertidos para 9 e 18 peças.

## 8. Critérios de aceite
- **CA-1** Com 9, 100 e 1000 peças, todo par de vizinhas encaixa sem fresta nem sobra, e as bordas da foto são retas.
- **CA-2** Uma peça fixa no lugar certo não se move ao arrastar em cima dela, ao desenhar um retângulo que a cubra nem com "selecionar todas".
- **CA-3** Encostar um segundo dedo durante um arrasto devolve a peça ao ponto de partida e só dá zoom.
- **CA-4** Fechar o navegador no meio da montagem e reabrir mostra as peças onde estavam, com a mesma forma.
- **CA-5** Pedir o prêmio pelo sistema sem ter terminado, ou em tempo impossível, é recusado.
- **CA-6** Um jogo antigo com grade 4×4 abre com 18 peças sem erro.
- **CA-7** Num totem com jogo de 1000 peças, o jogo abre com 250, e o painel avisa.

## 9. Fora de escopo
- Peças em formatos diferentes do encaixe clássico (ex.: formas livres, peças de contorno temático).
- Montagem em dupla ou multijogador ao mesmo tempo.
- Ranking de tempo do quebra-cabeça (pode reaproveitar o do Quiz depois).
- Desfazer e refazer movimentos.

## 10. Custo e riscos
- **Custo:** duas colunas e uma migration aditiva; sem Inngest, sem cron, sem variável nova. O componente do jogo é reescrito, e o de hoje (107 linhas) é apagado.
- **Risco principal: desempenho** num totem fraco. Mitigação: canvas, limite de 250 no totem e foto reduzida no servidor. Se a meta de 30 quadros não for alcançada, o limite do totem baixa para 100.
- **Risco: volume de gravações.** Mitigação: espera de 3 segundos, limite de frequência e de tamanho.
- **Risco: gestos em tela de toque barata** (toque fantasma, pinça mal reconhecida). Mitigação: as regras de proteção da seção 3.4 e teste num totem real antes de liberar.

## 11. Ordem de entrega
1. Corte das peças (semente, grade e contorno) com script de conferência para o CA-1.
2. Mesa em canvas: arrastar, ímã, fixar no lugar, gestos e zoom.
3. Girar, Revelar e painel (quantidade, giro, revelar, tempo máximo).
4. Salvar e retomar (colunas novas), fim conferido no servidor.
5. Teste no totem real e ajuste do limite de peças.

## Changelog
- 2026-12-28 — criada a pedido do Weydson. Ajustes dele antes da escrita: o arrasto não pode mexer nas peças já colocadas no lugar certo, e o zoom de pinça não pode atrapalhar.
- 2026-12-28 — implementação, com três diferenças em relação ao texto acima: (1) a foto é reduzida no navegador (até 2048 px no totem e 4096 px no online), não no servidor, porque assim não precisa de rota nem de armazenamento novo; (2) no totem, o mesmo telefone no mesmo dia retoma direto, com o aviso "Continuando de onde você parou", sem a pergunta "Continuar?"; (3) no link online, a jogada do quebra-cabeça fica guardada no navegador (`localStorage`) para sobreviver ao fechamento da aba; os outros jogos continuam só na aba. Conferência do corte: `scripts/play-puzzle-qa-check.ts` (CA-1).
- 2026-12-29 — correções da revisão da PR 619: o último encaixe é sempre salvo (o limite de gravações por segundo não vale para ele), e quem reabre o jogo com o quadro completo recebe o prêmio pendente.
- 2026-12-29 — retomada sem limite de dia: o mesmo telefone continua a montagem salva em qualquer dia, no mesmo canal (totem ou link online). No link online, em outro celular, só com a confirmação por WhatsApp ligada (o código é pedido de novo antes de continuar); sem ela, a montagem continua só no mesmo navegador. Peças e prêmio continuam conferidos no servidor.
- 2026-12-29 — girar segurando a peça (pedido do Weydson): segurar uma peça solta por 0,6 s, sem arrastar, mostra dois botões ao lado dela, girar para a esquerda e para a direita; arrastar, dar zoom, tocar em outro lugar ou "Ver tudo" escondem os botões. O toque duplo e o botão "Girar" continuam valendo. Peça fixa não mostra os botões.
