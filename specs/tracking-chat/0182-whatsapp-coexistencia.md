---
id: 0182
titulo: Conectar o número do WhatsApp Business sem tirar o app do celular (coexistência)
dominio: tracking-chat
status: implementada
autor: João Gabriel
criada: 2026-12-17
atualizada: 2026-12-17
branch: claude/opta-hub-meta-integration-734de4
pr:
peso: completa
---

# 0182 — Coexistência: API oficial e app WhatsApp Business no mesmo número

## 1. Contexto

O cadastro incorporado ("Conectar via Meta", Fase 7 do WhatsApp Oficial) entrou em produção em 2026-12-17. Ele conecta o
número no modo normal: o número **sai do app WhatsApp Business do celular** e passa a funcionar só pela API.

Na prática, quase todo cliente pequeno usa o app no celular há anos: tem a agenda, as conversas e o hábito de responder
por ali. Pedir que ele largue o app é a maior barreira para migrar do número não oficial (Uazapi) para o oficial.

A Meta oferece a **coexistência**: o mesmo número continua no app do celular e passa a funcionar também pela API. As
mensagens enviadas pelo celular chegam para o parceiro por webhook, e o parceiro pode puxar a agenda e até 6 meses de
conversas. Requisito da Meta: ser Tech Provider. O ÓRBITA HUB APP foi aprovado em 2026-12-17 (submissão `2077335886940699`) e a
coexistência não exige outra permissão.

Fonte: documentação da Meta "Onboard WhatsApp Business app users", lida em 2026-12-17.

Hoje o código não suporta a coexistência:

1. a janela da Meta abre sem `featureType: "whatsapp_business_app_onboarding"`
   (`src/features/tracking-settings/hooks/use-embedded-signup.ts`);
2. o servidor sempre chama o registro do número (`registerPhone` em
   `src/features/integrations/lib/whatsapp-embedded-signup/onboard.ts`), e a Meta manda **pular** esse passo na
   coexistência;
3. o webhook oficial (`src/app/api/chat/webhook/official/route.ts`) só entende `messages` e `statuses`: ignora
   `smb_message_echoes`, `history`, `smb_app_state_sync` e `account_update`;
4. o ouvinte da janela exige `phone_number_id` no evento final, e o evento da coexistência
   (`FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING`) pode trazer só o `waba_id`: o botão ficaria preso em "Aguardando Meta...".

## 2. Objetivo

O cliente conecta pelo "Conectar via Meta" o número que já usa no app WhatsApp Business, continua usando o app no
celular, e o chat do ÓRBITA mostra a conversa inteira: o que o cliente final manda, o que a equipe responde pelo ÓRBITA e
o que o dono responde pelo celular.

### Não-objetivos

- **Grupos, ligações, catálogo, status e canais**: a Meta não os entrega pela API.
- **Criar lead a partir da agenda do celular** (`smb_app_state_sync`). A agenda só atualiza o nome de lead que já
  existe. Importar a agenda inteira encheria o funil de contatos que nunca foram oportunidade.
- **Editar e apagar mensagem** (`edit` e `revoke`): fica como hoje (a mensagem chega como nova ou é ignorada).
- **Desconectar pelo ÓRBITA**: a Meta não permite tirar da API um número em coexistência. Quem desconecta é o cliente,
  pelo app (Configurações → Conta → Plataforma comercial). O ÓRBITA só reage ao aviso.
- **Migrar números Uazapi** automaticamente: o cliente decide e conecta.
- **Relatório de conversões (Conversions API)**: fora desta spec.

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | A janela da Meta abre com a coexistência ligada (`featureType: "whatsapp_business_app_onboarding"`). Número que não está no app segue o fluxo normal, sem mudança. |
| RF-2 | O ouvinte da janela aceita o evento `FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING` e envia ao servidor a marca `isCoexistence: true`, mesmo sem `phone_number_id`. |
| RF-3 | Sem `phone_number_id`, o servidor descobre o número pela WABA (`getPhoneNumbers`). Se a WABA tiver mais de um número, a conexão falha com mensagem clara, sem adivinhar. |
| RF-4 | Na coexistência, o servidor **não** registra o número. Antes de salvar, confere na Meta `is_on_biz_app = true` e `platform_type = CLOUD_API`. |
| RF-5 | Logo depois de salvar a conexão, o servidor pede a sincronização da agenda (`sync_type: smb_app_state_sync`) e do histórico (`sync_type: history`), uma vez cada, e guarda que pediu. A Meta só aceita esse pedido uma vez e só nas 24 h depois da conexão. |
| RF-6 | O webhook trata `smb_message_echoes`: cada mensagem enviada pelo celular entra no chat do lead como mensagem da empresa (`fromMe`), digitada por humano. Ela tem o mesmo efeito de uma fala da equipe: a IA se cala (spec 0113). |
| RF-7 | O webhook trata `history`: as conversas antigas entram no chat sem disparar nada. Sem IA, sem Fluxo de Atendimento, sem Gatilhos Automáticos, sem notificação e sem mover o lead de coluna. |
| RF-8 | O histórico importa só os **últimos 60 dias** (revisto em 2026-12-19): a fase 2 da Meta (90 a 180 dias) é descartada no webhook, e nas fases 0 e 1 ficam só as mensagens com até 60 dias. Cada conversa que sobra cria lead se não existir, na coluna inicial do funil, com a tag `importado-whatsapp`. O que fica de fora continua só no celular. |
| RF-9 | O webhook trata `smb_app_state_sync` com `action: add`: se existir lead com aquele telefone no funil do número e o nome do lead for vazio ou igual ao telefone, o nome da agenda substitui. Nada mais acontece. |
| RF-10 | O webhook trata `account_update` com `PARTNER_REMOVED` ou `ACCOUNT_OFFBOARDED`: a instância passa para desconectada, o cache de envio é invalidado e sai o mesmo evento `whatsapp/instance.disconnected` que o webhook da Uazapi já dispara (`src/app/api/chat/webhook/route.ts`). Com `ACCOUNT_RECONNECTED`, volta para conectada. |
| RF-11 | O card "Provider WhatsApp" mostra que o número está em coexistência e explica o que muda no app do celular (lista do RF-12). |
| RF-12 | Antes de abrir a janela, o card avisa: grupos, ligações e catálogo ficam só no celular; mensagens temporárias, visualização única e listas de transmissão são desligadas no app; os aparelhos conectados (WhatsApp Web etc.) são desconectados uma vez; o WhatsApp para Windows não funciona com a coexistência; mantenha o app aberto durante a sincronização. |
| RF-13 | Mensagem com erro `131060` (mensagem que a Meta não conseguiu repassar) aparece no chat como "Mensagem disponível só no app do celular", em vez de sumir. |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | O webhook responde à Meta em menos de 2 s mesmo para um `history` com milhares de mensagens: o histórico é gravado em lote fora da requisição. |
| RNF-2 | Toda gravação é idempotente pelo `wamid` (`Message.messageId` é único): reentrega do webhook ou chunk repetido não duplica mensagem. |
| RNF-3 | Todo evento novo passa pela conferência da assinatura (`x-hub-signature-256`) com o `META_APP_SECRET`, inclusive `account_update`, que não tem `phone_number_id`. |
| RNF-4 | Escopo por empresa: o webhook acha a instância pelo `phone_number_id` (ou pela WABA no `account_update`) e grava só no funil dela. |

## 4. Critérios de aceite

- [ ] **CA-1** — Dado um número que está no app WhatsApp Business, quando o cliente conecta pelo "Conectar via Meta", então a instância fica conectada, marcada como coexistência, e o servidor **não** chama o registro do número.
- [ ] **CA-2** — Dado um número que não está no app, quando o cliente conecta, então o fluxo é o de hoje (registro do número incluído) e a instância **não** fica marcada como coexistência.
- [ ] **CA-3** — Dado o evento final da coexistência sem `phone_number_id` e uma WABA com um número, quando o servidor recebe o código, então descobre o número pela WABA e conecta.
- [ ] **CA-4** — Dada uma WABA com dois números e evento sem `phone_number_id`, então a conexão falha com a mensagem "Esta conta tem mais de um número; fale com o suporte" e nada é gravado.
- [ ] **CA-5** — Dada uma conexão em coexistência concluída, então os dois pedidos de sincronização são feitos uma única vez; repetir a conclusão (clique duplo, nova tentativa) não refaz os pedidos.
- [ ] **CA-6** — Dado um `smb_message_echoes` de texto para um telefone com lead, então a mensagem aparece no chat do lead como enviada pela empresa e a IA daquela conversa se cala.
- [ ] **CA-7** — Dado um `smb_message_echoes` para um telefone sem lead, então o lead é criado como numa mensagem recebida, com a mensagem da empresa no chat.
- [ ] **CA-8** — Dado o mesmo `smb_message_echoes` entregue duas vezes, então existe uma só mensagem.
- [ ] **CA-9** — Dado um `history` com conversas de 10, 50 e 70 dias atrás e nenhum lead, então são criados leads só para as de 10 e 50 dias, com a tag `importado-whatsapp`; a de 70 dias não é guardada; nenhuma IA, fluxo, gatilho ou notificação roda.
- [ ] **CA-10** — Dado um `history` da fase 2 (90 a 180 dias), mesmo de um lead que já existe, então nada é guardado no R2 nem dispara execução; uma conversa da fase 1 com mensagens de 30 e 70 dias entra só com a de 30.
- [ ] **CA-11** — Dado um `history` com o erro `2593109` (cliente não compartilhou o histórico), então nada é gravado e o card mostra "Histórico não compartilhado pelo cliente".
- [ ] **CA-12** — Dado um `history` com mídia (`media_placeholder`, foto, vídeo, áudio, documento ou figurinha), então a mensagem entra como aviso de texto ("📷 Foto do histórico do WhatsApp. Veja no celular.", com a legenda abaixo, se houver) e o arquivo **não** é baixado. O webhook que a Meta manda depois só com a mídia é ignorado (não é guardado nem dispara execução).
- [ ] **CA-13** — Dado um `smb_app_state_sync` com `add` para um lead cujo nome é o telefone, então o nome passa a ser o da agenda; para um lead com nome preenchido, nada muda; para um telefone sem lead, nada é criado.
- [ ] **CA-14** — Dado um `account_update` `PARTNER_REMOVED` com assinatura válida, então a instância fica desconectada e o dono recebe o aviso; com assinatura inválida, responde 401 e nada muda.
- [ ] **CA-15** — Dado um `history` com 5.000 mensagens, então o webhook responde 200 em menos de 2 s e as mensagens aparecem no chat em seguida.

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | Webhook reentregue (a Meta reentrega). | Idempotente pelo `wamid` (RNF-2). |
| CB-2 | Chunks do histórico fora de ordem (`chunk_order`). | Cada mensagem é gravada com a data dela (`timestamp`); a ordem de chegada não importa. |
| CB-3 | Eco do celular chega antes da mensagem do cliente que ele responde. | Cada um entra com sua data; o chat ordena por data. |
| CB-4 | Mensagem enviada pelo ÓRBITA (API) volta como eco. | A Meta só manda eco do que sai pelo app ou aparelho conectado. Se vier, a mensagem já gravada com o mesmo `wamid` é reconhecida (lógica atual da spec 0113) e não duplica. |
| CB-5 | Mensagem do histórico com o mesmo `wamid` de uma mensagem já gravada (chegou ao vivo depois da conexão). | Ignorada: a gravada ao vivo vale. |
| CB-6 | Contato sem telefone (só `user_id` de usuário com nome de usuário, campo `wa_id` ausente). | Sem telefone não há lead no modelo atual: a mensagem é ignorada e registrada no log. Revisar quando o ÓRBITA suportar o ID de usuário da Meta. |
| CB-7 | Cliente conecta e desconecta pelo app antes de terminar a sincronização. | `account_update` desconecta a instância; chunks que chegarem depois para uma instância desconectada são ignorados. |
| CB-8 | Cliente refaz a conexão (`ACCOUNT_RECONNECTED`). | A instância volta para conectada. Pedir a sincronização de novo só é permitido depois de nova conexão pela janela: segue a marca do RF-5, que é zerada quando a conexão é refeita pela janela. |
| CB-9 | Pedido de sincronização falha (rede, erro da Meta). | A conexão fica salva. O erro é registrado e o card mostra "Sincronização não iniciada" com um botão para tentar de novo, que só aparece nas 24 h depois da conexão. |
| CB-10 | Velocidade de envio: número em coexistência tem limite de 20 mensagens por segundo. | As Campanhas enviam uma mensagem por vez em lotes de 50 (`dispatch-broadcast.ts`): já fica abaixo do limite. Conferir no teste de carga antes de liberar. |
| CB-11 | Empresa com `ATTENDANCE_STATE_ORGS` ligado (spec 0113). | O eco do celular conta como "Em atendimento" por humano, como a fala da equipe no ÓRBITA. |
| CB-12 | Histórico de um lead que está em outro funil da mesma empresa. | Segue a regra atual de achar lead por telefone dentro do funil do número; não procura em outros funis. |

## 6. Decisões de design

### D-1 — Marcar a instância como coexistência numa coluna

- **Escolha**: duas colunas em `WhatsAppInstance`: `metaCoexistence Boolean @default(false)` e
  `metaCoexistenceSyncRequestedAt DateTime?`.
- **Alternativas descartadas**: perguntar `is_on_biz_app` à Meta sempre que precisar (uma chamada de rede no card e no
  webhook, sem ganho). Tabela nova (S4): a coexistência é um estado do número, não tem ciclo de vida próprio.
- **Consequência**: instâncias antigas ficam `false`, que é o correto para elas.

### D-2 — Eco do celular reaproveita o caminho da Uazapi

- **Escolha**: o adapter `meta-cloud` transforma `smb_message_echoes` na mensagem canônica que a Uazapi já usa para
  mensagem digitada no celular (`fromMe: true`, `isSentByApi: false`). A gravação, o silêncio da IA e o estado de
  atendimento já existem em `persist-canonical-inbound.ts`.
- **Alternativa descartada**: caminho novo de gravação para o eco. Duplicaria a regra da spec 0113.

### D-3 — Histórico gravado fora da requisição, por evento

- **Escolha**: o webhook valida a assinatura, guarda o conteúdo do `history` no R2 (um arquivo por webhook) e dispara o
  evento `whatsapp/coexistence.history` com o endereço do arquivo. Uma função do Inngest grava em lotes. **Parecer S11**:
  - **Assíncrono**: necessário. Um webhook pode trazer milhares de mensagens, e a Meta pede para guardar e processar
    depois.
  - **Por evento, sem cron.**
  - **Execuções**: a estimativa original (1 a 20 por conexão) estava errada. A Meta manda o histórico em centenas de
    avisos por número (um por pedaço de conversas e **um por mídia** dos últimos 14 dias), e cada aviso virava uma
    execução de 4 a 6 passos, em fila uma atrás da outra. Em 2026-12-19 dois números levaram o plano do Inngest a 100%.
    Agora o evento só acorda a função, com `debounce` por número (2 min, no máximo 15 min de espera): cada rajada vira
    **uma** execução, que lê todos os arquivos guardados do número. Esperado: de 1 a algumas dezenas de execuções por
    número durante a sincronização (uma a cada 15 min enquanto a Meta não para), uma vez na vida do número.
  - **Lotes**: `step.run` por lote de 200 conversas, atravessando arquivos; nunca um passo por arquivo ou por mensagem.
  - **Janela**: o webhook corta o aviso para os últimos 60 dias antes de guardar (`trimHistoryToWindow`); o que fica de
    fora não gasta R2 nem Inngest.
  - **Mídia**: o histórico não baixa arquivos (2026-12-19). Os avisos só de mídia nem são guardados, o que corta a maior
    parte do volume; no chat a mensagem vira um aviso para ver no celular.
  - **R2 em vez do banco**: o pedaço de histórico é um JSON opaco que pode ter alguns MB e vive minutos. Tabela nova
    para isso seria migration, retenção e linhas grandes no Postgres (e no backup) sem consulta nenhuma sobre elas; a
    pasta do número no R2 já faz o papel de fila.
  - **Concorrência**: 1 por instância (`concurrency` com chave na instância), para os chunks de um número não disputarem
    o mesmo lead.
- **Alternativas descartadas**:
  - gravar dentro do webhook (estoura o tempo de resposta);
  - mandar o histórico inteiro no evento do Inngest (passa do tamanho máximo de evento);
  - descartar o histórico. O pedido de histórico só pode ser feito uma vez: descartar perde as conversas para sempre.
- **Consequência**: a fila de cada número é a pasta `whatsapp-coexistence/history/<instância>/` do R2. Cada execução
  **reserva** até 200 arquivos, movendo-os para `history-processing/<instância>/<execução>/` (outra execução do mesmo
  número não os lê de novo), importa no máximo 200 passos de 200 conversas, apaga o que importou, devolve o resto à fila
  e avisa a próxima execução. Se falhar nas 3 tentativas, os arquivos dela voltam **uma vez** para a fila (marcados
  `retry-`, porque a falha pode ter sido passageira e a Meta não manda o histórico de novo); se falharem outra vez, vão
  para `history-failed/<instância>/` (fora da fila, para olhar à mão) e a importação segue com o resto. A importação
  aplica de novo o corte de 60 dias, para arquivos guardados antes do corte no webhook. Arquivo com JSON corrompido é pulado e apagado.
  `history-failed/` não tem limpeza automática: vale uma regra de expiração no bucket.
- **Implementação**: `src/inngest/functions/chat/coexistence-history.ts`, 200 conversas por passo; cada passo relê o
  arquivo do R2, para o passo não carregar o histórico inteiro.

### D-4 — Histórico não dispara nada

- **Escolha** (revista na implementação): o histórico tem gravador próprio
  (`src/features/tracking-chat/lib/coexistence/import-history.ts`), que grava lead, conversa e mensagens direto no
  banco (`createMany` com `skipDuplicates`). Ele **não** passa pela gravação das mensagens ao vivo.
- **Alternativa descartada**: a marca `isHistorical` na gravação canônica. Cada efeito colateral (IA, Fluxo de
  Atendimento, gatilhos, notificação, rodízio, `lead.arrived`, Pusher) teria que respeitar a marca, e um efeito novo
  que esquecesse a marca responderia conversa velha de cliente real. Com gravador próprio, isso é garantido por
  construção.
- **Consequência**: o lead importado nasce com `statusFlow = FINISHED` (não entra como "aguardando atendimento"), sem
  rodízio e sem foto; a conversa importada mantém a data da última mensagem, para não subir ao topo da lista do chat.
  Sem aviso em tempo real: a conversa aparece ao abrir ou recarregar o chat.

### D-5 — Só os últimos 60 dias entram (revisto em 2026-12-19)

- **Escolha**: só mensagens dos últimos 60 dias entram; cada conversa que sobra cria lead com a tag
  `importado-whatsapp` se ainda não existir. A fase 2 (90 a 180 dias), que antes só completava leads existentes, é
  descartada no webhook. Motivo: custo no Inngest (2026-12-19) e pouco valor de conversa com mais de 2 meses.
- **Alternativas descartadas**:
  - Criar lead para os 180 dias: um cliente com movimento joga centenas de leads frios no funil de uma vez.
  - Não criar lead nenhum: o cliente abriria o ÓRBITA sem as conversas recentes do celular.
- **Decidido com o produto (2026-12-19)**: corte de 60 dias. Pendente: a coluna de entrada (coluna inicial do funil).

### D-6 — Sem feature flag

- **Escolha**: a coexistência é ligada por quem clica em "Conectar via Meta" com um número que está no app. Número fora
  do app segue o fluxo de hoje (CA-2).
- **Motivo**: o fluxo normal não muda, e a coexistência só existe depois que a Meta aprovar o app como Tech Provider.
  Até lá, só números das empresas da equipe a usam, o que serve de teste.
- **Condição**: entrar com tudo pronto (RF-1 a RF-13). Ligar o RF-1 sem o RF-6 deixaria o chat sem as respostas do
  celular.

## 7. Impacto

- [x] Schema / migration: duas colunas em `WhatsAppInstance` (D-1). Migration só adiciona, reversível.
- [x] Procedures oRPC: `completeWhatsAppEmbeddedSignup` ganha `isCoexistence` e aceita `phoneNumberId` opcional.
  Também uma procedure para tentar a sincronização de novo (CB-9).
- [x] Realtime: um aviso de atualização do chat por lote do histórico (D-4).
- [x] Automações (Inngest): uma função por evento (D-3). **Resync do Inngest depois do deploy.**
- [ ] Env vars novas: nenhuma.
- [ ] Breaking change: não.
- [x] Documentação obrigatória: `docs/whatsapp-oficial-overview.md` (regra 14).
- [x] Painel da Meta: inscrever no webhook do app os campos `history`, `smb_app_state_sync`, `smb_message_echoes` e
  `account_update` (WhatsApp → Configuração).

## 8. Plano de testes

| Critério | Tipo | Como verificar |
| --- | --- | --- |
| CA-1, CA-2 | automatizado | `onboard.ts` com o cliente HTTP da Meta simulado: com `isCoexistence`, `registerPhone` não é chamado; sem, é. |
| CA-3, CA-4 | automatizado | `getPhoneNumbers` simulado com 1 e 2 números. |
| CA-5 | automatizado | Duas conclusões seguidas: um pedido de sincronização de cada tipo. |
| CA-6 a CA-8 | automatizado | Normalização do `smb_message_echoes` com o exemplo da documentação da Meta como fixture; gravação duas vezes. |
| CA-9 a CA-12 | automatizado | Função do histórico com fixtures das três fases, do erro `2593109` e do `media_placeholder`; conferir que nenhum efeito colateral é chamado. |
| CA-13 | automatizado | Os três casos da agenda. |
| CA-14 | automatizado | `account_update` com assinatura válida e inválida. |
| CA-15 | manual | Fixture de 5.000 mensagens contra o ambiente local; medir o tempo de resposta. |
| Ponta a ponta | manual | Número da ÓRBITA HUB no app: conectar, conferir histórico, responder pelo celular e pelo ÓRBITA, desconectar pelo app. |

Ressalva: a regra 20 do CLAUDE.md registra que não há runner de teste instalado. Os testes automatizados acima dependem
dele; sem runner, viram scripts em `scripts/` rodados com `tsx`, como `scripts/accounting-qa-check.ts`.

## 9. Riscos e rollback

- **Histórico disparando efeitos**: o maior risco é a IA ou um gatilho responder conversa velha de cliente real. D-4 e o
  CA-9 cobrem; teste com número da equipe antes do primeiro cliente.
- **Funil cheio de leads importados**: mitigado pelo corte de 90 dias e pela tag, que permite filtrar e arquivar em
  massa.
- **Pedido de sincronização perdido**: só pode ser feito uma vez em 24 h. Mitigado pelo botão de tentar de novo (CB-9).
- **Rollback**: tirar o `featureType` (RF-1) volta o botão ao fluxo normal. Instâncias já em coexistência continuam
  funcionando; os ecos seguem tratados. As colunas novas podem ficar.

## 9.1 Divergências da implementação (2026-12-17)

- **RF-4**: confere só `is_on_biz_app` (ele decide pular o registro); `platform_type` não é conferido.
- **RF-10 / CA-14**: a instância fica desconectada e o cache de envio é invalidado, mas **não** sai o evento
  `whatsapp/instance.disconnected`: a função que o recebe é da Uazapi (consulta o status na Uazapi e liga o modo
  In-Chat) e quebraria com instância oficial. O aviso ao dono também ficou de fora.
- **RF-13**: **não implementado**. Gravar o aviso como mensagem recebida faria a IA responder ao texto do aviso; precisa
  de um tipo de mensagem de sistema que a gravação ainda não tem.
- **CA-11**: o histórico recusado (`2593109`) só fica no log; o card não mostra o aviso (precisaria de coluna nova).
- **CB-9**: o botão "Trazer conversas" aparece enquanto o pedido não foi aceito, sem contar as 24 h; fora do prazo a
  Meta recusa e a tela mostra o motivo.
- **Edição pelo celular** (`edit` no eco): ignorada, como previsto nos não-objetivos. **Apagar pelo celular**
  (`revoke`) apaga também no ÓRBITA.
- **Testes**: nenhum CA virou teste automatizado (não há runner; ver regra 20 do CLAUDE.md). Verificado só por
  checagem de tipos e lint.

## 10. Changelog da spec

| Data | Autor | Mudança |
| --- | --- | --- |
| 2026-12-19 | Claude | Segunda revisão: arquivo de execução que falhou volta uma vez à fila antes da quarentena; corte de 60 dias também na importação; mover arquivo no R2 pode ser repetido; falha sem arquivo reservado não dispara nova execução |
| 2026-12-19 | Claude | RF-8 revisto: histórico limitado aos últimos 60 dias (fase 2 descartada no webhook) e lotes de 200 conversas por passo |
| 2026-12-19 | Claude | Revisão do código: execução reserva os arquivos (sem leitura dupla entre execuções), teto de 200 arquivos e 400 passos por execução com continuação, e arquivo que falha sempre vai para `history-failed/` sem travar o número |
| 2026-12-19 | Claude | Histórico deixa de baixar arquivos: mídia vira aviso "veja no celular" (CA-12 revisto) e os webhooks só de mídia são ignorados. Decidido manter o R2 (não o banco) para guardar os avisos |
| 2026-12-19 | Claude | D-3: um aviso da Meta disparava uma execução no Inngest; com centenas de avisos por número, o plano chegou a 100%. A função passa a ter `debounce` por número e importa todos os arquivos guardados numa execução |
| 2026-12-17 | João Gabriel (com Claude) | Testada em produção. Itens `errors`/`unsupported` do histórico deixam de virar mensagem "[errors]" |
| 2026-12-17 | João Gabriel (com Claude) | Renumerada de 0179 para 0182 (0179 já era usado). Implementada; D-3 e D-4 revistos e divergências na seção 9.1 |
| 2026-12-17 | João Gabriel (com Claude) | Criada, a partir da documentação da Meta lida em 2026-12-17 |
