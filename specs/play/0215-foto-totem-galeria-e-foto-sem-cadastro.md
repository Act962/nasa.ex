---
id: 0215
titulo: Foto Totem — galeria das fotos no painel e foto sem cadastro (com slide)
dominio: play
status: implementada
autor: Weydson (Claude)
criada: 2026-12-30
atualizada: 2026-12-31
branch: feature/W-play-foto-totem-tela-20261230
pr:
peso: completa
---

# 0215 — Foto Totem: galeria das fotos e foto sem cadastro

## 1. Contexto

No teste do Foto Totem da ORBITA HUB (30/12/2026), dois problemas apareceram:

1. **O dono do jogo não vê as fotos.** A aba Jogadas lista quem jogou, mas não mostra a foto. A foto existe (guardada por 90 dias, com página de download `/foto/<id>`), mas só quem tirou recebe o link. Não há onde ver, baixar ou tirar uma foto do slide olhando para ela.
2. **Pelo celular do visitante, o cadastro é obrigatório.** Em família ou evento de confiança, o dono quer que qualquer pessoa tire a foto sem digitar nome e telefone. Hoje:
   - **Câmera do próprio totem** com o jogo "Sem cadastro": já tira a foto direto, mas a foto **nunca entra no slide**, porque o aceite de tela (`screenConsent`) só existe no cadastro rápido.
   - **Celular do visitante:** o servidor força o cadastro rápido e cria o lead. Sem funil escolhido, devolve um erro genérico ("Não deu para continuar. Leia o QR de novo.") — foi o que aconteceu no teste.

## 2. Objetivo

O dono vê, baixa e modera todas as fotos do jogo no painel, e pode liberar a foto sem cadastro (no totem e no celular), sem perder o slide para quem aceitar aparecer.

### Não-objetivos

- Não muda a retenção de 90 dias nem o envio ao Planner/Instagram (seguem exigindo cadastro com aceite de imagem).
- Não cria tabela nova nem cron.
- Sem cadastro não há WhatsApp, lead, limite por telefone nem prêmio — só a foto.
- Não mexe nos outros jogos do Órbita Play.

## 3. Requisitos

### Galeria

- **RF-1** A aba Jogadas do Foto Totem ganha a visão **"Fotos"**: grade de miniaturas das fotos do jogo, mais recentes primeiro, com paginação (24 por página).
- **RF-2** Cada miniatura mostra a data/hora e um selo do slide: "No slide", "Aguardando aprovação", "Fora do slide" ou "Não aceitou aparecer".
- **RF-3** Tocar na miniatura abre a foto grande com: **Baixar**, **Copiar link** (página `/foto/<id>`), **Tirar do slide / Pôr no slide** (só quando a pessoa aceitou) e o nome do lead quando houver cadastro.
- **RF-4** **Baixar todas**: gera um `.zip` com as fotos do filtro atual (até 200 por vez; acima disso, pede para filtrar por dia).
- **RF-5** Filtro por dia e por situação no slide.
- **RF-6** Fotos com mais de 90 dias não aparecem (já foram apagadas do armazenamento).

### Foto sem cadastro

- **RF-7** Em "Cadastro e regras", com o Foto Totem, a opção **"Sem cadastro (ambiente de confiança)"** passa a valer também para a foto pelo celular do visitante. O painel mostra o aviso: "Qualquer pessoa com o QR tira a foto. Não cria lead, não manda WhatsApp e não aplica limite por pessoa."
- **RF-8** Pelo celular do visitante, sem cadastro: ao ler o QR a pessoa vai **direto para a câmera**. A jogada é gravada sem lead e sem telefone.
- **RF-9** **Slide sem cadastro (a correção pedida):** quando o slide está ligado e o jogo é sem cadastro, a revisão da foto (logo depois de tirar, antes de usar e enfeitar) mostra uma única caixinha, desmarcada por padrão, com o texto de aceite de tela do jogo ("Aceito que minha foto apareça na tela do totem."). Marcada, a foto entra no slide; desmarcada, não. Vale para a câmera do totem e para o celular do visitante.
- **RF-10** Sem cadastro, o freio contra abuso é o limite por conexão que já existe (`VISITOR_IP_HOURLY_LIMIT`) mais o QR que muda a cada 2 minutos.
- **RF-11** Com cadastro e sem funil escolhido, o painel **não deixa** escolher "Celular do visitante" sem antes escolher o funil, e o celular mostra uma mensagem clara em vez da genérica.

### Não-funcionais

- **RNF-1** A galeria carrega só miniaturas (imagem reduzida ou `loading="lazy"`), nunca as 1080×1920 de uma vez.
- **RNF-2** O `.zip` é montado em streaming no servidor, sem guardar arquivo no disco do container.

## 4. Critérios de aceite

- **CA-1** No Foto Totem com 30 fotos, a visão Fotos mostra 24 na primeira página e 6 na segunda.
- **CA-2** "Tirar do slide" numa foto pela galeria faz ela sumir do slide do totem no próximo ciclo.
- **CA-3** Foto de quem não aceitou aparecer mostra "Não aceitou aparecer" e não tem o botão de pôr no slide.
- **CA-4** Jogo sem cadastro + celular do visitante: ler o QR abre a câmera direto; a foto salva aparece na galeria sem nome.
- **CA-5** Jogo sem cadastro + slide ligado: marcando a caixinha, a foto entra no slide; sem marcar, não entra.
- **CA-6** Jogo sem cadastro: nenhuma jogada cria lead nem manda WhatsApp.
- **CA-7** Usuário de outra empresa que passa o id de um jogo ou de uma foto recebe "não encontrado" na galeria, no baixar e no zip.
- **CA-8** Com cadastro e sem funil, o painel bloqueia "Celular do visitante" até escolher o funil.

## 5. Casos de borda

- **CB-1** Jogadas antigas sem `photoKey` (jogos que não são Foto Totem ou falha no envio) não aparecem na galeria.
- **CB-2** Foto apagada do armazenamento antes de 90 dias (problema do R2): a miniatura mostra "Foto indisponível" em vez de imagem quebrada.
- **CB-3** Dono troca de "Com cadastro" para "Sem cadastro" com o evento rodando: o QR já aberto no celular continua pedindo cadastro até recarregar; o próximo QR já vai direto para a câmera.
- **CB-4** Duas pessoas tirando do slide a mesma foto ao mesmo tempo: a segunda vê a foto já fora do slide (operação idempotente).
- **CB-5** "Baixar todas" com 0 fotos no filtro: botão desabilitado.

## 6. Decisões de design

- **D-1 Sem tabela nova.** A jogada (`PlayRound`) já tem `photoKey`, `screenConsent`, `screenStatus`, `leadId` (opcional) e `playedAt`. A galeria é só uma leitura nova.
- **D-2 Aceite de tela sem dados pessoais.** Sem cadastro, o aceite é da foto, não da pessoa: fica na própria jogada (`screenConsent`), sem nome nem telefone. A LGPD pede um aceite por finalidade; aparecer no slide é uma finalidade e tem caixinha própria.
- **D-3 Sem cadastro não vai para o Instagram.** Publicar exige o aceite de uso de imagem ligado a uma pessoa identificável; sem cadastro, o envio ao Planner fica desligado e o painel avisa.

## 7. Reaproveitamento

- Leitura de jogadas: `listRounds` (`src/app/router/play/games.ts`) — ganha filtro "com foto".
- Mudar a situação no slide: `setRoundScreenStatus` (já usado pela aba Jogadas e pela engrenagem do totem).
- Link da foto: `playPhotoPagePath` e a página `/foto/<id>` existentes.
- Limite por conexão: `hasReachedIpLimit` e `VISITOR_IP_HOURLY_LIMIT`.
- Caixinha de aceite: mesmo texto `photo.screenConsentText` do cadastro rápido.

## 8. Segurança

- Toda leitura da galeria, o baixar e o zip passam pelo escopo da empresa (`findGameInOrg`) e pela permissão de ver o Órbita Play.
- Tirar ou pôr no slide exige permissão de editar o Órbita Play (como hoje).
- Sem cadastro não grava IP em claro: continua só o `ipHash`.
- O slide continua sem nome e sem telefone, com ou sem cadastro.

## 9. Plano de entrega

1. Galeria (RF-1 a RF-6) — só leitura e moderação, sem mudar regra de jogo.
2. Foto sem cadastro e caixinha do slide (RF-7 a RF-10).
3. Bloqueio do "Celular do visitante" sem funil e mensagem clara (RF-11).

Sem migration. Sem função nova no Inngest.

## 10. Changelog

- 2026-12-30 — criada a partir do teste do Foto Totem no tablet da ORBITA HUB.
- 2026-12-30 — implementação. Galeria na aba Jogadas ("Fotos" / "Lista"), rota `play.listGamePhotos` e "Baixar todas" em `/api/play/games/<id>/photos-zip` (ZIP sem compressão montado em fluxo, sem lib nova: `zip-stream.ts`). Sem cadastro pelo celular: o celular pula o cadastro e cria a jogada sem lead. A caixinha do slide ficou na **revisão da foto** (antes de usar), não depois de enfeitar: é a mesma tela para quem enfeita e para quem não enfeita. No telão do celular do visitante, a foto aparece com o aceite de imagem **ou** com o aceite de tela. O servidor recusa salvar "Celular do visitante" com cadastro e sem funil (RF-11).
- 2026-12-31 — revisão do PR #624, com `scripts/play-photo-gallery-check.ts` citando os CA. Telão: não mostra foto tirada do slide pelo dono, e a de quem tirou sem cadastro só aparece se estiver aprovada (com "Aprovar antes", ela entra no slide depois de aprovada, sem passar ao vivo no telão). Totem: vale a última resposta da caixinha, mesmo depois de um envio que falhou. RF-11: o bloqueio vale ao salvar a aba Foto; trocar o cadastro para "rápido" não é barrado, porque o funil só aparece depois da troca, e o celular mostra uma mensagem clara enquanto falta o funil. ZIP: lê a próxima foto só quando o navegador pede (RNF-2). O botão de girar só aparece se houver moldura no outro formato ou se o jogo não usa moldura.
