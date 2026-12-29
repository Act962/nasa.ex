---
id: 0208
titulo: Órbita Play — Aparelho com vários jogos (jogo do momento e menu de jogos)
dominio: play
status: aprovada
peso: completa
autor: Weydson (pedido) · Claude (spec)
data: 2026-12-28
relacionadas: [0204, 0205, 0206, 0207]
---

# 0208 — Aparelho com vários jogos

## 1. Problema

Hoje cada aparelho (totem, tablet, TV) é vinculado a **um jogo só** (`PlayDevice.gameId`). A empresa que tem um totem e vários jogos precisa de um vínculo por jogo, e para trocar de jogo no meio de um evento alguém abre outro link no totem. No APK é pior: cada jogo é um app separado. O totem é alugado e passa por clientes e eventos diferentes, então a troca de jogo é frequente.

## 2. O que já existe e será reaproveitado

- **Vínculo seguro do aparelho** (0204, RS-1): chave só no link, hash no banco, revogar, link novo (gerar chave nova).
- **Senha do admin e bloqueio após 5 erros** (0204, RS-3): mesma regra, agora também no aparelho.
- **Telas do totem e do telão** (0204, 0205, 0206): o jogo roda igual; só muda quem decide qual jogo abre.
- **Capas dos jogos** (galeria) e **ícone/nome por jogo** (APK por jogo): a capa vira o botão do menu.
- **Limite de jogadas, estoque, cadastro e LGPD**: continuam sendo de cada jogo, sem mudança.

## 3. Proposta

O aparelho passa a ser **da empresa**, não de um jogo.

1. **Tela nova "Aparelhos"** no Órbita Play (ao lado de "Meus jogos"): cadastrar aparelho, escolher os **jogos liberados** nele, o **modo** e a **senha do aparelho**; ver quando foi visto pela última vez; copiar link novo; desconectar.
2. **Modo "Jogo do momento"** (padrão; ideal para evento): o totem mostra um jogo por vez, em tela cheia, como hoje. Troca o jogo:
   - no totem: engrenagem → senha do aparelho → lista dos jogos liberados → toque no jogo;
   - à distância: no painel, em "Aparelhos", escolher o jogo do momento. O totem troca sozinho em até 30 s (ele já consulta o servidor periodicamente; sem Inngest, sem cron).
3. **Modo "Menu de jogos"**: a tela inicial mostra as capas dos jogos liberados, com o nome; o visitante escolhe. Depois da jogada (ou do tempo parado), volta ao menu.
4. **Link e APK únicos**: o aparelho abre `/totem/aparelho?t=<chave>`. Um APK "Órbita Play" serve para qualquer aparelho. Os links e APKs por jogo de hoje continuam funcionando (§4, migração).
5. **Na aba Totem de cada jogo**: em vez de "Vincular aparelho", aparece "Este jogo está liberado em: Totem 1, TV da loja" e o atalho para "Aparelhos". O vínculo por jogo some da tela nova; os vínculos antigos aparecem como aparelhos de um jogo.

## 4. Modelo de dados

Sem tabela de log. Uma tabela de ligação nova, porque um aparelho tem N jogos e um jogo roda em N aparelhos.

- `PlayDevice` (muda):
  - `organizationId` (novo, obrigatório; preenchido pelo jogo de hoje na migration). Índice `[organizationId]`.
  - `gameId` vira **o jogo do momento**, opcional (`null` no modo menu ou sem jogo escolhido). Relação passa de `Cascade` para `SetNull`: apagar o jogo não apaga o aparelho.
  - `mode` enum `PlayDeviceMode { CURRENT_GAME, MENU }`, padrão `CURRENT_GAME`.
  - `adminPinHash` (novo, opcional): senha do aparelho para trocar o jogo. `pinFailures`/`pinLockedUntil` já existem e passam a valer para ela também.
- `PlayDeviceGame` (nova): `deviceId`, `gameId`, `createdAt`; chave `@@id([deviceId, gameId])`, índice `[gameId]`; `onDelete: Cascade` nos dois lados.

**Migration (aditiva, depois um backfill no mesmo SQL):**
1. adicionar colunas e o enum, criar `play_device_games`;
2. `organization_id` = organização do jogo atual de cada aparelho;
3. para cada aparelho existente, uma linha em `play_device_games` com o jogo atual;
4. tornar `organization_id` obrigatório e `game_id` opcional.

Volume: dezenas de aparelhos por empresa no máximo. Quem apaga: desconectar marca `revokedAt` (como hoje); apagar a empresa apaga tudo em cascata.

## 5. Segurança

- **RS-1** O aparelho só abre jogos que estão na lista dele **e** são da mesma empresa. Trocar o jogo para um id de outra empresa ou fora da lista é recusado no servidor.
- **RS-2** Toda rota do totem confere, além da chave, se o jogo pedido está liberado no aparelho. Os links antigos `/totem/<jogo>?t=` continuam valendo só para o jogo liberado.
- **RS-3** Trocar o jogo no totem exige a senha do aparelho; 5 erros travam por 5 min (regra atual de `PIN_LOCK_MS`). Sem senha do aparelho, a troca no totem fica bloqueada e só o painel troca.
- **RS-4** Ajustes de prêmios e textos na engrenagem continuam pedindo a **senha do jogo** (0204), não a do aparelho.
- **RS-5** No modo menu, o visitante só escolhe entre os jogos liberados; a lista enviada ao totem não traz chance, estoque nem textos privados (mesma regra de `toDeviceSafeSettings`).
- **RS-6** Só quem pode editar no Play cadastra aparelho, muda jogos liberados, modo e senha; tudo escopado por `organizationId`.

## 6. Regras da Meta

Não se aplica: não há envio novo por WhatsApp. Os avisos ao ganhar e a foto do Foto Totem continuam como em 0204/0206.

## 7. Requisitos

- **RF-1** Tela "Aparelhos": criar, renomear, escolher jogos liberados (multiseleção com capa), modo, senha do aparelho, link novo, desconectar.
- **RF-2** Modo jogo do momento: troca pelo totem (senha do aparelho) e pelo painel; o totem aplica em até 30 s.
- **RF-3** Modo menu: tela inicial com as capas dos jogos liberados; volta ao menu depois da jogada ou do tempo parado do jogo.
- **RF-4** Rota única `/totem/aparelho?t=`; links antigos por jogo seguem funcionando.
- **RF-5** Aba Totem do jogo mostra em quais aparelhos ele está liberado, com atalho.
- **RF-6** Jogo desativado ou apagado sai do menu; se era o jogo do momento, o totem mostra "Nenhum jogo escolhido" até o responsável escolher outro.
- **RF-7** Telão do Bingo/Adedonha (0205) funciona como jogo do momento.

## 8. Critérios de aceite

- **CA-1** Aparelho com 3 jogos no modo jogo do momento: trocar pelo painel muda o totem em até 30 s, sem reabrir o link.
- **CA-2** Trocar pelo totem sem a senha do aparelho é recusado; com a senha certa, a lista mostra só os jogos liberados.
- **CA-3** Pedir ao servidor um jogo fora da lista (ou de outra empresa) com a chave do aparelho → recusado.
- **CA-4** Modo menu: o visitante escolhe um jogo, joga e volta ao menu; a jogada fica registrada no jogo certo, com o aparelho.
- **CA-5** Depois da migration, todo aparelho antigo abre o mesmo jogo de antes, pelo link antigo, sem nova configuração.
- **CA-6** Apagar um jogo não apaga o aparelho; ele sai da lista e, se era o do momento, o totem mostra "Nenhum jogo escolhido".
- **CA-7** Limite de jogadas e estoque continuam por jogo: o mesmo telefone pode jogar um jogo e depois outro no mesmo totem, cada um com seu limite.

## 9. Fora de escopo

- Agendar o jogo por horário (ex.: Roleta de manhã, Quiz à tarde).
- Vários jogos ao mesmo tempo na mesma tela.
- Controle remoto de volume, brilho ou desligar o aparelho.

## 10. Custo e riscos

- **Custo:** 1 tabela de ligação, 3 colunas e 1 enum, uma migration com backfill. Sem Inngest, sem cron, sem variável nova.
- **Risco principal:** a migration mexe em aparelhos que já existem. Mitigação: backfill no mesmo SQL e CA-5 testado antes do deploy.
- **Risco:** a troca à distância depende do totem estar online; offline, ele segue no jogo atual até voltar a conexão.

## 11. Ordem de entrega

1. Migration + regra de jogos liberados no servidor (RS-1, RS-2) e links antigos (CA-5).
2. Tela "Aparelhos" e aba Totem do jogo (RF-1, RF-5).
3. Modo jogo do momento (RF-2, RF-6, RF-7).
4. Modo menu (RF-3) e link/APK único (RF-4).

## Changelog

- 2026-12-28 — criada a pedido do Weydson (totem com vários jogos).
- 2026-12-28 — aprovada e implementada. Divergências: (1) a aba Totem do jogo **mantém** o "Vincular aparelho" como atalho (cria um aparelho da empresa liberado só naquele jogo) e ganhou o link "Gerenciar aparelhos"; a lista dela mostra os aparelhos em que o jogo está liberado. (2) Bloqueio da senha é de 5 min (regra atual), não 15. (3) A troca de jogo no totem é um botão próprio (grade, ao lado da engrenagem), para valer também no telão do Bingo/Adedonha; a engrenagem continua sendo dos ajustes do jogo. (4) Modo menu volta sozinho ao menu depois de 90 s sem toque, além de voltar ao fim da jogada. (5) "Copiar link novo" de um aparelho com vários jogos copia o link `/totem/aparelho`.
- 2026-12-29 — revisão da PR 620 (RF-3): a volta ao menu usa o tempo parado de cada jogo, em vez de 90 s fixos, e não vale para Bingo e Adedonha, que perdiam a partida ao vivo.
