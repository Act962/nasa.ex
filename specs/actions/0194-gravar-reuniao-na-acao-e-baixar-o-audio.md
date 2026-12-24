---
id: 0194
titulo: Gravar reunião longa na ação e baixar o áudio para a IA de fora
dominio: actions
status: implementada
autor: Weydson (com Claude)
criada: 2026-12-24
atualizada: 2026-12-24
branch: feature/W-workspace-audio-descricao-acao-20261224
pr: https://github.com/Act962/nasa.ex/pull/617
peso: completa
---

# 0194 — Gravar reunião longa na ação e baixar o áudio para a IA de fora

## 1. Contexto

A equipe quer gravar reuniões inteiras (até ~2h) dentro da ação do Workspace e
depois levar o áudio para o ChatGPT ou o Claude, que transcrevem e dividem as
tarefas, prazos e responsáveis. **A transcrição e a divisão das tarefas são feitas
fora do ÓRBITA, por decisão do produto.** O ÓRBITA só precisa gravar sem perder a
reunião e entregar o arquivo.

O que já existe (mesma branch, antes desta spec):

- Microfone na barra da descrição da ação e no modal "Criar uma nova ação":
  grava, guarda o áudio nos anexos (`Action.attachments`, Json) e transcreve
  áudio curto com a OpenAI (`action.transcribeAudio`).
- Player do áudio nos anexos, com botão **Baixar**.
- Gravador `SendAudio` (`tracking-chat`), reaproveitado.
- MCP do ÓRBITA com `workspace_create_action`, `workspace_update_people`,
  `workspace_add_checklist_item` (spec 0143): a IA de fora já consegue criar os
  cards depois de transcrever.

O que **não** aguenta 2h hoje:

1. **Tamanho**: `/api/s3/upload` e `/upload-direct` recusam acima de 20 MB. O
   navegador grava voz a ~64 kbps (webm) → 2h ≈ 57 MB. No iPhone (AAC) é parecido.
2. **Perda**: a gravação fica só na memória da aba até o fim. Fechou a aba,
   recarregou ou o celular matou a página → reunião perdida.
3. **Tela apagando**: no iPhone e em muitos Android, tela bloqueada pausa ou
   mata a gravação.
4. **Transcrição interna**: a OpenAI aceita até 25 MB por arquivo e cobra por
   minuto. Para reunião longa ela não deve disparar sozinha.

## 2. Objetivo

Gravar uma reunião de até 2h na ação sem risco de perder o áudio, salvá-la nos
anexos e deixar baixar o arquivo com um clique para enviar ao ChatGPT ou ao Claude.

### Não-objetivos

- Transcrever ou dividir tarefas de reunião longa dentro do ÓRBITA (fica na IA de fora).
- Identificar quem está falando.
- Gravar o áudio de chamadas (Meet, Zoom, WhatsApp): grava só o microfone do aparelho.
- Gravar em segundo plano com o app fechado (o navegador não permite).
- Tabela nova, cron ou função Inngest.

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | A gravação pela barra da descrição aceita até **2h**; o tempo aparece na tela e a gravação para sozinha em 2h com aviso. |
| RF-2 | A gravação é guardada no aparelho **enquanto acontece**, em pedaços (a cada ~10 s). Se a aba fechar ou cair, ao reabrir a ação aparece "Você tem uma gravação não salva de HH:MM — Salvar / Descartar". |
| RF-3 | Enquanto grava, a tela do aparelho não apaga (quando o navegador permitir). Se não permitir, aviso: "Deixe a tela ligada até terminar". |
| RF-4 | Gravações de **mais de 10 min** não são transcritas pelo ÓRBITA: vão direto para os anexos com o aviso "Áudio longo salvo. Baixe e envie para o ChatGPT ou o Claude para transcrever". Até 10 min continua transcrevendo como hoje. |
| RF-5 | Áudios aceitam até **100 MB** no envio para o armazenamento, só para quem está logado; os outros tipos de arquivo continuam com 20 MB. |
| RF-6 | O player de cada áudio tem **Baixar** (já feito) e mostra a duração. |
| RF-7 | Botão **Copiar pedido para a IA** ao lado do áudio longo, no detalhe da ação: copia um texto pronto para colar junto com o arquivo no ChatGPT/Claude, pedindo transcrição, lista de tarefas com prazo e responsável, e (se a IA estiver ligada ao MCP do ÓRBITA) a criação dos cards no workspace da ação, com confirmação antes. |
| RF-8 | **Regra dos nomes** no texto do RF-7: leva a lista dos membros do workspace e diz à IA que ninguém é reconhecido pela voz; só há responsável quando o nome é falado junto com a tarefa ("João, você fica com o relatório até sexta"); sem nome ou com dúvida, a tarefa fica "sem responsável" e a IA pergunta. Prazo só quando for dito; datas como "sexta" contam a partir da data da gravação. |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | Reunião de 2h gravada como voz (~24 kbps, mono) fica em ~22 MB. O gravador pede essa taxa ao navegador; se ele ignorar (iPhone), o limite de 100 MB ainda cobre. |
| RNF-2 | Nada da gravação fica na memória do servidor; os pedaços ficam no aparelho (IndexedDB) até o envio dar certo. |
| RNF-3 | Funciona no celular (Chrome Android e Safari iPhone) e no computador. |

## 4. Critérios de aceite

- [ ] **CA-1** — Dado uma ação aberta, quando gravo 15 min pela barra da descrição e envio, então o áudio aparece nos anexos com Baixar e a descrição **não** é alterada, com o aviso do RF-4.
- [ ] **CA-2** — Dado uma gravação de 3 min, quando envio, então ela continua sendo transcrita para a descrição (comportamento atual).
- [ ] **CA-3** — Dado uma gravação em andamento, quando recarrego a página e reabro a ação, então aparece a oferta de salvar a gravação até o último pedaço guardado, e "Salvar" a envia para os anexos.
- [ ] **CA-4** — Dado uma gravação que chega a 2h, então ela para sozinha e vai para o envio, com aviso.
- [ ] **CA-5** — Dado um arquivo de áudio de 60 MB, quando envio, então o armazenamento aceita; um PDF de 30 MB continua recusado.
- [ ] **CA-6** — Dado um áudio nos anexos, quando clico em Baixar, então o arquivo é baixado com o nome original (no iPhone, abre para salvar/compartilhar).
- [ ] **CA-7** — Dado um áudio longo, quando clico em "Copiar pedido para a IA", então o texto copiado cita o título da ação, o nome do workspace e os nomes dos membros, traz a regra dos nomes (RF-8) e pede confirmação antes de criar cards.

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | Celular bloqueia a tela no meio | Wake Lock evita; se o navegador não der, a gravação pode pausar. Os pedaços até ali estão guardados (RF-2) e podem ser salvos. |
| CB-2 | Aba fechada / navegador travou | Ao reabrir a ação no mesmo aparelho e navegador, oferta de recuperar (CA-3). Em outro aparelho não há como recuperar. |
| CB-3 | Duas abas da mesma ação gravando | Cada gravação tem id próprio no IndexedDB; ambas podem ser salvas. |
| CB-4 | Sem internet ao terminar | O envio falha, os pedaços continuam no aparelho e a oferta de salvar aparece de novo. |
| CB-5 | Espaço do aparelho cheio | O navegador recusa guardar pedaço: aviso "Sem espaço no aparelho" e a gravação continua só na memória. |
| CB-6 | Permissão do microfone negada | Aviso atual do gravador ("Erro ao acessar o microfone"). |
| CB-7 | Ação apagada antes de salvar a recuperação | "Salvar" falha com "Ação não encontrada"; oferta de baixar os pedaços como arquivo. |
| CB-8 | Gravação de mais de 2h vinda por arquivo | Aceita até 100 MB; não transcreve (RF-4 vale pela duração ou pelo tamanho > 20 MB). |
| CB-11 | Evento público | O microfone não aparece, e as rotas públicas do calendário não devolvem os áudios dos anexos. |
| CB-12 | Mesma ação aberta em outra aba, ou outra conta no mesmo navegador | A gravação em andamento não é oferecida como "não salva" (Web Locks), e a pendente só aparece para quem gravou. |
| CB-13 | Gravação no modal de criar | A cópia do aparelho só sai quando a ação é criada; não dá para criar com a gravação em andamento. |
| CB-14 | Microfone desconectado no meio | Aviso, e o que foi gravado vai para o envio. |
| CB-9 | Quem não pode editar a ação | Não vê o microfone (regra atual de edição da ação). |
| CB-10 | IA de fora não aceita áudio | Fora do nosso controle. O texto do RF-7 orienta; plano B no item 9. |

## 6. Decisões de design

### D-1 — Transcrição de reunião fica fora do ÓRBITA

- **Escolha**: o ÓRBITA grava e entrega o arquivo; ChatGPT/Claude transcrevem e dividem.
- **Alternativas descartadas**: transcrever em pedaços no servidor com Inngest
  e montar as tarefas com a IA do Workspace. Funciona, mas cria função nova,
  custo por minuto e tela de revisão, e o produto preferiu a IA de fora.
- **Consequência**: se um dia quiser fazer dentro, a gravação segura (RF-2) e
  os anexos já servem de base.

### D-2 — Guardar os pedaços no aparelho, não no servidor

- **Escolha**: `MediaRecorder` com `timeslice` de ~10 s, pedaços no IndexedDB,
  um envio único no final.
- **Alternativas descartadas**: enviar cada pedaço ao R2 durante a reunião
  (upload em partes). Protege também contra aparelho perdido, mas exige
  montar o arquivo no servidor, guardar estado da gravação no banco e limpar
  pedaços órfãos — custo alto para um caso raro.
- **Consequência**: recuperação só no mesmo aparelho e navegador (CB-2).

### D-3 — Limite maior só para áudio

- **Escolha**: `/api/s3/upload` e `/upload-direct` aceitam até 100 MB quando o
  `contentType` começa com `audio/` **e** há sessão logada. Abaixo de 20 MB
  nada muda (as rotas continuam sem exigir login, como hoje).
- **Alternativas descartadas**: subir o limite de todos os arquivos (abre a porta
  para vídeo e arquivos grandes em todo o app).
- **Consequência**: o `upload-direct` passa a receber até 100 MB pelo servidor
  quando o envio direto ao R2 falhar; conferir o limite do proxy/Coolify.

### D-5 — Gravador próprio da reunião, não o `SendAudio` do chat

- **Escolha**: `useMeetingRecorder` em `features/actions` (pedaços no aparelho,
  tela ligada, 2h, taxa de voz).
- **Alternativas descartadas**: estender o `SendAudio` do `tracking-chat` com
  essas opções. O chat tem regras próprias (formato para WhatsApp) e mexer nele
  arriscaria o envio de áudio do atendimento.
- **Consequência**: duas telas de gravação parecidas; se surgir um terceiro uso,
  extrair o comum.

### D-4 — Corte de 10 min para transcrever dentro

- **Escolha**: até 10 min transcreve (cabe na OpenAI e custa pouco); acima, só salva.
- **Consequência**: quem quiser transcrever um áudio de 12 min dentro do ÓRBITA
  não consegue; usa a IA de fora.

## 7. Impacto

- [ ] Schema / migration — **não**. Usa `Action.attachments`.
- [x] Procedures oRPC — `action.addAttachment` e `action.appendDescription` (acrescentam no servidor com a linha travada, sem regravar o que a tela carregou); `action.transcribeAudio` recusa acima de 10 min.
- [ ] Realtime
- [ ] Automações (Inngest) — **não**.
- [ ] Env vars novas — **não**.
- [ ] Breaking change — não.
- [x] Rotas de upload: `/api/s3/upload` e `/api/s3/upload-direct` (limite por tipo).
- [x] Guias do Astro: âncora `action.audio.record` já existe; guia novo "gravar reunião" opcional.

### Segurança dos dados

- Áudio de reunião pode ter dado sensível de cliente. Ele fica no R2 com o mesmo
  acesso dos outros anexos da ação (link pela key, como hoje) — **nada novo exposto**.
- Os pedaços no IndexedDB ficam no aparelho de quem gravou e são apagados depois
  do envio ou do "Descartar".
- O botão Baixar só existe para quem já vê a ação.
- O envio para ChatGPT/Claude é feito pela pessoa, fora do ÓRBITA; o texto do
  RF-7 leva o título da ação, o nome do workspace e os **nomes** dos membros
  (sem e-mail ou telefone). Nenhuma voz é guardada para reconhecimento: voz é
  dado biométrico (sensível na LGPD) e ficou fora de propósito (RF-8).
- **Achado, fora do escopo**: `/api/s3/upload` e `/api/s3/upload-direct` não
  exigem login hoje (o `proxy.ts` pula `/api/`). Qualquer pessoa consegue enviar
  arquivo de até 20 MB para o bucket. O limite de 100 MB desta spec exige login;
  fechar o resto vai em tarefa separada.
- A duração e a data da gravação entram no anexo (`durationSeconds`,
  `recordedAt`, opcionais no Json) para decidir o que é "áudio longo" e para o
  pedido à IA.

## 8. Plano de testes

| Critério | Tipo | Como verificar |
| --- | --- | --- |
| CA-1, CA-2 | manual | gravar 3 e 15 min no computador e no celular |
| CA-3 | manual | gravar 2 min, recarregar, reabrir a ação |
| CA-4 | manual | rodar com limite reduzido para 1 min (constante) |
| CA-5 | automatizado | teste da validação de tamanho das rotas de upload |
| CA-6 | manual | baixar no Chrome e no Safari do iPhone |
| CA-7 | manual | conferir o texto copiado |

## 9. Riscos e rollback

- **Claude pode não aceitar arquivo de áudio** na conversa (depende do plano e do
  app); o ChatGPT aceita. Plano B: a pessoa usa o ChatGPT, ou ligamos a
  transcrição interna em pedaços (alternativa descartada no D-1).
- **Limite do proxy** de produção pode recusar 100 MB no `upload-direct`; o
  envio direto ao R2 (caminho principal) não passa pelo proxy.
- **Safari do iPhone** pode ignorar a taxa de 24 kbps e o Wake Lock em versões
  antigas (antes do iOS 16.4): o arquivo fica maior e a tela pode apagar.
- Rollback: reverter o PR. Sem migration; áudios já salvos continuam nos anexos.

## 10. Changelog da spec

| Data | Autor | Mudança |
| --- | --- | --- |
| 2026-12-24 | Weydson (com Claude) | Criada |
| 2026-12-24 | Weydson (com Claude) | Aprovada com a regra dos nomes (RF-8); limite de 100 MB só com login; "Copiar pedido" só no detalhe da ação |
| 2026-12-24 | Weydson (com Claude) | Implementada (D-5: gravador próprio); falta o teste manual no celular |
| 2026-12-24 | João Gabriel (com Claude) | Correções da revisão do PR #617: privacidade em evento público e computador compartilhado, cópia do aparelho até o anexo estar salvo, anexo e transcrição acrescentados no servidor (CB-11 a CB-14) |
