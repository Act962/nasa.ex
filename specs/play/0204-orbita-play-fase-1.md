---
id: 0204
titulo: Órbita Play, fase 1 — cadastro, Roleta, Raspadinha e Baú no totem
dominio: play
status: aprovada
autor: Weydson (com Claude)
criada: 2026-12-27
atualizada: 2026-12-27
branch: feature/W-ponto-escala-de-trabalho-20261226
pr:
peso: completa
---

# 0204 — Órbita Play, fase 1

## 1. Contexto

A ÓRBITA aluga um totem para ações em eventos e lojas. Hoje os jogos de prêmio (roleta, raspadinha) vivem fora do Órbita: o lead do jogo não cai no funil, o estoque de prêmios é controlado no papel e trocar um prêmio exige mexer no código. O pedido completo tem 12 jogos; esta spec cobre a **fase 1**, que monta a base comum a todos.

**Fases (cada uma ganha a sua spec):**

| Fase | Jogos |
|---|---|
| 1 (esta) | Cadastro de leads, Roleta, Raspadinha, Baú, motor de prêmios, modo totem com senha, APK |
| 2 | Plinko, Jogo da memória, Quebra-cabeça, Caça-palavras |
| 3 | Quiz com cadastro rápido, LGPD e ranking no telão |
| 4 | Bingo interativo e jogo de letra e categorias (gênero "Adedonha", visual e nome próprios) |
| 5 | Foto Totem (Instagram da empresa e WhatsApp do visitante) |

## 2. Objetivo

Uma empresa monta no Órbita um jogo de prêmios com estoque, abre no totem (navegador ou APK), o visitante se cadastra, joga e o lead entra no funil com o prêmio que ganhou.

## 3. Requisitos

### Reaproveitado (nada disso é refeito)

- **Cadastro = formulário do Órbita** (Formulários). O jogo aponta para um formulário publicado; o envio usa a rota pública de sempre (`form/public/submut-response.ts`), que já cria o lead no funil e grava o aceite da LGPD quando o formulário tem esse campo.
- **Permissões**: novo app `play` no catálogo de permissões (spec 0201), com Ver, Criar, Editar e Excluir.
- **Guias do Astro**: âncoras e guia "Montar um jogo de prêmios" (regra 21).

### Painel (dentro do Órbita, logado)

- **RF-1** App "Órbita Play" no menu, com a lista de jogos da empresa e o botão "Novo jogo".
- **RF-2** Ao criar, escolher o tipo: **Roleta**, **Raspadinha** ou **Baú**. Os três usam o mesmo motor de prêmios; muda só a animação.
- **RF-3** Configuração do jogo: nome, formulário de cadastro (opcional: sem formulário o jogo é livre), cores, logo, textos da tela inicial e do resultado, tempo para voltar ao início quando parado (padrão 60 s) e **jogadas por pessoa** (padrão 1 por jogo; opções: 1 por dia ou sem limite).
- **RF-3a Visual de cada jogo com a marca do cliente.** O mesmo totem é alugado para clientes diferentes, então cada jogo tem o seu visual:
  - **Kit da Marca** (o mesmo do Planner, `BrandKit`): ao escolher um kit, o jogo já vem com as cores, os logos e as fontes do cliente. Uma empresa pode ter um kit por cliente.
  - **Ajuste por jogo**, por cima do kit: fundo (cor, degradê, imagem ou vídeo curto em loop), logo do topo, cor de cada parte (fatias da roleta, raspadinha, baú, botões, textos), fonte e imagem da tela inicial.
  - **Prévia ao vivo** no painel, em formato de totem em pé e deitado, enquanto edita.
  - Arquivos sobem pelo envio de arquivos que o Órbita já usa (R2). Vídeo de fundo até 15 MB, para carregar rápido no totem.
- **RF-4** Prêmios: nome, imagem, cor da fatia, **peso** (chance relativa) e **estoque** (vazio = ilimitado). Um ou mais prêmios podem ser "Não foi dessa vez".
- **RF-5** Painel do jogo: estoque restante por prêmio, jogadas de hoje e lista das jogadas (quem, quando, o que ganhou), com link para o lead.
- **RF-6** **Senha do admin** do jogo (4 a 8 dígitos), definida no painel.
- **RF-7** **Abrir no totem**: gera o link do totem e um QR para instalar/abrir no aparelho. O link já vem vinculado ao aparelho (RS-2).

### Totem (tela do jogo)

- **RF-8** Tela cheia: tela inicial com a marca e "Toque para jogar" → cadastro (se houver formulário) → jogo → resultado → volta ao início sozinho.
- **RF-9** O resultado é **decidido no servidor antes da animação**; a roleta para na fatia sorteada, a raspadinha revela o prêmio sorteado, o baú abre com ele.
- **RF-10** Ícone de **engrenagem** discreto no canto: pede a senha do admin e abre o ajuste rápido (prêmios, estoque, textos, ligar/desligar o jogo). Tudo o que muda ali muda também no painel.
- **RF-11** Sem estoque em nenhum prêmio (fora os "Não foi dessa vez"), o jogo mostra "Prêmios esgotados" e não sorteia.
- **RF-12** Lead que já usou as jogadas permitidas vê "Você já participou" (pelo telefone do cadastro).
- **RF-13** O prêmio ganho vira **nota e tag no lead** ("Órbita Play: ganhou X") e aparece no histórico dele.

### Sem internet

- **RF-14** Caiu a internet: o cadastro fica guardado no aparelho e sobe quando voltar. O **sorteio só acontece com internet** (o estoque é contado no servidor); sem conexão o jogo avisa "Sem conexão, aguarde um instante".

### Cadastro do jogador e aviso ao ganhar (pedido de 27/12)

- **RF-15** Cada jogo escolhe o cadastro: **Sem cadastro**, **Cadastro rápido** ou **Formulário do Órbita**. Jogos que já tinham formulário viram "Formulário do Órbita".
- **RF-16** Cadastro rápido: o totem pede **nome** e **telefone com máscara** ((86) 99999-9999), e **e-mail** quando o jogo pedir (opcional ou obrigatório). Aceite da LGPD obrigatório e, separado, a caixa "aceito receber o prêmio pelo WhatsApp e e-mail" (opcional, desmarcada).
- **RF-17** Banco de leads da empresa: o telefone é procurado nos leads da empresa (com e sem o 9º dígito, com e sem o 55), primeiro no funil escolhido no jogo. Achou: a jogada entra nesse lead, sem duplicar (e o e-mail entra se o lead não tinha). Não achou: nasce um lead novo no funil e coluna escolhidos, com origem **Órbita Play**.
- **RF-18** Aviso ao ganhar, por WhatsApp oficial: o gestor liga o aviso e escolhe um **modelo aprovado** do número do funil do jogo, com as variáveis nome, prêmio, jogo e empresa. Só sai para quem marcou a caixa de contato e só quando ganha um prêmio de verdade.
- **RF-19** Aviso ao ganhar, por e-mail: assunto e texto editáveis, com as mesmas variáveis. Só sai com e-mail informado e a caixa de contato marcada.
- **RF-20** O aviso sai logo depois do sorteio, sem atrasar a tela. O resultado (enviado ou o motivo da falha) fica na jogada e aparece na aba Jogadas. A mensagem de WhatsApp entra na conversa do lead.

### APK

- **RF-15** O jogo é uma página web instalável (PWA). O APK é uma casca Android que abre essa página em tela cheia (Trusted Web Activity gerada com Bubblewrap). Um código só serve navegador e totem.
- **RF-16** Guia de instalação do totem em `docs/orbita-play-totem.md`: instalar o APK, fixar a tela (modo quiosque do Android) e desligar o descanso de tela.

### Segurança

- **RS-1** Toda leitura e escrita do painel filtra por `organizationId` e confere a permissão do app `play`.
- **RS-2** A rota de sorteio é pública, mas só aceita chamada de **aparelho vinculado**: o link do totem leva um token do aparelho (assinado, ligado ao jogo, revogável no painel). Sem token válido, não sorteia. Isso impede alguém de chamar a rota em loop e esvaziar o estoque.
- **RS-3** Senha do admin guardada só como hash. 5 tentativas erradas bloqueiam a engrenagem por 5 minutos naquele aparelho. A senha aberta libera só a edição **daquele jogo**, por 15 minutos.
- **RS-4** O resultado nunca é decidido no navegador. O visitante não consegue escolher o prêmio.
- **RS-5** A tela do totem não mostra dados de outros visitantes (só o nome de quem acabou de jogar).
- **RS-6** LGPD: o aceite vem do formulário. Jogo sem formulário não grava dado pessoal.

## 4. Critérios de aceite

- **CA-1** Roleta com prêmio A (estoque 1, peso 1) e B (ilimitado, peso 1): depois que A sai uma vez, ele nunca mais sai.
- **CA-2** Dois aparelhos sorteiam ao mesmo tempo o último item de um prêmio: só um ganha; o outro recebe outro prêmio.
- **CA-3** Visitante com telefone que já jogou (limite 1 por jogo) vê "Você já participou" e não sorteia.
- **CA-4** Senha errada 5 vezes bloqueia a engrenagem por 5 minutos.
- **CA-5** Chamada ao sorteio sem token do aparelho é recusada (401).
- **CA-6** O cadastro feito sem internet aparece no funil quando a conexão volta, uma vez só.
- **CA-7** O lead que ganhou fica com a nota e a tag do prêmio.
- **CA-8** Tudo esgotado: tela "Prêmios esgotados" e nenhuma jogada gravada.
- **CA-9** Jogo criado a partir de um Kit da Marca abre com as cores e o logo do kit; trocar a cor das fatias no jogo não muda o kit.
- **CA-11** Cadastro rápido com um telefone que já é lead da empresa: a jogada entra nesse lead e nenhum lead novo é criado.
- **CA-12** Cadastro rápido com telefone novo: nasce um lead no funil e coluna do jogo, com origem Órbita Play.
- **CA-13** Ganhou um prêmio, marcou o contato e o jogo tem modelo: sai o WhatsApp pelo número do funil; sem a caixa marcada, nada sai.
- **CA-14** Prêmio "não ganhou" nunca dispara aviso.
- **CA-10** Fundo em vídeo toca em loop, sem som, no totem; se o vídeo não carregar, aparece a cor de fundo.

## 5. Casos de borda

- Prêmio com estoque editado para menos do que já saiu: estoque restante vira 0, não negativo.
- Prêmio apagado com jogadas: não apaga, só desativa (as jogadas antigas continuam apontando para ele).
- Formulário do jogo despublicado ou apagado: o totem mostra "Jogo indisponível" e o painel avisa.
- Mesmo envio de cadastro reenviado pela fila offline: a jogada leva um id gerado no aparelho; repetir não cria outro lead nem outra jogada.
- Aparelho revogado no meio do evento: a próxima jogada é recusada e o totem mostra "Aparelho desconectado, chame o responsável".
- Pesos todos zero: o painel não deixa salvar.
- Kit da Marca apagado depois: o jogo guarda uma cópia do visual em `settings`, então não muda nem quebra.
- Cor de texto quase igual à do fundo: a prévia avisa que está difícil de ler.

## 6. Decisões de design

- **D-1 Um app, um motor.** Roleta, Raspadinha e Baú (e, na fase 2, Plinko) são o mesmo sorteio com animações diferentes. Um só lugar conta estoque e grava jogada.
- **D-2 Tabelas novas (4)**, conferido no `schema.prisma` que não há conceito parecido (só `SpacePointRankingPrize`, que é prêmio de ranking interno, e `WorldGameAsset`, do mundo 3D):
  - `PlayGame`: `organizationId`, tipo (enum `PlayGameType`: ROULETTE, SCRATCH, CHEST), nome, `formId?`, `brandKitId?` (kit da marca de origem), `settings Json` (fundo, cores de cada parte, fonte, logo, textos: configuração livre, nunca filtrada nem somada), `adminPinHash`, `playLimit` (enum: ONCE, DAILY, UNLIMITED), `idleSeconds`, `isActive`.
  - `PlayPrize`: `gameId`, nome, imagem, cor, `weight Int`, `stockTotal Int?`, `stockLeft Int?`, `isLosing`, `isActive`, ordem.
  - `PlayRound`: `gameId`, `organizationId`, `prizeId?`, `leadId?`, `deviceId`, `clientRoundId` (único, para a fila offline), `phoneHash?` (para o limite de jogadas), `createdAt`. Índices: `(gameId, createdAt)`, `(gameId, phoneHash)`.
  - `PlayDevice` (aparelho vinculado): `gameId`, nome, `tokenHash`, `revokedAt?`, `lastSeenAt`. Pequena (poucos aparelhos por jogo); existe para poder revogar um totem.
  - Apagar o jogo apaga prêmios, aparelhos e jogadas (`onDelete: Cascade`). Volume esperado: um evento grande tem ~2 mil jogadas; 1 ano com 50 eventos ≈ 100 mil linhas.
- **D-3 Sorteio atômico**: escolhe o prêmio pelo peso entre os que têm estoque e desconta com `updateMany where stockLeft > 0`. Se outro aparelho levou o último no mesmo instante (`count = 0`), sorteia de novo entre os restantes. Tudo em uma transação só de banco; nota, tag e evento do lead rodam **depois** do commit (regra 18).
- **D-4 Sorteio online, cadastro offline** (RF-14): dar prêmio sem saber o estoque real geraria prêmio prometido que não existe.
- **D-5 APK por TWA** em vez de app nativo: o mesmo código do navegador, atualização sem reinstalar o APK. Exige o arquivo `/.well-known/assetlinks.json` no domínio.
- **D-6 Sem Inngest e sem cron.** Tudo acontece na hora da jogada.
- **D-7 Sem flag**: o app é novo e só aparece para quem tiver a permissão `play`.

## 7. Impacto

- Schema: 4 tabelas e 2 enums novos (migration aditiva).
- Novas rotas oRPC em `src/app/router/play/` e páginas `src/app/(platform)/play/` (painel) e `src/app/(public)/play/[gameId]/` (totem).
- Catálogo de permissões, menu lateral, guias do Astro.
- Nenhuma variável de ambiente nova.

## 8. Plano de testes

- `scripts/play-qa-check.ts`: sorteio com peso, estoque esgotando, concorrência simulada (CA-1, CA-2, CA-8), limite por telefone (CA-3), bloqueio da senha (CA-4).
- Teste manual na porta 3000: montar uma roleta, abrir no navegador em tela cheia, jogar, conferir o lead no funil (CA-7), desligar a internet no meio do cadastro (CA-6).
- APK: gerar com Bubblewrap e instalar num Android; o teste no totem real fica com o Weydson.

## 9. Riscos e rollback

- **Prêmio físico x sistema**: se alguém entregar prêmio sem jogar, o estoque do sistema fica maior que o real. O ajuste rápido pela engrenagem existe para corrigir na hora.
- **Internet fraca no evento**: o sorteio depende dela (D-4). Recomendação no guia: chip 4G dedicado no totem.
- **TWA**: sem o `assetlinks.json` certo, o APK abre com a barra do navegador. Fica no guia de instalação.
- Rollback: o app é isolado; desligar é tirar a permissão `play` dos papéis. As tabelas ficam até uma migration de remoção.

### Regras da Meta (RF-18)

- O visitante nunca escreveu para o número: a Meta só aceita **modelo aprovado**, nunca texto livre. O aviso usa só modelo.
- Só envia com o aceite expresso da caixa de contato (opt-in), guardado na jogada.
- Modelo de aviso de prêmio tende a ser classificado como **Marketing** (cobrado por mensagem). O seletor mostra Utilitário e Marketing.
- Falha do envio (número sem conexão, modelo reprovado, número inválido) não desfaz a jogada: fica registrada na jogada.

### Dívida assumida

- O lead criado pelo cadastro rápido nasce direto no funil, como na Agenda: os Gatilhos de "lead novo" não rodam para ele nesta fase.
- O aviso ao ganhar só existe no cadastro rápido; no "Formulário do Órbita" não há a caixa de contato.

### Perguntas em aberto

1. **Roleta da Plastlima**: não achei o código dela no ÓRBITA nem no NERP. Onde ela está, para eu reaproveitar o visual?
2. **Retirada do prêmio**: basta mostrar na tela, ou o visitante também recebe um código de retirada no WhatsApp? (Proposta: só na tela na fase 1; código pelo WhatsApp entra junto com a fase 5.)
3. **Jogadas por pessoa**: o padrão "1 por jogo" serve para a maioria das ações?

## 10. Changelog da spec
- 2026-12-28 — Baú com 9 baús (3×3), imagens reais (`public/play/chest-*.png`), balanço contínuo, luz interna ao ganhar e popover ao lado do baú (o totem pula a tela de resultado no Baú). Raspadinha com traço contínuo e camada prateada. Novos tipos **Plinko** (bolinha cai até a casa do prêmio sorteado; casas espelhadas) e **Jogo da memória** (6 pares; achar todos libera o sorteio, a habilidade não muda a chance). Migration `20261228000000_play_plinko_memory` só acrescenta valores ao enum.
- 2026-12-28 — Novos tipos **Quebra-cabeça** (toca em duas peças para trocar; 3×3 ou 4×4; imagem própria, ou a da tela inicial, ou o logo) e **Caça-palavras** (até 8 palavras configuráveis, sem acento; arrastar o dedo ou tocar na primeira e na última letra; linha, coluna e diagonal). Nos dois, terminar libera o sorteio no servidor e a habilidade não muda a chance. Campos novos em `settings`: `puzzleImageUrl`, `puzzleGrid`, `wordSearchWords`. Migration `20261228010000_play_puzzle_word_search` só acrescenta valores ao enum.

- 2026-12-27 — pedido do Weydson: cadastro rápido (nome e telefone com máscara), reaproveitando o lead da empresa pelo telefone, e aviso ao ganhar por WhatsApp oficial e e-mail (RF-15 a RF-20, CA-11 a CA-14). Implementação: tag única "Órbita Play" na empresa e nota "Órbita Play: ganhou X no jogo Y"; totem em /totem/<jogo>; o formulário do Órbita no totem usa o envio público sem salvar rascunho.

- 2026-12-27 — pedido do Weydson: cada jogo personalizado com as cores, fundo e logos do cliente (RF-3a, CA-9, CA-10), reaproveitando o Kit da Marca do Planner.
- 2026-12-27 — criada a pedido do Weydson, depois do parecer sobre o pedido dos 12 jogos.

## Changelog
- 2026-12-27 — Quiz com ranking no telão: perguntas no painel (aba Perguntas), pontuação no servidor (o totem não recebe o gabarito; 1.000 por acerto + até 500 por rapidez), ranking no telão (`/totem/[gameId]/telao`, atualiza a cada 5 s, nome abreviado por LGPD). Duas formas de premiar escolhidas pelo usuário: "Acertou, ganhou" (atingiu o mínimo → sorteio só entre prêmios de verdade) ou "Ranking premia" (sem prêmio na hora; aviso configurável). Migration `20261228020000_play_quiz` (tipo QUIZ, `quiz_correct`, `score`, `duration_ms` e índice por pontuação em `play_rounds`). Galeria "Adicionar jogo" com capas de espaço (imagens geradas no ChatGPT, em `public/play/covers/`) e "Meus jogos" embaixo; tocar numa capa cria o jogo e mostra "Adicionado". Tela de configuração redesenhada: cabeçalho com capa, nome editável, jogadas e estoque; abas com ícones; blocos em cartões.
- 2026-12-28 — Ícone de instalação por jogo: a capa de cada tipo com o logo Órbita Play (oficial, de `orbita-video/versoes/marcas/orbita-play-v1`) um pouco acima do centro, em `public/play/icons/`. Manifesto por jogo (`/totem/<id>/app-manifest`) com o nome do jogo embaixo do ícone; a página do totem aponta para ele e para o ícone da Apple. Um APK por jogo, gerado a partir desse manifesto.
- 2026-12-28 — Configuração do jogo em duas colunas: a prévia fica ao lado, do topo da página, com "Em pé / Deitado", reiniciar e "Salvar visual" no alto; em pé, o jogo aparece na tela 9:16 de um totem visto de frente (foto gerada no ChatGPT, `public/play/totem/totem-frente.png`). Deitado, o jogo aparece numa TV de frente com a mesma borda do totem (`public/play/totem/tv-frente.png`). No celular a prévia vai para o fim e o "Salvar visual" acompanha a rolagem. Fundo padrão de todo jogo novo: o desenho do espaço da Órbita (o mesmo do chat) em versão escura, `public/play/backgrounds/orbita-padrao.jpg`; o cliente troca na seção Fundo.
- 2026-12-29 — correções da revisão da PR 619: 
  - Sorteio direto recusado no Quiz, na Foto e nas partidas ao vivo, onde o prêmio depende do resultado (`isDirectDrawGame`).
  - Pedir o sorteio de novo numa rodada já jogada sem prêmio responde "já jogou", em vez de sortear outra vez.
  - Fila sem internet: cadastro recusado pelo servidor sai da fila e aparece para a equipe, sem travar os outros.
  - Queda de internet no meio do jogo oferece "Tentar de novo" para o prêmio; o telão só vira tela de erro sem nenhum dado ou com o acesso retirado.
  - Telefone colado com 55 na frente perde o 55.
  - **Dívida assumida (Quiz)**: o tempo de resposta ainda é informado pelo navegador. O servidor limita ao mínimo de 0,7 s por resposta, mas quem mexer no navegador ainda ganha os pontos de rapidez. O certo é o servidor marcar a hora em que cada pergunta apareceu.
- 2026-12-29 — segunda revisão (PR 620):
  - Senha do totem e do aparelho: a tentativa é contada antes de conferir, então pedidos em paralelo não passam de 5.
  - Quiz: apagar perguntas baixa o mínimo de acertos, e o servidor nunca exige mais acertos do que perguntas.
- 2026-12-29 — caça-palavras com nível de dificuldade (pedido do Weydson): pequeno 8×8 (até 5 palavras de 7 letras), médio 10×10 (8 de 9, padrão e jogos antigos) e grande 14×14 (12 de 13, também de trás para frente). Toda grade mistura linha, coluna e diagonal; o painel avisa quais palavras ficam de fora no nível escolhido.
- 2026-12-29 — caça-palavras com cronômetro (conta só com a tela visível, para ao achar a última palavra e volta de onde parou na retomada), confete e a mensagem "Você achou todas em M:SS!" ao terminar. O tempo não muda a chance do prêmio.
- 2026-12-29 — editor do jogo responsivo: colunas decididas pela largura do painel (container query), cabeçalho compacto (Duplicar só com ícone em painel estreito), abas rolando de lado em telas estreitas e quebrando linha nas largas, barra da prévia só com ícones quando estreita. Conferido em 375, 768, 1000 e 1440 px.
- 2026-12-29 — excluir jogo: só quem criou (jogo antigo sem criador: o dono da empresa), com a permissão de excluir do app, digitando o nome do jogo para confirmar; o servidor confere o nome e o criador.
- 2026-12-29 — "Abrir jogo" em cada card de Meus jogos: "No celular de qualquer pessoa" (copia o link aberto; se estiver desligado e houver cadastro, liga e copia) e "Neste aparelho / totem" (vincula um aparelho e abre aqui ou copia o link). O totem de um jogo ganhou o botão invisível de tela cheia no canto superior direito.
- 2026-12-30 — revisão do PR #621: caça-palavras salvo antes dos níveis usa o Grande quando alguma palavra não cabe no Médio (antes, sumia da grade); não dá para salvar jogo sem nenhuma palavra que caiba no nível. Excluir jogo: se quem criou saiu da empresa, o dono exclui. Sem internet no meio do jogo, o totem guarda o andamento e tenta salvar de novo. Conferência: `scripts/play-qa-check.ts`.
