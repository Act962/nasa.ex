---
id: 0211
titulo: Órbita Play — Foto Totem com webcam e com o celular do visitante
dominio: play
status: aprovada
peso: completa
autor: Weydson (pedido) · Claude (spec)
data: 2026-12-29
relacionadas: [0204, 0206, 0208]
---

# 0211 — Câmeras do Foto Totem

## 1. Problema

O Foto Totem (spec 0206) só usa a câmera do próprio aparelho, frontal ou traseira. Dois casos ficam de fora:

- **Totem sem câmera.** O Weydson tem um totem assim e vai pôr uma webcam USB em cima dele. Hoje o jogo não deixa escolher qual câmera usar: se o Chrome pegar a câmera errada (ou nenhuma), não há o que fazer.
- **Eventos com muita gente.** O celular do visitante é a câmera que ele já tem na mão. Ele lê um QR no totem, tira a foto no próprio celular, com a moldura, e a foto aparece no telão. Não há celular da empresa para fixar e nada a mais para levar.

Fixar um celular da empresa no totem foi descartado: risco de furto e de queda. Para o totem sem câmera, a resposta é a webcam.

## 2. O que já existe e será reaproveitado

- Fluxo do Foto Totem (0206): cadastro com aceite de imagem, moldura, contagem, revisão, montagem da foto no navegador, envio de um JPEG, página do QR `/foto/<id>`, WhatsApp, post na fila do Planner e expiração em 90 dias.
- Envio da foto (`uploadTotemPhoto`): mesmo destino no R2, mesmas regras (só JPEG, até 4 MB, uma foto por jogada).
- Aparelho vinculado e ajustes do totem com senha (0204/0208).
- Tempo real pelo Pusher, já usado no Bingo e na Adedonha (0205).
- Cadastro rápido e por formulário, limites por telefone e por conexão do modo online (0207).
- Segredo de jogada (`accessTokenHash`) do modo online (0207), que prende a jogada ao navegador que fez o cadastro.

## 3. Proposta

Um ajuste novo no jogo, **"Câmera"**, na aba Foto, com duas opções:

| Opção | Quem tira a foto | Quando usar |
| --- | --- | --- |
| **Câmera do aparelho** (padrão, como hoje) | O próprio totem, celular ou tablet: câmera embutida ou webcam USB | Totem com câmera, totem com webcam |
| **Celular do visitante** | O celular de quem vai sair na foto | Eventos, filas, totem sem câmera |

### 3.1 Câmera do aparelho: escolher a câmera (webcam)

- Nos **ajustes do totem** (engrenagem com a senha do jogo), um campo **"Câmera"** lista as câmeras que o navegador encontra, pelo nome (ex.: "Câmera frontal", "HD Webcam C920").
- A escolha fica guardada **no próprio aparelho** (`localStorage`), porque cada totem tem as suas câmeras. O jogo não guarda isso no banco.
- Se a câmera escolhida sumir (webcam desligada), o totem usa a primeira disponível e mostra "Webcam não encontrada, usando outra câmera" nos ajustes.
- Sem câmera nenhuma: a tela continua como hoje ("Este aparelho está sem câmera"), e o aviso passa a sugerir **ligar uma webcam ou usar "Celular do visitante"**.
- "Espelhar a imagem" continua valendo para a câmera escolhida.

### 3.2 Celular do visitante

**No totem:**

1. A tela inicial mostra a capa do jogo e um **QR grande**: "Aponte a câmera do seu celular para tirar sua foto".
2. Quando o visitante termina, o totem mostra **a foto dele no telão** por alguns segundos (padrão 15 s) e volta ao QR.
3. Se várias pessoas tirarem foto ao mesmo tempo, as fotos entram numa fila e aparecem uma de cada vez.

**No celular do visitante:**

1. Abre a página do jogo pelo QR. Sem baixar nada.
2. Faz o cadastro (rápido ou formulário), com o aceite de uso de imagem. O texto do aceite diz que **a foto pode aparecer no telão do evento**.
3. A câmera do celular abre com a moldura por cima, contagem 3-2-1, revisão ("Usar esta foto" ou "Tirar de novo"), como no totem.
4. A foto é montada no celular e enviada. O celular mostra a foto pronta e, conforme o ajuste, o botão "Baixar foto".

### 3.3 Onde aparece cada coisa (só em "Celular do visitante")

Na câmera do aparelho existe uma tela só, então estes ajustes não aparecem.

| Ajuste | Opções | Padrão |
| --- | --- | --- |
| **Foto pronta aparece em** | Celular · Telão · Os dois | Os dois |
| **Baixar a foto** | Botão no celular · QR no telão · Os dois | Botão no celular |

- **A moldura sai sempre na foto final**, em qualquer tela. Enquanto o visitante enquadra, a moldura aparece no celular, que é onde está a câmera. O telão não mostra o vídeo ao vivo (ver seção 10).
- "QR no telão" mostra, junto com a foto, o QR da página `/foto/<id>` (como hoje).

### 3.4 Painel (aba "Foto")

- "Câmera": Câmera do aparelho · Celular do visitante.
- Em "Celular do visitante": tempo da foto no telão (5 a 60 s), os dois ajustes da seção 3.3 e o limite de fotos por telefone (padrão 1 por jogo; pode ser 1 por dia).
- A prévia do painel mostra o totem com o QR (celular do visitante) ou com a câmera (câmera do aparelho).

## 4. Modelo de dados

**Sem tabela nova e sem migration de tabela.**

- Ajustes novos na configuração do jogo (`settings.photo`, que já existe): `cameraSource` ("DEVICE" | "VISITOR_PHONE"), `screenSeconds`, `showResultOn` ("PHONE" | "SCREEN" | "BOTH"), `downloadOn` ("PHONE" | "SCREEN" | "BOTH"). Valores ausentes caem no padrão (jogos antigos continuam em "Câmera do aparelho").
- A jogada do celular do visitante usa o canal `ONLINE` que já existe, **com o aparelho preenchido** (`deviceId`). É isso que diz "esta foto vai para o telão deste totem".
- A câmera escolhida no totem fica só no navegador do aparelho.

## 5. O código do QR no telão

O QR leva a um endereço com um **código curto que muda a cada 2 minutos** (`/jogo/<gameId>?t=<código>`):

- O código é calculado no servidor a partir do aparelho, do jogo e da janela de tempo (HMAC com segredo do servidor). **Não precisa de tabela**: o servidor recalcula e compara. Vale a janela atual e a anterior, para quem leu o QR no último segundo.
- O totem pede o código ao servidor e redesenha o QR quando ele muda.
- Sem código válido, a página mostra "Leia o QR no totem do evento" e não deixa tirar foto para o telão.

**Por quê:** um link fixo poderia ser compartilhado num grupo, e qualquer pessoa, de casa, mandaria uma foto para o telão de um evento ao vivo. Com o código que muda, só quem está diante do totem consegue.

## 6. Segurança

- **Telão é público.** Uma foto imprópria aparece para todo mundo. Proteções:
  - só entra no telão quem leu o QR há menos de 2 minutos (seção 5);
  - limite de fotos por telefone e por conexão (os do modo online, 0207);
  - o **responsável pode esconder a foto que está no telão** pela engrenagem, com a senha, e esconder também a tira do QR;
  - cada foto fica no máximo o tempo configurado no telão.
  - Moderação automática (detectar nudez) fica fora desta spec; se for preciso, entra como próxima etapa.
- **Foto do visitante:** só o celular que fez o cadastro envia a foto daquela jogada (segredo da jogada, 0207). Mesmo limite de hoje: só JPEG, até 4 MB, uma foto por jogada.
- **Canal do telão:** o evento em tempo real leva só o id da jogada e o link da foto. Nunca leva nome, telefone nem e-mail. O telão mostra só a foto.
- **Escopo:** a jogada só vai para o telão de um aparelho da mesma empresa e que tenha o jogo liberado (0208). Código de outro aparelho ou de outra empresa é recusado.
- **LGPD:** o aceite de imagem continua obrigatório. Sem ele, a foto não vai para o telão, para o Instagram nem para o Planner; o visitante só baixa a dele. As fotos seguem a mesma expiração de 90 dias da pasta `play-photos/`.

## 7. Regras da Meta

Nada muda no WhatsApp nem no Instagram: a foto segue as mesmas regras da 0206 (aviso só com aceite de contato, número oficial do funil, post sempre na fila de aprovação do Planner).

## 8. Requisitos

- **RF-1** O jogo tem o ajuste "Câmera" com as duas opções; jogos antigos ficam em "Câmera do aparelho".
- **RF-2** Nos ajustes do totem, o responsável escolhe a câmera entre as que o aparelho encontrar; a escolha fica no aparelho.
- **RF-3** Se a câmera escolhida não existir mais, o totem usa outra e avisa nos ajustes.
- **RF-4** Em "Celular do visitante", o totem mostra o QR com código que muda a cada 2 minutos.
- **RF-5** O celular do visitante faz cadastro, aceite e foto com moldura, e envia a foto para a jogada dele.
- **RF-6** O telão mostra a foto pronta pelo tempo configurado, em fila, e volta ao QR.
- **RF-7** "Foto pronta aparece em" e "Baixar a foto" controlam o que o celular e o telão mostram.
- **RF-8** O responsável esconde a foto atual do telão pela engrenagem.

## 9. Critérios de aceite

- **CA-1** Totem com webcam USB: o responsável escolhe a webcam nos ajustes e a foto sai dela; depois de recarregar a página, a escolha continua.
- **CA-2** Webcam desligada: o totem usa outra câmera e mostra o aviso; sem câmera nenhuma, mostra a sugestão de webcam ou celular do visitante.
- **CA-3** Celular do visitante: lendo o QR, a pessoa tira a foto no celular e ela aparece no telão em até 5 s.
- **CA-4** Código vencido (QR lido há mais de 4 minutos) não deixa enviar foto para o telão.
- **CA-5** O evento em tempo real e a tela do telão não contêm nome, telefone nem e-mail.
- **CA-6** Duas fotos enviadas ao mesmo tempo aparecem uma depois da outra.
- **CA-7** Sem aceite de imagem, a foto não aparece no telão nem vai para o Planner, mas o visitante consegue baixar.
- **CA-8** Com "Baixar a foto = QR no telão", o celular não mostra o botão e o telão mostra o QR junto com a foto (e o inverso).
- **CA-9** "Esconder foto" pela engrenagem tira a foto do telão na hora.
- **CA-10** Jogo antigo, sem o ajuste novo, continua funcionando como hoje.

## 10. Fora de escopo

- **Vídeo ao vivo do celular no telão.** Exigiria ligação direta entre os aparelhos (WebRTC) e falha com frequência em Wi-Fi de evento e 4G. A foto pronta resolve o que importa.
- Celular da empresa fixado no totem como câmera (descartado pelo risco de furto e queda).
- Moderação automática de imagem.
- Filtros, figurinhas, GIF e impressão (já fora na 0206).

## 11. Custo e riscos

- **Custo:** sem tabela, sem Inngest, sem cron, sem variável nova. Um evento do Pusher por foto enviada.
- **Risco 1 — foto imprópria no telão:** mitigado pelo código que muda, limites e botão de esconder (seção 6). Continua existindo; o responsável precisa estar por perto.
- **Risco 2 — nome da câmera:** alguns navegadores só mostram o nome das câmeras depois da primeira permissão. A lista aparece depois que o totem pedir a câmera uma vez.
- **Risco 3 — internet do celular:** se o visitante não tiver sinal, a foto não chega. O celular mostra "Sem conexão, tentando de novo" e reenvia.

## 12. Ordem de entrega

1. Escolha da câmera (webcam) nos ajustes do totem. Resolve o totem sem câmera e pode ir sozinha.
2. Celular do visitante: código do QR, página do celular, telão com fila, ajustes de onde aparece.

## Changelog

- 2026-12-29 — criada a partir do pedido do Weydson: câmera do aparelho, webcam no totem sem câmera, celular do visitante para eventos, e onde aparecem a moldura, a foto e o download.
- 2026-12-29 — implementação, com estas diferenças: (1) o telão pergunta ao servidor a cada 3 s pelo QR da vez e pelas fotos novas, em vez de um evento do Pusher (mais simples, sem canal novo, e cumpre os 5 s do CA-3); (2) no celular do visitante o cadastro é sempre o rápido (nome, telefone e aceites), porque é ele que dá o telefone do limite e o aceite de imagem; (3) a página do celular é `/foto-celular/<jogo>?p=<passe>`; (4) o limite por conexão é de 120 cadastros por hora, mais alto que o do link online, por causa do Wi-Fi de evento; (5) "Esconder a foto do telão" fica nos ajustes do totem, que pedem a senha do jogo.
- 2026-12-30 — revisão do PR #621: cadastro repetido em até uma hora grava os aceites novos (quem recusou o uso de imagem não segue com o aceite antigo) e leva a foto ao totem do QR lido. O celular não consulta o jogo de novo depois de aberto, porque o passe do QR vence e a tela era perdida. Limite por rede: 1.000 cadastros por hora.
