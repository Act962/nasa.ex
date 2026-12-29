---
id: 0207
titulo: Órbita Play — Modo online (link aberto para jogar no celular)
dominio: play
status: aprovada
peso: completa
autor: Weydson (pedido) · Claude (spec)
data: 2026-12-28
relacionadas: [0204, 0205, 0206]
---

# 0207 — Modo online

## 1. Problema

Hoje os jogos do Órbita Play só funcionam num aparelho vinculado (totem, tablet), por segurança: o estoque de prêmios é dinheiro do cliente. O cliente também quer divulgar o jogo num **link aberto** (bio do Instagram, WhatsApp, QR na loja) para o público jogar no próprio celular, sem baixar nada. Num link aberto sem proteção, uma pessoa ou um robô joga mil vezes e esvazia o estoque.

## 2. O que já existe e será reaproveitado

- **Jogo, prêmio, jogada e motor de prêmios** (0204): o sorteio continua no servidor, com o mesmo controle de estoque.
- **Cadastro rápido e formulário** (0204): nome, telefone com máscara e LGPD; o lead cai no funil como no totem.
- **Limite por telefone** (0204): `phoneHash` na jogada, com índice por jogo.
- **Aviso ao ganhar** por WhatsApp oficial ou e-mail (`play-prize-notices.ts`).
- **Envio de modelo pela API oficial** (`sendOrganizationWhatsAppTemplate`), usado para o código de confirmação.
- **Telas dos jogos** (`GameRenderer`): as mesmas do totem, já cabem no celular.
- **Estoque separado sem coluna nova**: cada jogo já tem o seu estoque. Quem quiser o mesmo jogo no evento e online usa **"Duplicar jogo"** (novo, simples) e liga o modo online só na cópia.

## 3. Proposta

### 3.1 Para o público

1. Abre o link `/jogo/<id-do-jogo>` (ou lê o QR). Funciona em qualquer navegador de celular ou computador.
2. Faz o cadastro (nome, telefone e LGPD; o formulário do Órbita, se o jogo usar um).
3. **Se a confirmação estiver ligada**, recebe um código de 6 dígitos no WhatsApp e digita na tela.
4. Joga. O sorteio é no servidor, como no totem.
5. **Ganhou**: a tela mostra o prêmio e um **código do prêmio** (ex.: `OP-7K2M`) para apresentar na loja. O mesmo código vai no aviso por WhatsApp ou e-mail, se o jogo tiver aviso ligado.

### 3.2 Para quem monta o jogo (nova aba "Online")

- **Liga/desliga** o modo online e, opcional, **data e hora de término**.
- **Link e QR prontos** para copiar e baixar.
- **Jogadas por telefone**: 1 por jogo (padrão) ou 1 por dia.
- **Confirmação por WhatsApp**: liga/desliga. Só aparece se o funil do jogo tiver número oficial e um modelo de **autenticação** aprovado; o painel mostra o seletor de modelo (o mesmo das outras telas).
- **Limite de prêmios por dia** (opcional): ao bater o número, o jogo continua, mas só sai "Não foi dessa vez" até o dia seguinte. Freio contra esvaziar o estoque num dia.
- **Aviso** quando a confirmação estiver desligada: "Sem confirmação, qualquer pessoa pode inventar telefones e jogar várias vezes. Use limite de prêmios por dia."
- **Lista de ganhadores online** com o código do prêmio, para a loja conferir na hora da retirada.

### 3.3 Jogos que entram

Roleta, Raspadinha, Baú, Plinko, Memória, Quebra-cabeça, Caça-palavras e Quiz. **Ficam de fora**: Bingo e Adedonha (já são pelo celular, com telão) e Foto Totem (depende da câmera do totem e do aceite de imagem presencial).

## 4. Modelo de dados

Sem tabela nova. Migration só aditiva:

- **`play_rounds`**:
  - `channel` (enum `TOTEM` | `ONLINE`, padrão `TOTEM`), para relatório e limites;
  - `access_token_hash` — segredo da jogada online, entregue só ao navegador que se cadastrou; sem ele ninguém sorteia por aquela jogada;
  - `otp_hash`, `otp_expires_at`, `otp_attempts`, `phone_verified_at` — código de confirmação (só o hash é guardado);
  - `ip_hash` — hash do IP com segredo do servidor, para limite por conexão;
  - `prize_code` — código curto do prêmio, único por jogo;
  - índices: `(game_id, channel, created_at)`, `(game_id, ip_hash, created_at)` e único `(game_id, prize_code)`.
- **Configuração do modo online** fica nas configurações do jogo (`settings.online`), validada por Zod: liga/desliga, término, jogadas por telefone, confirmação, modelo, limite diário. É configuração lida pelo id do jogo; nada disso é filtrado em consulta.

## 5. Segurança

- **RS-1** O sorteio online exige: modo online ligado, dentro do prazo, jogada com o `access_token` certo e, com confirmação ligada, telefone confirmado.
- **RS-2** Limites contados **no banco**, não na memória do servidor (funciona com 2 instâncias e após reiniciar): jogadas por telefone, jogadas por IP por hora (padrão 10) e prêmios por dia.
- **RS-3** Código de confirmação: 6 dígitos, vale 10 minutos, 5 tentativas; no máximo 3 envios por telefone por hora e 10 por IP por hora. Guardado só o hash.
- **RS-4** O link público só devolve o visual e os textos do jogo e os nomes dos prêmios. Nunca devolve chance, estoque, telefones nem dados de outros jogadores.
- **RS-5** Respostas de erro iguais para "telefone já jogou" e "limite atingido", para não revelar quem jogou.
- **RS-6** O canal ao vivo (telão do Quiz) mostra só o nome abreviado, como no totem.
- **RS-7** Desligar o modo online ou passar do término bloqueia na hora todas as jogadas novas, inclusive cadastros já feitos e ainda não sorteados.

## 6. Regras da Meta

- O código de confirmação vai **só por número oficial**, com modelo da categoria **Autenticação** aprovado pela Meta (é a categoria certa para código; usar modelo de marketing ou utilidade para isso viola a política e pode bloquear o modelo).
- Número não oficial (conexão por QR) **não** envia código: disparo automático em volume por número não oficial é o caminho mais rápido para banimento do número.
- A Meta **cobra por mensagem de autenticação**; o painel avisa isso ao ligar a confirmação.
- Não há mensagem de marketing para quem só jogou: o aviso ao ganhar continua respeitando o aceite de contato do cadastro (0204).

## 7. Requisitos

- **RF-1** Aba "Online" no jogo com as opções da 3.2.
- **RF-2** Página pública `/jogo/<id>` com cadastro, confirmação (se ligada), jogo e resultado com código do prêmio.
- **RF-3** Rotas públicas: iniciar jogada (cadastro), enviar código, confirmar código, sortear — todas checando RS-1 a RS-3.
- **RF-4** Código do prêmio gerado no servidor quando a jogada ganha; aparece na tela, no aviso e na lista de ganhadores.
- **RF-5** "Duplicar jogo" no painel: copia visual, textos, prêmios (com estoque cheio) e configuração; não copia jogadas nem aparelhos.
- **RF-6** Limite de prêmios por dia: atingido, o sorteio online só escolhe entre os "Não foi dessa vez".
- **RF-7** Guia do Astro "Divulgar um jogo online" (regra 21).

## 8. Critérios de aceite

- **CA-1** Com o modo online desligado, `/jogo/<id>` mostra "Este jogo não está disponível" e nenhuma rota aceita jogada.
- **CA-2** Um telefone joga uma vez (limite "1 por jogo"); a segunda tentativa recebe a mensagem neutra.
- **CA-3** Com confirmação ligada, sortear sem confirmar o código é recusado.
- **CA-4** Código errado 5 vezes bloqueia aquela jogada; código vencido é recusado.
- **CA-5** Sortear com o id da jogada mas sem o `access_token` é recusado.
- **CA-6** 11ª jogada do mesmo IP na mesma hora é recusada.
- **CA-7** Batido o limite de prêmios do dia, as jogadas seguintes só tiram "Não foi dessa vez".
- **CA-8** Ganhou: código do prêmio na tela e na lista de ganhadores; dois ganhadores nunca recebem o mesmo código.
- **CA-9** "Duplicar jogo" cria um jogo novo com estoque cheio, sem jogadas, e o estoque de um não mexe no do outro.
- **CA-10** A resposta pública do jogo não contém chance nem estoque.

## 9. Fora de escopo

- CAPTCHA (entra se aparecer abuso mesmo com os limites).
- Tela de "dar baixa" no prêmio pela loja (a conferência fica pela lista de ganhadores).
- Código de confirmação por SMS ou e-mail.
- Bingo, Adedonha e Foto Totem no modo online.

## 10. Custo e riscos

- **Custo**: uma migration aditiva (colunas na jogada), uma página pública, quatro rotas, uma aba no painel. Sem Inngest, sem cron, sem variável de ambiente nova.
- **Risco: telefones inventados** com a confirmação desligada. Mitigação: limite por IP, limite de prêmios por dia e o aviso no painel.
- **Risco: custo do WhatsApp** com a confirmação ligada (cada código é uma mensagem cobrada pela Meta).
- **Risco: limite por IP** pune várias pessoas na mesma rede (Wi-Fi da loja). Por isso o padrão é 10 por hora, ajustável.

## 11. Ordem de entrega

1. Migration, `settings.online` e "Duplicar jogo".
2. Rotas públicas com limites e código do prêmio.
3. Página `/jogo/<id>` e aba "Online" (sem confirmação).
4. Confirmação por WhatsApp.
5. Guia do Astro, script de conferência dos CA e teste na porta 3000.

## Changelog

- 2026-12-28 — criada a pedido do Weydson.
- 2026-12-28 — implementação: o link é `/jogo/<id>` (e não `/jogar/<id>`, que já é a entrada na sala do Bingo/Adedonha pelo código). Jogadas por telefone usam a regra que o jogo já tem (`playLimit`), sem configuração nova. Colunas a mais na jogada: `otp_send_count` e `otp_sent_at` (até 3 envios por jogada, 30 s entre eles); o mesmo telefone cadastrando de novo na mesma hora reaproveita a jogada pendente, para não multiplicar códigos. O link exige cadastro (rápido ou formulário). `{{codigo}}` entra nas variáveis do aviso ao ganhar. Migration aplicada no banco de desenvolvimento.
- 2026-12-28 — teste na porta 3000: CA-1 a CA-8 e CA-10 conferidos pelas rotas (jogo "Roleta online de teste"); CA-4 com o código gravado direto no banco, sem WhatsApp real. RS-7 (link encerrado bloqueia cadastro pendente) conferido. Na tela: cadastro, roleta e resultado com código do prêmio no formato de celular; aba Online; "Duplicar" cria a cópia com estoque cheio (CA-9). Não testado: envio real do código pelo WhatsApp e o Quiz online.
- 2026-12-29 — correções da revisão da PR 619: 
  - Rodada aberta por outra pessoa com o mesmo telefone volta a exigir o código do WhatsApp; o limite de envios só zera depois de 1 hora.
  - Cada tentativa de código é contada antes da conferência, para pedidos simultâneos não passarem do limite.
  - Telefone já confirmado vai direto para o jogo, sem pedir código novo.
  - O seletor de modelo mostra os modelos de Autenticação com botão de copiar código, que é o que este envio usa.
