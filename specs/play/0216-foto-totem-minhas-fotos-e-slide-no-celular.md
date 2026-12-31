---
id: 0216
titulo: Foto Totem — "Minhas fotos" no celular, cadastro uma vez só, salvar com um toque e slide no modo celular
dominio: play
status: aprovada
autor: Weydson (Claude)
criada: 2026-12-31
atualizada: 2026-12-31
branch: feature/W-play-minhas-fotos-20261231
pr:
peso: completa
---

# 0216 — Foto Totem: "Minhas fotos", cadastro uma vez só, salvar com um toque e slide no modo celular

## 1. Contexto

No teste em produção do Foto Totem da ORBITA HUB (31/12/2026, iPhone, modo "Celular do visitante"), apareceram quatro problemas:

1. **O slide não aparece no totem.** As duas fotos do teste estão gravadas e marcadas "no slide", mas no modo "Celular do visitante" o totem só mostra o QR e cada foto nova **uma vez**, no momento em que ela chega. O slide do totem parado (spec 0213) é desligado de propósito nesse modo (`totem-app.tsx`: `!isVisitorPhone`). Se a página do totem foi aberta depois da foto, ela nem aparece uma vez.
2. **Salvar a foto leva três toques e duas telas.** "Baixar foto" no celular abre a página `/foto/<id>`, que tem outro "Baixar foto". No iPhone esse segundo toque só abre a imagem, porque o Safari ignora o `download` em imagem de outro domínio (R2), e a pessoa ainda precisa usar "Compartilhar → Salvar imagem".
3. **Quem volta faz o cadastro de novo.** Cada QR lido pede nome, telefone e aceites outra vez, mesmo para quem acabou de se cadastrar.
4. **O visitante não controla as próprias fotos.** Só o dono do jogo tira uma foto do slide (galeria da spec 0215). Quem aceitou aparecer na tela não consegue desfazer o aceite.

## 2. Objetivo

No celular do visitante: cadastro uma vez só por jogo, uma área "Minhas fotos" para rever, salvar com um toque, tirar do slide ou apagar as próprias fotos. No totem: o slide das fotos aprovadas também no modo "Celular do visitante".

### Não-objetivos

- Não é uma conta de usuário: o visitante é reconhecido por uma chave guardada no navegador dele, por jogo. Trocar de celular, de navegador ou limpar o navegador começa do zero.
- Não dispensa o QR para foto **nova**: continua exigindo o QR do totem, que muda a cada 2 minutos (prova de que a pessoa está no evento).
- Não muda a retenção de 90 dias nem o envio ao Planner/Instagram.
- Sem tabela nova, sem cron, sem Inngest.

## 3. Requisitos

### Slide no modo celular do visitante

- **RF-1** Com "Celular do visitante" e o slide ligado, o totem parado passa o slide das fotos do jogo com as mesmas regras do modo câmera (`listSlideshowPhotos`: aceite de tela, aprovação, período e tempo por foto).
- **RF-2** Durante o slide, o QR para tirar foto fica sempre à vista, menor, num canto da tela. Tocar no totem não é necessário: o visitante só lê o QR.
- **RF-3** Foto nova que chega (fluxo de hoje, `listScreenPhotos`) aparece na frente do slide pelo tempo configurado; depois o slide continua.

### Cadastro uma vez só

- **RF-4** Na primeira foto, o celular gera uma **chave do visitante** (aleatória, 32 bytes), guarda no navegador por jogo e manda ao servidor, que grava só o hash na jogada (`PlayRound.visitorKeyHash`).
- **RF-5** Nas próximas vezes em que o mesmo navegador ler o QR do mesmo jogo, o servidor reaproveita o cadastro da última jogada daquela chave (lead, telefone e aceites) e o celular vai **direto para a câmera**, sem pedir os dados de novo.
- **RF-6** O limite de jogadas por pessoa (`playLimit`) continua valendo pelo telefone reaproveitado. Jogo "Sem cadastro" segue sem limite por pessoa.
- **RF-7** Na tela da câmera, o visitante que voltou vê "Não é você? Fazer outro cadastro", que apaga a chave do navegador e mostra o cadastro.

### Minhas fotos

- **RF-8** O celular ganha a tela **"Minhas fotos"**: as fotos daquela chave no jogo, mais recentes primeiro, dentro dos 90 dias. Abre pelo botão na tela da câmera e pelo link salvo, **sem precisar do QR**.
- **RF-9** Em cada foto: **Salvar no celular**, **Tirar do slide** / **Pôr no slide** e **Apagar**.
- **RF-10** "Tirar do slide" grava `screenStatus = HIDDEN` e tira a foto também do telão. "Pôr no slide" só aparece se a pessoa aceitou aparecer na tela; volta à regra de aprovação do jogo (direto = no slide; "Aprovar antes" = aguardando o dono).
- **RF-11** "Apagar" pede confirmação, apaga o arquivo do R2 e limpa a foto da jogada (`photoKey = null`). A foto some da galeria do dono, do slide e da página `/foto/<id>`. A jogada continua (lead e prêmio não mudam).

### Salvar com um toque

- **RF-12** Um botão só, **"Salvar no celular"**, no fim da foto, em "Minhas fotos" e na página `/foto/<id>`:
  - se o navegador sabe compartilhar arquivo (iPhone e a maioria dos Android), abre a janela do próprio celular com a foto já anexada, onde está "Salvar imagem";
  - senão, baixa o arquivo direto.
- **RF-13** A imagem é lida por uma rota do próprio Órbita (`/api/play/photos/<roundId>/file`), para o navegador aceitar o arquivo (o R2 é outro domínio). A rota só entrega foto com `photoKey`, dentro da retenção.
- **RF-14** O botão "Baixar foto" do fim da foto deixa de abrir a página `/foto/<id>` no celular: salva ali mesmo. A página continua existindo para o QR do telão.

### Não-funcionais

- **RNF-1** "Minhas fotos" pagina de 24 em 24 e não carrega as fotos de outras pessoas.
- **RNF-2** A rota do arquivo responde com cache curto e sem nome ou telefone no nome do arquivo (`foto-<data>.jpg`).

## 4. Critérios de aceite

- **CA-1** Celular do visitante, slide ligado: com o totem parado, as fotos aprovadas passam em slide e o QR continua visível no canto.
- **CA-2** Foto nova chega durante o slide: aparece na frente e o slide volta depois.
- **CA-3** Cadastro feito uma vez: ao ler o QR de novo no mesmo celular, abre direto a câmera.
- **CA-4** Jogo "Uma vez por pessoa": o visitante que voltou recebe "Você já participou", como hoje.
- **CA-5** "Minhas fotos" mostra só as fotos daquele celular; outra chave ou outro jogo não vê nada.
- **CA-6** "Tirar do slide" tira do slide do totem e do telão; "Pôr no slide" volta conforme a aprovação do jogo.
- **CA-7** "Apagar" remove a foto do R2, da galeria do dono e da página `/foto/<id>`.
- **CA-8** iPhone: "Salvar no celular" abre a janela com "Salvar imagem" em um toque. Android: salva ou abre a janela em um toque.
- **CA-9** "Não é você?" apaga a chave e pede o cadastro de novo.

## 5. Casos de borda

- **Fotos antigas, sem chave:** as tiradas antes desta spec não aparecem em "Minhas fotos" de ninguém. Seguem na galeria do dono.
- **Navegador limpo ou anônimo:** começa do zero (novo cadastro, "Minhas fotos" vazio).
- **Dois celulares da mesma pessoa:** cada um tem a sua chave e as suas fotos.
- **Dono do jogo trocou de "Sem cadastro" para cadastro:** quem voltou com chave de uma jogada sem lead faz o cadastro uma vez.
- **Dono tirou a foto do slide:** o visitante vê "Fora do slide" e pode pôr de volta só se tiver aceite; com "Aprovar antes", volta para aguardando.
- **Foto apagada enquanto passa no slide:** o slide pula para a próxima (o link some na próxima atualização).
- **Navegador sem compartilhar arquivo e sem baixar (raro):** mostra a foto com "toque e segure para salvar", como hoje.

## 6. Decisões de design

- **D-1 Chave no navegador, não conta:** é o menor caminho sem login e sem SMS. A chave é aleatória e só o hash fica no banco (mesmo padrão do segredo da jogada online, spec 0207).
- **D-2 QR para foto nova continua:** sem ele, quem tem a chave poderia mandar fotos para o telão de casa.
- **D-3 Uma coluna, sem tabela:** `PlayRound.visitorKeyHash` (texto, opcional) com índice `(gameId, visitorKeyHash)`. O "visitante" não tem ciclo de vida próprio: é o conjunto de jogadas com a mesma chave.
- **D-4 Salvar pelo compartilhar do celular:** o Safari não deixa site gravar direto nas Fotos; a janela do sistema é o caminho de um toque. Por isso a imagem passa pela rota do próprio Órbita.
- **D-5 Apagar de verdade:** a pessoa pediu para tirar a foto dela; guardar o arquivo seria contra o que ela escolheu (LGPD).

## 7. Reaproveitamento

- Slide: `PhotoSlideshowOverlay` e `listSlideshowPhotos` (spec 0213) — só deixam de ser desligados no modo celular.
- Telão ao vivo: `VisitorPhotoScreen` e `listScreenPhotos` (spec 0211).
- Situação no slide: `setScreenStatus` e `markScreenStatusAfterPhoto` (specs 0213 e 0215).
- Foto: `savePlayPhoto`, `getPublicMediaUrl`, `loadPublicPlayPhoto`, cliente `S3` (`@/lib/s3-client`).
- Segredo e hash: padrão de `play-secrets.ts` e do acesso online (spec 0207).
- Limite por conexão: `VISITOR_IP_HOURLY_LIMIT`.

## 8. Segurança

- **"Minhas fotos" só com a chave:** 32 bytes aleatórios; o servidor compara o hash. Sem a chave não há como listar fotos de ninguém, e as rotas filtram por jogo e por chave.
- **Nada pessoal na tela:** "Minhas fotos" não mostra nome nem telefone; o cadastro reaproveitado fica só no servidor.
- **Apagar e tirar do slide** só valem para fotos da mesma chave.
- **Rota do arquivo:** entrega só a imagem, sem dados da jogada, e respeita os 90 dias. Quem tem o id da foto já tinha acesso pela página `/foto/<id>`; o risco não aumenta.
- **Limite por IP** já existente continua valendo para as rotas novas.
- **Chave por jogo:** a chave de um jogo não abre fotos de outro jogo nem de outra empresa.

## 9. Plano de entrega

1. Slide no modo celular (RF-1 a RF-3) — só tela.
2. Coluna `visitorKeyHash` e migration (só acrescenta).
3. Cadastro uma vez só (RF-4 a RF-7).
4. Rota do arquivo e "Salvar no celular" (RF-12 a RF-14).
5. "Minhas fotos" com tirar do slide e apagar (RF-8 a RF-11).
6. Guia do Astro, lint e teste na porta 3000 (iPhone e Android pelo navegador de teste).

Depois do deploy: a migration roda na subida e só acrescenta uma coluna. Sem função nova no Inngest e sem variável nova.

## 10. Changelog

- 2026-12-31 — criada a partir do teste em produção na ORBITA HUB (slide ausente no modo celular, três toques para salvar no iPhone, cadastro repetido).
- 2026-12-31 — implementação: slide no telão do modo celular (QR no canto), chave do visitante (`visitor_key_hash`, migration `20261231120000_play_round_visitor_key`), cadastro reaproveitado, "Minhas fotos" em `/foto-celular/<jogo>/minhas`, rota `/api/play/photos/<id>/file` e botão "Salvar no celular".
