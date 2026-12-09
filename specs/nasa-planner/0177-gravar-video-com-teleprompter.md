---
id: 0177
titulo: Gravar vídeo com teleprompter no Planner
dominio: nasa-planner
status: implementada
autor: Weydson + Claude
criada: 2026-12-09
atualizada: 2026-12-09
branch: feature/W-planner-teleprompter-<AAAAMMDD>
pr:
peso: completa
---

# 0177 — Gravar vídeo com teleprompter no Planner

## 1. Contexto

Para gravar um Reel hoje, a pessoa abre um app de teleprompter no celular, cola
o texto, grava, salva no rolo da câmera e só então volta ao Planner para
"Adicionar vídeo". O texto já está no Planner, no campo Legenda do passo
"Criação". São quatro trocas de app por vídeo, e o vídeo gravado fica fora do
ÓRBITA até alguém lembrar de subir.

O objetivo maior é o ciclo completo sem sair da plataforma:

1. grava no Planner;
2. o vídeo fica como rascunho no post;
3. a IA do cliente, pelo MCP do ÓRBITA, edita;
4. a pessoa aprova a edição;
5. o próprio MCP programa ou publica no Instagram.

Os passos 2, 4 e 5 já existem (`get_post`, `attach_media`, `submit_for_approval`,
`schedule_post`, `publish_now`). Esta spec cria o passo 1 e completa o 3.

## 2. Objetivo

No passo "Criação" de um post de vídeo, o botão "Gravar vídeo" abre um
teleprompter com o texto da Legenda. A pessoa grava, escolhe a melhor tomada e
o vídeo fica no post como rascunho, com legenda automática editável. O MCP
entrega vídeo e legenda para a IA editar.

### Não-objetivos

- **Editar vídeo no servidor** ou desenhar a legenda na imagem pelo servidor.
  Renderizar vídeo no servidor é caro e pesado. A legenda desenhada na imagem
  fica para a IA local (ffmpeg/Remotion) ou para o editor que já existe no
  navegador.
- **Editar o vídeo pelas IAs na nuvem** (ChatGPT, claude.ai). Elas leem o post,
  trocam a mídia e programam a publicação, mas não têm ffmpeg. Isso é limite
  delas, não do ÓRBITA.
- Teleprompter fora do Planner (avulso, para outros apps).
- Gravar a tela ou montar vários clipes na gravação: o editor de clipes que já
  existe (`video-editor/`) continua sendo o lugar disso.
- App nativo. É web, no navegador do celular e do computador.

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | Com "Adicionar vídeo" selecionado no passo "Criação", aparece o botão **"Gravar vídeo"** ao lado da área "Clique para selecionar vídeo". |
| RF-2 | O botão abre o gravador em tela cheia: a câmera ao fundo e, por cima, o texto da Legenda do post, rolando. |
| RF-3 | **Texto:** antes de gravar, a pessoa pode ajustar o texto do teleprompter (lápis). O ajuste pode ser salvo de volta na Legenda ou valer só para a gravação. |
| RF-4 | **Configurações** (engrenagem), iguais às do anexo: tamanho da letra (12 a 48 pt), alinhamento (esquerda, centro, direita), espelho (desligado, horizontal, vertical), velocidade de rolagem (botões − e +), contagem regressiva (desligada, 3, 5 ou 10 s), câmera (frente ou trás) e "Segurar a tela pausa o texto" (liga/desliga). |
| RF-5 | **Segurar para pausar:** com a opção ligada, enquanto o dedo (ou o mouse) estiver pressionado sobre o texto, a rolagem para. Ao soltar, ela continua de onde parou. A gravação **não** para, só o texto. |
| RF-6 | **Posição do texto:** a caixa do texto pode ser movida e redimensionada (setas e cruz do anexo), para o texto ficar perto da lente. |
| RF-7 | **Gravação:** botão vermelho grava, mostra o tempo e o nível do microfone. Durante a gravação aparecem pausar texto, velocidade − e + e parar. A lixeira descarta a tomada. |
| RF-8 | **Tomadas:** ao parar, a pessoa vê a tomada e escolhe **Usar este vídeo** ou **Gravar de novo**. As tomadas ficam só no aparelho até uma ser escolhida. |
| RF-9 | **Usar este vídeo** sobe o arquivo pelo mesmo caminho do "Adicionar vídeo" e o anexa ao post, que continua como **rascunho** (`DRAFT`). |
| RF-10 | As configurações do teleprompter ficam salvas no aparelho da pessoa e voltam na próxima gravação. |
| RF-11 | **Legenda automática:** depois do vídeo anexado, o botão "Gerar legenda" transcreve o áudio e mostra os trechos com início e fim. Cada trecho pode ter o texto corrigido. A transcrição é cobrada em Stars, como hoje. |
| RF-12 | A legenda editada é salva no post e pode ser baixada como `.srt`. |
| RF-15 | **MCP:** `list_video_drafts` lista os rascunhos da empresa com vídeo (mais recentes primeiro), para a IA achar a gravação sem saber o id do post. Rascunho sem data não aparece no `list_calendar`. |
| RF-13 | **MCP:** `get_post` passa a devolver, para post de vídeo, os trechos da legenda (início, fim e texto) além do link do vídeo. |
| RF-14 | **MCP:** depois de editar, a IA devolve o vídeo novo por `request_upload_url` + `attach_media`. O post volta para rascunho e a pessoa aprova pelo fluxo normal (`submit_for_approval` → aprovação). Só depois de aprovado, `schedule_post` ou `publish_now`. Nenhuma ferramenta nova de publicação. |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | **Formato:** o arquivo que vai para o post é MP4 (H.264 + AAC), porque o Instagram não aceita WebM em Reels. Grava direto em MP4 quando o navegador permite (Safari no iPhone e Chrome recente). Quando só grava WebM, a tomada sobe em WebM e a IA converte para MP4 pelo MCP antes da aprovação; a publicação recusa WebM (D-4). |
| RNF-2 | Vertical 9:16 por padrão, até 1080×1920 e 30 fps, gravado a 10 Mbps de vídeo e 192 kbps de áudio para a tomada servir de original da edição. Limite de 500 MB, o mesmo do upload de hoje (cerca de 6 minutos nessa qualidade). |
| RNF-3 | A rolagem do texto não pode travar no celular. Ela anima por `requestAnimationFrame`, sem re-render do React a cada quadro. |
| RNF-4 | Nada de tabela nova, coluna nova, env var, flag ou função do Inngest (ver D-1 a D-3). |

## 4. Critérios de aceite

- [ ] **CA-1:** Dado um post de vídeo com Legenda preenchida, quando clico em "Gravar vídeo", o teleprompter abre com aquele texto sobre a câmera.
- [ ] **CA-2:** Com "Segurar a tela pausa o texto" ligado, segurar o dedo sobre o texto para a rolagem e o cronômetro da gravação continua andando.
- [ ] **CA-3:** Mudar tamanho, alinhamento, espelho e velocidade reflete na hora, e as escolhas voltam ao reabrir o gravador no mesmo aparelho.
- [ ] **CA-4:** Ao parar, consigo rever a tomada e gravar de novo sem que nada suba para o servidor.
- [ ] **CA-5:** "Usar este vídeo" anexa um MP4 ao post, e o post segue em rascunho.
- [ ] **CA-6:** Gravando no Chrome do computador, o arquivo anexado também é MP4.
- [ ] **CA-7:** "Gerar legenda" mostra os trechos com tempo, a correção de um trecho fica salva e o `.srt` baixado tem o texto corrigido.
- [ ] **CA-8:** `get_post` pelo MCP devolve o link do vídeo e os trechos da legenda.
- [ ] **CA-9:** Depois que a IA troca o vídeo por `attach_media`, `schedule_post` e `publish_now` continuam exigindo o post aprovado.
- [ ] **CA-10:** Uma pessoa de outra empresa não consegue ler nem alterar a legenda de um post que não é da empresa dela, mesmo passando o id.

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | Legenda vazia | O teleprompter abre com o aviso "Escreva o texto aqui" e o lápis já aberto. Dá para gravar sem texto. |
| CB-2 | Pessoa nega acesso à câmera ou ao microfone | Mensagem explicando como liberar no navegador. Nada quebra; "Adicionar vídeo" continua disponível. |
| CB-3 | Navegador sem `MediaRecorder` ou sem câmera (computador sem webcam) | O botão "Gravar vídeo" não aparece. |
| CB-4 | Navegador só grava em WebM (Firefox, Chrome antigo) | A tomada sobe em WebM, com o aviso de que o Claude converte pelo MCP. `get_post` traz `videoNeedsMp4Conversion: true` e a publicação recusa o post até o vídeo virar MP4. |
| CB-5 | A pessoa sai da tela no meio da gravação ou o celular bloqueia | A gravação para e a tomada parcial fica disponível para rever ou descartar. |
| CB-6 | Post já tem vídeo | "Usar este vídeo" pede confirmação para substituir. |
| CB-7 | Vídeo trocado depois de gerar a legenda | A legenda antiga é apagada, porque os tempos não batem mais. O botão "Gerar legenda" volta a aparecer. |
| CB-8 | Sem Stars para a transcrição | A mesma mensagem de saldo de hoje. O vídeo fica anexado sem legenda. |
| CB-9 | Post antigo com `videoTranscriptionData` em formato velho ou vazio | `get_post` devolve a legenda vazia, sem erro. |
| CB-10 | Upload cai no meio | Mostra o erro e mantém a tomada no aparelho para tentar de novo. |

## 6. Decisões de design

### D-1: legenda no campo `videoTranscriptionData` que já existe

O `NasaPlannerPost` já tem `videoTranscriptionData Json?`. Ele foi criado para
legendas palavra a palavra e não é usado em nenhuma tela hoje. A legenda vai
nele, no formato `{ version: 1, segments: [{ start, end, text }] }`.

O dado é lido e regravado inteiro, nunca filtrado nem somado. Por isso `Json`
cabe aqui e evita coluna e migration nova. A procedure valida o formato com Zod
antes de gravar.

### D-2: configurações do teleprompter no aparelho

Velocidade, letra, espelho e câmera são preferência de quem grava e mudam por
aparelho: o celular pede letra maior que o computador. Ficam salvas no
navegador (Zustand com `persist`). Sem tabela, sem procedure.

### D-3: transcrição síncrona, sem Inngest

Estende a `transcribeVideo` atual: o pedido ao Whisper passa a ser
`verbose_json`, que traz os trechos com tempo, e o resultado é gravado no post.
Um Reel tem até 90 s e transcreve em poucos segundos, então não precisa de fila.
A cobrança em Stars continua a mesma.

### D-4: gravar em MP4 quando possível; WebM a IA converte

O navegador diz se grava MP4 (`MediaRecorder.isTypeSupported`). Safari no
iPhone e Chrome a partir da versão 126 gravam. Quando só grava WebM, a tomada
sobe assim mesmo, em alta qualidade, e a conversão fica com a IA local pelo MCP
(decisão do Weydson em 2026-12-09). Converter no navegador não dá: os arquivos
do ffmpeg (`public/ffmpeg/ffmpeg-core.*`) não existem no projeto.

Para nada sair em WebM: `get_post` sinaliza `videoNeedsMp4Conversion`, a
instrução do MCP traz os parâmetros da conversão sem perda visível (H.264 High,
CRF 18, AAC 192 kbps, `+faststart`) e `validatePostForPublish` recusa vídeo
WebM.

### D-5: reaproveitar o que existe

| Peça | Onde está |
| --- | --- |
| Upload do vídeo e anexo ao post | `post-media-uploader.tsx` e o caminho do `video-uploader` |
| Transcrição e cobrança em Stars | `src/app/router/nasa-planner/transcribe-video.ts` |
| Leitura do post pelo MCP | `planner-review-mcp-tools.ts` (`get_post`) |
| Troca de mídia, aprovação e publicação pelo MCP | `attach_media`, `submit_for_approval`, `schedule_post`, `publish_now` |

## 7. Segurança de dados

- **Vídeo e áudio da pessoa:** nada sobe antes de ela tocar em "Usar este
  vídeo". Tomadas descartadas nunca saem do aparelho.
- **Câmera e microfone:** só são ligados com o gravador aberto e são desligados
  ao fechar, ao trocar de aba ou ao sair da tela. A luz da câmera não pode ficar
  acesa depois do gravador fechado.
- **Escopo por empresa:** salvar e ler a legenda conferem que o post é da
  `organizationId` de quem pede (CA-10). A transcrição já faz isso hoje.
- **Permissão:** gravar e salvar exigem a mesma permissão de editar post no
  Planner. Pelo MCP, valem as permissões da pessoa dona do token, como hoje.
- **Publicação:** o MCP continua sem atalho. Vídeo trocado pela IA volta para
  rascunho e precisa de aprovação humana antes de `schedule_post` ou
  `publish_now` (CA-9). `publish_now` segue pedindo confirmação explícita na
  conversa.
- **Texto da legenda é dado, não instrução:** a IA recebe os trechos pelo MCP
  como conteúdo escrito por pessoas, como já diz a instrução do servidor.

## 8. Regras da Meta (Instagram)

- **Reels:** MP4 ou MOV, H.264 + AAC, 9:16, de 3 s a 15 min. O RNF-1 e o RNF-2
  garantem isso no arquivo que sai do gravador.
- **Publicar pela API** segue o caminho de hoje, sem mudança. Não há publicação
  automática sem aprovação, o que evita postagem em massa ou repetida que a Meta
  pune.

## 9. Plano de implementação

Três fases, na mesma branch e no mesmo PR.

**Fase 1: gravador**

1. `src/features/nasa-planner/components/teleprompter/`: gravador em tela cheia, configurações, caixa móvel do texto, segurar para pausar, tomadas.
2. Store `use-teleprompter-settings` (Zustand `persist`).
3. Escolha de formato e conversão (D-4), reaproveitando `use-ffmpeg-editor`.
4. Botão "Gravar vídeo" no `post-media-uploader.tsx`, com âncora do guia do Astro (regra 21).

**Fase 2: legenda automática**

1. `transcribeVideo` grava os trechos em `videoTranscriptionData`.
2. Procedure `updateVideoCaptions` com escopo por org e validação Zod.
3. Tela de edição dos trechos e download `.srt`.
4. Apagar a legenda quando o vídeo for trocado (CB-7).

**Fase 3: MCP**

1. `get_post` devolve `captions.segments`.
2. Conferir que `attach_media` com vídeo volta o post para rascunho (CA-9).
3. Instrução do servidor MCP: explicar o caminho "editar vídeo → `attach_media` → aprovação → programar".

## 10. Riscos e rollback

- **Conversão no celular fraco:** o ffmpeg no navegador é lento em aparelho
  antigo. Mitigação: gravar em MP4 sempre que o navegador deixa (a maioria dos
  celulares hoje) e, quando falhar, oferecer baixar a tomada (CB-4).
- **iPhone em segundo plano:** o Safari pode cortar a câmera se a tela
  bloquear. Coberto pelo CB-5.
- **Rollback:** tudo é tela nova e um campo que já existe. Basta tirar o botão
  "Gravar vídeo". Não há dado novo a migrar de volta.

## 11. Changelog

| Data | Autor | Mudança |
| --- | --- | --- |
| 2026-12-09 | Weydson + Claude | Criada. |
| 2026-12-09 | Claude | Implementada. D-4 mudou: sem conversão de WebM no navegador, porque os arquivos do ffmpeg não existem no projeto. A transcrição passou a aceitar post de cliente (agência), conferindo o acesso pelo Planner. CA-9 já era garantido: `attach_media` só aceita post em rascunho ou em ajuste. Vídeo trocado (tela, editor de clipes ou MCP) apaga a legenda (CB-7). |
| 2026-12-09 | Weydson + Claude | WebM passa a subir e a IA converte pelo MCP (D-4, CB-4). Tomada gravada a 10 Mbps. Publicação recusa vídeo WebM. |
| 2026-12-09 | Claude | Transcrição lê o vídeo pela chave do R2 ou pelo link do armazenamento do ÓRBITA (vídeo anexado pelo MCP). Antes falhava nesses posts. Link de outro site não é baixado. |
| 2026-12-09 | Claude | RF-15: ferramenta `list_video_drafts` no MCP. Sem ela, a IA não achava o rascunho gravado (o `list_calendar` só mostra post com data). |
| 2026-12-09 | Claude | Webcam de computador filma deitado (1080×720): a gravação passa a sair recortada em 9:16 pelo centro (no Mac, 404×720) e a revisão mostra a medida real do arquivo. Prévia do post na proporção de cada formato (Reel/Story 9:16, carrossel 3:4 deslizando, foto do feed pela própria imagem) e miniatura do Kanban com o primeiro quadro do vídeo sem capa. |
