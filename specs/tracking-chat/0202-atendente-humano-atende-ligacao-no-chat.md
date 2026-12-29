---
id: 0202
titulo: Atendente humano atende a ligação do WhatsApp oficial no Chat
dominio: tracking-chat
status: aprovada
autor: Weydson
criada: 2026-12-27
atualizada: 2026-12-27
branch: feature/W-ponto-escala-de-trabalho-20261226
pr:
peso: completa
---

# 0202 — Atendente humano atende ligação no Chat

## 1. Contexto

Hoje a ligação de voz que chega no número oficial (API da Meta) só pode ser atendida pelo Astro (specs 0086, 0087 e 0100). A equipe não tem como atender: não existe "tocar" nem botão "Atender" no Chat. Quem quer falar com uma pessoa liga e cai na IA, ou é recusado quando o funil não usa a IA.

O que já existe e esta spec reaproveita:

- **Webhook de chamadas** (`astro-bot/lib/voice-call/call-webhook.ts`): recebe o evento `connect` da Meta com a oferta de áudio (SDP) e o `terminate`.
- **Ações na Meta** (`http/whats-oficial/calls.ts`, `sendOfficialCallAction`): `pre_accept`, `accept`, `reject` e `terminate`, com a resposta de áudio.
- **Registro no Chat** (`call-record.ts`): o lead do número é achado ou criado e a ligação vira uma mensagem `voice_call` na conversa, com a caixa própria (`call-message-box.tsx`).
- **Configuração do funil** (`tracking-chat-ai/lib/capabilities.ts`): já guarda "Atender chamadas" e a duração máxima.
- **Pusher**: já avisa o Chat de mensagens novas em tempo real.
- **Permissão por recurso** (spec 0201): o recurso novo entra no Chat.

Fato técnico que define o desenho: a ponta da Meta só responde à conexão de áudio, não a inicia ("ICE-lite", anotado em `media-relay.ts`). Por isso a IA precisou de um retransmissor no servidor. O **navegador** inicia a conexão sozinho, então o áudio da pessoa pode ir **direto entre o navegador e a Meta**, sem passar pelo servidor da Órbita. Isso evita os dois problemas que travam as chamadas da IA em produção (estado na memória do processo e saída UDP do servidor).

## 2. Objetivo

Quando o cliente liga para o número oficial, o Chat toca para a equipe do funil; quem atender primeiro fala com o cliente pelo navegador, com microfone e fone; a ligação fica registrada na conversa do lead (quem atendeu, quanto durou, ou "perdida").

### Não-objetivos

- **Ligar para o cliente** (ligação feita pela empresa): a Meta exige pedir permissão ao cliente antes; fica para outra spec.
- **Transcrever** a ligação humana (a Meta oferece, mas fica para depois). A **gravação** entra nesta spec (Parte G).
- **Transferir** a ligação para outra pessoa no meio da conversa.
- **Tocar com o Órbita fechado** ou o celular bloqueado. Toca para quem está com o Órbita aberto no navegador, no computador ou no celular.

## 3. Como funciona

1. O cliente liga. A Meta manda o `connect` com a oferta de áudio.
2. O servidor olha o funil do número. Se "Quem atende" for a equipe, grava a ligação como **tocando** na conversa do lead e avisa pelo Pusher quem pode atender.
3. O Chat dessas pessoas toca (som e aviso na tela, em qualquer página do Órbita) com o nome e o número do cliente.
4. Quem clica em **Atender**: o navegador pede o microfone, monta a resposta de áudio a partir da oferta e manda ao servidor.
5. O servidor **reserva** a ligação para essa pessoa (só a primeira consegue), manda `pre_accept` e `accept` à Meta com a resposta, e avisa os outros que a ligação foi atendida (o toque some).
6. O áudio corre direto entre o navegador e a Meta. A pessoa vê o cronômetro, "Mudo" e "Desligar".
7. No fim (quem desligar, ou a Meta encerrar), a mensagem da ligação na conversa passa a mostrar quem atendeu e a duração.

Se ninguém atender no tempo do funil: a ligação vai para o Astro (se o funil escolher isso e as chamadas da IA estiverem ligadas) ou é recusada e fica **perdida** na conversa, para a equipe responder por mensagem.

## 4. Requisitos

### Funcionais

| Id | Requisito |
| --- | --- |
| RF-1 | O funil ganha a opção **Quem atende a ligação**: "Astro" (como hoje), "Equipe" ou "Equipe, e o Astro se ninguém atender". Fica junto de "Atender chamadas" em "O que o Astro pode fazer", na configuração do funil que já existe (`capabilities`). |
| RF-2 | O funil guarda **por quanto tempo toca** para a equipe antes de desistir: de 10 a 45 segundos, padrão 25. |
| RF-3 | Toca para **todos os participantes do funil** (decidido pelo Weydson em 2026-12-27) que tenham "Ver" no Chat e o recurso novo **Chat › Atender ligação** ligado (spec 0201), e com o Órbita aberto. Master e Moderador sempre podem. |
| RF-4 | O toque aparece em qualquer tela do Órbita, **no computador e no celular** (decidido pelo Weydson em 2026-12-27; no celular, em tela cheia, com botões grandes): aviso com nome e número do cliente, nome do funil, **Atender** e **Recusar**, e um som repetido. "Recusar" só tira o toque dessa pessoa; a ligação continua tocando para os outros. |
| RF-5 | Só uma pessoa atende. A reserva é feita no banco com uma condição ("ainda tocando"), então dois cliques ao mesmo tempo não atendem duas vezes. Quem perde vê "Fulano já atendeu". |
| RF-6 | Durante a ligação: cronômetro, **Mudo**, **Desligar** e o nome do cliente com link para a conversa. A barra fica visível ao trocar de tela dentro do Órbita. |
| RF-7 | Se o navegador perder a conexão de áudio por mais de 10 segundos, a ligação é encerrada na Meta e marcada como "caiu". |
| RF-8 | A ligação respeita a duração máxima do funil (a mesma da IA, `voiceCallMaxMinutes`), com aviso 1 minuto antes. |
| RF-9 | Na conversa do lead, a mensagem `voice_call` mostra o estado: tocando, atendida por Fulano (duração), perdida, recusada ou caiu. A mesma mensagem é atualizada; não se cria uma por estado. |
| RF-10 | Ligação perdida conta como mensagem não respondida no Chat (entra nos contadores de "sem resposta" que já existem). |
| RF-11 | A jornada do lead recebe o evento da ligação (atendida ou perdida), como já acontece com a ligação da IA. |
| RF-12 | Uma pessoa só atende uma ligação por vez. Enquanto está numa ligação, não toca para ela. |
| RF-13 | Na configuração do número oficial (WhatsApp › instância), botão **Ativar ligações neste número**, só para Master e Moderador: confere o limite de 2.000, liga as chamadas na Meta pela API de configurações e mostra o estado (ligado, desligado, sem limite). "Desativar" faz o inverso. |
| RF-14 | O estado das chamadas do número fica guardado e é atualizado pelo webhook `account_settings_update`. A opção "Equipe" do RF-1 só aparece quando o número do funil está com as chamadas ligadas. |
| RF-15 | **Aviso de impedimento da Meta, com como resolver.** Toda recusa da Meta ligada a chamadas (ativar ligações, atender, recusar, encerrar, mudança de configuração) vira um aviso em português com três partes: **o que aconteceu**, **como resolver** e **quem resolve** (a própria empresa, a Órbita ou a Meta). Quando der, traz o botão da ação ("Reconectar número", "Ver limite do número"). Nunca aparece o texto cru da Meta sozinho. |
| RF-16 | **Onde o aviso aparece:** (a) na hora, para quem fez a ação (ex.: ao tocar em "Ativar ligações" ou "Atender"); (b) fixo na configuração do número oficial, enquanto o impedimento durar, com a data; (c) no sino de notificações do Master e dos Moderadores quando o impedimento acontece sem ninguém clicar (ligação que a Meta recusou ao atender, ligações desligadas pela Meta, número restrito). O mesmo impedimento não gera mais de um aviso no sino por dia. |
| RF-17 | **Impedimento desconhecido:** aviso genérico ("A Meta recusou: …"), com o código e o identificador do erro da Meta (`fbtrace_id`) para o suporte, e o registro do código no log para entrar no catálogo depois. |
| RF-18 | Quando o impedimento some (a ação seguinte deu certo ou a Meta avisou pelo `account_settings_update`), o aviso fixo da configuração some sozinho. |

### Não funcionais e segurança

| Id | Requisito |
| --- | --- |
| RS-1 | A rota de atender confere: a pessoa é membro da empresa dona do número, participa do funil e tem o recurso "Atender ligação". Id de ligação de outra empresa responde como inexistente. |
| RS-2 | O aviso de toque pelo Pusher vai só para o canal de cada pessoa autorizada; o número do cliente não vai para canal aberto da empresa. |
| RS-3 | A resposta de áudio é conferida (tamanho máximo, tipo "answer") antes de ir à Meta. |
| RS-4 | O estado da ligação fica no banco, não na memória do processo: funciona com mais de uma instância e sobrevive a deploy (a ligação em curso continua, porque o áudio não passa pelo servidor). |
| RS-5 | Microfone só com permissão do navegador e só em HTTPS (exigência do navegador). Sem permissão, o botão avisa como liberar. |
| RS-6 | Só se grava com a opção do funil ligada e com o aviso de gravação tocado pela Meta para os dois lados (RF-19). Sem a opção, nenhum áudio é guardado. |
| RS-7 | O arquivo da gravação fica no armazenamento da Órbita (R2) com link assinado; nunca link público. Só ouve quem vê a conversa do lead no Chat ou a pasta restrita do N-Box. |

### Catálogo de impedimentos da Meta (RF-15)

Primeira versão, por categoria. Os códigos marcados com * são conferidos na documentação na implementação; os demais já aparecem no código do projeto.

| Impedimento | Código da Meta | O que a pessoa lê | Como resolver | Quem resolve |
| --- | --- | --- | --- | --- |
| Conexão do número expirou | 190 | "A conexão deste número com a Meta expirou." | Botão "Reconectar número" (refaz o cadastro incorporado). | Empresa (Master) |
| App sem permissão avançada | 200, 10 | "A Órbita ainda não tem a permissão da Meta para configurar ligações neste número." | Nada a fazer pela empresa; a Órbita pede a permissão na revisão do app. Aviso também vai para a equipe da Órbita. | Órbita |
| Limite abaixo de 2.000 | * | "Este número ainda não pode receber ligações: a Meta libera a partir do limite de 2.000 conversas." | Mostra o limite atual; o limite sobe sozinho com volume e boa qualidade de mensagens. | Meta (automático) |
| Ligações desligadas no número | * | "As ligações estão desligadas neste número." | Botão "Ativar ligações". | Empresa (Master/Moderador) |
| Número restrito ou bloqueado | 131031 | "A Meta restringiu este número. Ligações e mensagens podem estar bloqueadas." | Ver a qualidade e o status do número no Gerenciador do WhatsApp; abrir recurso na Meta. | Empresa, com a Meta |
| Muitas tentativas | 4, 130429 | "A Meta pediu para esperar um pouco antes de tentar de novo." | Tentar de novo em alguns minutos (o Órbita não repete sozinho). | Ninguém (espera) |
| Ligação já encerrada | * | "O cliente desligou antes de a ligação ser atendida." | Responder por mensagem na conversa. | Equipe |
| Resposta de áudio recusada | * | "Não foi possível conectar o áudio desta ligação." | Conferir o microfone e a rede; em rede de empresa, o firewall pode bloquear (ver risco 2). | Equipe / TI da empresa |

### Regras da Meta (a Órbita é Tech Provider)

O número do cliente é da API oficial e a conta dele (WABA) é ligada ao **app da Órbita** pelo cadastro incorporado (Embedded Signup). Como Tech Provider, a Órbita configura as chamadas pelo app dela, sem o cliente entrar no painel da Meta:

- **Webhook `calls`:** assinado **uma vez no app da Órbita** (já está: o webhook oficial `api/chat/webhook/official` recebe os eventos de chamada das specs 0086/0087). Toda WABA ligada ao app passa a mandar as chamadas para lá.
- **Ligar as chamadas no número:** vêm desligadas por padrão. A Órbita liga pela API de configurações do número (`POST /{phone-number-id}/settings`, chamadas com status `ENABLED`), usando o acesso de Tech Provider. Ligado, o WhatsApp do cliente final mostra o botão de ligar na conversa com a empresa.
- **Permissões do app:** acesso avançado a `whatsapp_business_messaging` e `whatsapp_business_management`, aprovados na revisão do app (exigência de Tech Provider). Sem o avançado de `whatsapp_business_management`, a configuração do número responde erro 200 da Meta.
- **Limite do número:** chamadas só com limite de 2.000 conversas ou mais. A tela mostra o limite atual e explica quando ainda não dá.
- **Mudanças de configuração** chegam pelo webhook `account_settings_update` (outro campo, não `calls`): a Órbita passa a assinar e guardar o estado (ligado, horário de atendimento) para a tela não mostrar algo desatualizado.
- **Horário de atendimento e "pedir permissão para retornar"** (callback) são configurações da mesma API. Esta spec usa só o liga/desliga; o horário e o retorno ficam para depois (o retorno abre caminho para a empresa ligar de volta numa ligação perdida, que é a próxima spec).
- **Países:** a ligação feita pelo cliente funciona no Brasil. A ligação feita pela empresa tem exceções (EUA, Canadá, Egito, Vietnã, Nigéria), mas está fora desta spec.
- **Teste:** a Meta oferece conta sandbox de chamadas só para Tech Providers, com limites folgados; a prova do item 1 da entrega usa ela ou o número de teste das specs 0086/0087.
- A Meta espera a resposta ao `connect` por tempo limitado (confirmar o valor na documentação na implementação; o tempo de toque do RF-2 fica abaixo dele). O servidor responde o webhook na hora e faz o resto depois.
- Ligação recusada ou perdida não vira mensagem automática de marketing; só a resposta da equipe, dentro da janela de 24 horas aberta pela ligação.

### Parte G — Gravação da ligação (pedido do Weydson em 2026-12-27)

A gravação é **da própria Meta** (recurso "Call recording" da API de chamadas), não do navegador nem do servidor: a Órbita pede a gravação ao atender, a Meta toca o aviso para os dois lados, grava, e avisa quando o arquivo está pronto. Funciona igual para a ligação atendida pela equipe e pela IA, e não depende do navegador do atendente continuar aberto.

| Id | Requisito |
| --- | --- |
| RF-19 | O funil ganha **Gravar as ligações** (desligado por padrão) e o **motivo da gravação** (até 250 caracteres, exigido pela Meta; padrão "Qualidade do atendimento e registro do que foi combinado"). Ligado, toda ligação atendida (equipe ou Astro) é aceita com o pedido de gravação, aviso em português. |
| RF-20 | A Meta toca o aviso de gravação antes de começar; quem não concordar desliga. A gravação só começa depois do aviso (regra da Meta). |
| RF-21 | Quando a Meta avisa que a gravação está pronta (evento `call_recording_available` no webhook `calls`), a Órbita baixa o áudio pela API de mídia e guarda no R2. O link da Meta vale cerca de 5 minutos; se vencer, pede um novo pelo id do áudio. |
| RF-22 | **No Chat:** a mensagem da ligação na conversa do lead ganha o tocador de áudio e o botão de baixar, ao lado de quem atendeu e da duração. |
| RF-23 | **No N-Box:** o arquivo entra na pasta de sistema **Ligações gravadas** da empresa (criada sozinha, restrita), com nome "Ligação – {lead} – {data e hora}", e as tags `ligacao` e o id do lead para achar pelo lead. É o mesmo arquivo do Chat, sem cópia. |
| RF-24 | Gravação que falhou ou veio cortada (a Meta avisa que mudança de rede do cliente pode cortar) aparece na conversa como "gravação indisponível" ou "gravação parcial", sem quebrar o registro da ligação. |
| RF-25 | Apagar o lead ou a conversa não apaga sozinho a gravação do N-Box (registro da empresa); apagar o arquivo no N-Box tira o tocador da conversa. Retenção automática fica para depois. |

**Segurança e LGPD:** gravação é dado pessoal sensível de voz. O aviso da Meta é o consentimento na ligação; o motivo fica registrado no funil; o acesso segue o Chat (quem vê a conversa) e a pasta restrita do N-Box (Master e Moderador, pela regra que já existe em `canViewRestrictedNBox`). Nenhum link público.

**Critérios de aceite da Parte G**

| Id | Critério |
| --- | --- |
| CA-13 | Funil com "Gravar" ligado: ao atender, os dois lados ouvem o aviso; ao fim, a conversa do lead mostra o tocador e o arquivo aparece em N-Box › Ligações gravadas. |
| CA-14 | Funil com "Gravar" desligado: nenhuma gravação é pedida nem guardada. |
| CA-15 | O link da Meta venceu antes de baixar: a Órbita pede um novo e guarda o arquivo. |
| CA-16 | Pessoa sem acesso à pasta restrita não vê "Ligações gravadas" no N-Box; quem vê a conversa ouve pelo Chat. |
| CA-17 | Ligação atendida pela IA com "Gravar" ligado também fica gravada nos dois lugares. |


## 5. Critérios de aceite

| Id | Critério |
| --- | --- |
| CA-1 | Funil em "Equipe": o cliente liga, toca para os participantes com o Órbita aberto, o primeiro atende e os dois se ouvem. |
| CA-2 | Dois atendentes clicam em "Atender" ao mesmo tempo: só um fala com o cliente; o outro vê "Fulano já atendeu". |
| CA-3 | Ninguém atende em 25 s, funil em "Equipe, e o Astro se ninguém atender": o Astro atende. |
| CA-4 | Ninguém atende, funil em "Equipe": a ligação é recusada e aparece como perdida na conversa e nos "sem resposta". |
| CA-5 | Pessoa sem o recurso "Atender ligação" não recebe o toque e a rota de atender recusa com o aviso único de permissão. |
| CA-6 | Fim da ligação: a mensagem na conversa mostra quem atendeu e a duração, e a jornada do lead tem o evento. |
| CA-7 | Deploy no meio da ligação: a conversa continua e o fim é registrado. |
| CA-8 | Id de ligação de outra empresa na rota de atender responde como inexistente. |
| CA-9 | Número com limite abaixo de 2.000: "Ativar ligações" explica o motivo e não chama a Meta. Número elegível: depois de ativar, o botão de ligar aparece no WhatsApp do cliente e o estado na tela muda para "ligado". |
| CA-10 | A Meta recusa "Ativar ligações" por permissão do app: a pessoa vê o aviso "A Órbita ainda não tem a permissão…" com "Quem resolve: Órbita", o aviso fica fixo na configuração do número e não aparece o texto cru da Meta. |
| CA-11 | A Meta recusa o atendimento de uma ligação sem ninguém clicar de novo: o Master e os Moderadores recebem um aviso no sino com o motivo e como resolver; um segundo erro igual no mesmo dia não gera outro aviso. |
| CA-12 | Erro com código fora do catálogo: aviso genérico com o código e o `fbtrace_id`, e o código no log. |

## 6. Abordagem

- **Estado da ligação:** na própria mensagem `voice_call` da conversa (`metadata.callStatus`, `answeredByUserId`, `answeredAt`, `endedAt`, `callId`). A reserva do RF-5 é um `updateMany` com a condição `callStatus = "ringing"`; contou 1, a pessoa ganhou. Não cria tabela: a ligação é uma mensagem da conversa e só é lida pelo id. (Campo `Json` filtrado só nessa condição, por id da mensagem; se virar consulta frequente, sobe para coluna.)
- **Fim do toque sem cron:** o navegador que tocava encerra quando o tempo do RF-2 acaba. Por garantia, cada ligação que toca dispara um evento Inngest (`calls/team.ringing`) que dorme até o fim do toque mais 2 s e faz o mesmo (`chat-end-unanswered-call`). O primeiro que chega leva; o outro não faz nada.
- **Webhook:** `call-webhook.ts` passa a decidir pela opção do funil: Astro (fluxo de hoje), equipe (grava "tocando", avisa e responde à Meta só com `pre_accept` quando alguém atender) ou equipe com reserva.
- **Navegador:** um componente global de chamada (montado uma vez no layout da plataforma) escuta o canal da pessoa no Pusher, toca, monta o `RTCPeerConnection` com a oferta da Meta e manda a resposta. O som usa um arquivo curto já existente ou novo em `public/`.
- **Rotas oRPC (Chat):** `chatCall.answer` (reserva + resposta), `chatCall.decline` (tira o toque dessa pessoa), `chatCall.hangup` (encerra na Meta) e `chatCall.giveUp` (prazo vencido). Todas com o escopo da empresa e o recurso `chat:atender-ligacao`.
- **Permissão:** recurso novo no catálogo da spec 0201, `chat:atender-ligacao` (ação "Editar"), aberto por padrão como os outros do Chat.
- **Configuração do número (RF-13 e RF-14):** função nova em `http/whats-oficial/calls.ts` para ler e mudar as configurações de chamada do número; rota oRPC na instância oficial, só Master e Moderador; o estado fica nas colunas da instância (`WhatsAppInstance`), não em `Json`, porque é lido para decidir o que a tela mostra. O webhook oficial passa a tratar `account_settings_update`. Atualizar `docs/whatsapp-oficial-overview.md` (regra 14).
- **Avisos de impedimento (RF-15 a RF-18):** o catálogo fica num só lugar, `features/whatsapp-official/lib/meta-call-errors.ts` (ou junto do tradutor que já existe para modelos, `campanhas/server/lib/template-meta-error.ts`, generalizado: é o segundo caso de traduzir erro da Meta, então extrai o comum em vez de copiar). O erro da Meta já chega estruturado (`metaError` com `code`, `error_subcode`, `fbtrace_id`) pelo cliente de `http/whats-oficial/client.ts`. O último impedimento do número fica em colunas da instância (`callingBlockedCode`, `callingBlockedAt`), para o aviso fixo e para não repetir no sino. O sino usa o sistema de notificações que já existe; o limite de um por dia é conferido por essas colunas, sem cron.
- **Gravação (Parte G):** o pedido de gravação vai no `accept` (e no `pre_accept`, se a Meta exigir) de `sendOfficialCallAction`, para equipe e IA. O evento `call_recording_available` chega no webhook oficial e dispara **um evento Inngest por gravação** (`calls/recording.available`), porque baixar e subir o áudio leva segundos, precisa de nova tentativa (link de 5 min, refaz pelo id) e não pode segurar a resposta do webhook. Volume: uma execução por ligação gravada, sem cron (S11). A função usa `downloadOfficialMedia` (`http/whats-oficial/get-media.ts`), sobe no R2 com o helper que já existe, cria o item do N-Box na pasta de sistema (mesmo padrão de `accounting/server/nbox/ensure-company-documents-folder.ts`, por `systemKey`) e atualiza a mensagem da ligação. Cuidado com a regra de ciclo de vida do R2 (as gravações não podem cair em prefixo com expiração).
- **Feature flag:** a opção "Equipe" só aparece com `NEXT_PUBLIC_CHAT_HUMAN_CALLS=true`. Remoção: depois de 30 dias ligado em produção sem incidente, apaga-se o flag e a condição.

## 7. Custo e riscos

- **Banco:** nenhuma tabela nova; alguns campos a mais no `metadata` da mensagem de ligação e quatro colunas na instância oficial (chamadas ligadas, data da última conferência, código e data do último impedimento). Uma migration pequena.
- **Inngest:** duas funções, só por evento e sem cron: `calls/recording.available` (uma execução por ligação gravada) e `calls/team.ringing` (uma execução por ligação que toca para a equipe, 2 steps). Com 50 ligações por dia são 50 execuções; com 500, 500. Precisa ser assíncrona porque espera o tempo do toque, e o navegador pode ter fechado. Depois do deploy, "Resync" do Inngest.
- **Variável nova:** `NEXT_PUBLIC_CHAT_HUMAN_CALLS` (secret `NEXT_PUBLIC_ENV` no build, regra 24b).
- **Risco 1: áudio direto do navegador com a Meta não testado.** A teoria (navegador inicia, Meta responde) é a mesma que fez o retransmissor funcionar, mas é preciso uma prova antes do resto. A primeira entrega é só essa prova: atender pelo navegador numa ligação real.
- **Risco 2: rede da empresa.** Firewall corporativo pode bloquear o áudio (UDP). Sem servidor TURN a ligação fica muda nessas redes. Fica anotado; um TURN pago entra só se aparecer o caso.
- **Risco 3: ninguém com o Órbita aberto.** A ligação não toca para celular bloqueado. O funil escolhe "Equipe, e o Astro se ninguém atender" para não perder a ligação.
- **Risco 4: limite da Meta.** Sem o limite de 2.000 conversas no número, a empresa não liga as chamadas; não depende de nós.
- **Risco 6: custo de armazenamento.** Cerca de 0,5 a 1 MB por minuto de ligação no R2. Barato, mas cresce sem retenção; a retenção automática fica para uma próxima etapa.
- **Risco 7: gravação cortada.** A própria Meta avisa que mudança de rede do cliente pode cortar a gravação (correção em andamento do lado dela). Tratado no RF-24.
- **Risco 5: permissões do app.** Se o app da Órbita ainda não tiver acesso avançado a `whatsapp_business_management`, o RF-13 só funciona depois da revisão da Meta. Conferir no painel do app antes de começar.

## 8. Ordem de entrega

1. **Prova:** atender uma ligação real pelo navegador (áudio direto com a Meta), sem tela final.
2. **Ativar ligações pelo Órbita** (RF-13, RF-14), que serve também às chamadas da IA.
3. RF-1 a RF-6, RF-9 e RF-12 (toque, atender, ligação, registro).
4. RF-7, RF-8, RF-10, RF-11 e passar para o Astro.
5. Parte G (gravação no Chat e no N-Box), que vale também para as ligações da IA.

## 9. Perguntas em aberto

1. ~~Quem recebe o toque~~: todos os participantes do funil (decidido).
2. ~~Celular~~: toca também no navegador do celular com o Órbita aberto (decidido). Texto original da pergunta — vale tocar pelo navegador do celular com o Órbita aberto (proposta: sim, mesma tela), ou só no computador?

## 10. Changelog

- 2026-12-29 — RF-21 e RF-23: cada ligação tem um arquivo só. O endereço no armazenamento e o item do N-Box saem do id da ligação, então uma nova tentativa do Inngest reaproveita o que já foi guardado em vez de duplicar. Gravar segue opcional por funil e desligado por padrão (RF-19).
- 2026-12-29 — segunda revisão (PR 620):
  - **Fim do toque pelo servidor** (`chat-end-unanswered-call`): cai o limite anotado abaixo, em que todos fechavam o navegador e ninguém encerrava o toque.
  - Aviso `connect` repetido pela Meta não faz uma ligação já atendida ou encerrada voltar a tocar.
  - Cliente que desliga enquanto a ligação conecta: ela fica encerrada, e quem atendeu recebe o aviso.
  - Ligação passada para o Astro que ele não atende (limite, crédito, falha) fica como **perdida**, não "em andamento".
  - Estado da equipe, transcrição do Astro e gravação mudam cada um só a própria parte da mensagem (`call-message.ts`): um não apaga o outro.
  - **Coexistência:** a Meta não entrega ligação pela API em número que também está no WhatsApp Business do celular. A configuração do funil explica isso no lugar do botão, e "Ativar ligações" recusa.
- 2026-12-29 — correções da revisão da PR 619: 
  - RF-3: só toca para quem está com o Órbita aberto (canal `private-user-*` ocupado no Pusher). Com ninguém online, a ligação vai para o Astro ou é recusada e fica como **perdida** na conversa. Se o Pusher não responder, toca para todos. Limite que fica: se todos fecharem o navegador no meio do toque, ninguém encerra o toque; quem desliga é o cliente ou a Meta.
  - Duas ligações ao mesmo tempo: a segunda espera na tela em vez de apagar a primeira, e cada uma tem o próprio fim de tempo. Microfone bloqueado não tira o toque da tela.
  - RF-15: cliente que desligou, áudio que falhou e "espere um pouco" não marcam mais o número como impedido; o texto "service" ou "device" não é mais lido como erro de áudio ("ice").
  - Com o Astro desligado no funil, pessoa da equipe que liga segue o caminho de qualquer cliente, em vez de ser atendida pelo Astro.
- 2026-12-27 — **teste local do toque** (aviso de chamada simulado e assinado como a Meta, no número de teste): toque na tela, Recusar, "ninguém atendeu → perdida" e "passa para o Astro" funcionaram. Corrigido: o toque escuta no cliente Pusher inteiro, porque outro componente cancela e refaz a assinatura do canal do usuário e derrubava o evento; quem recusa também fecha a ligação no fim do tempo. **Ligação real não testada:** o app de teste "ORBITA TESTE DISPARO" não está publicado e a Meta não entrega avisos reais a app não publicado (nem mensagem, nem chamada). Esse app também tem o número da FCS Climatizadores. Áudio do navegador com a Meta segue sem prova.
- 2026-12-27 — código das entregas 1 a 5 escrito (toque, atender no navegador, desligar, perdida, passar para o Astro, ativar ligações, avisos da Meta, gravação no Chat e no N-Box). `scripts/human-call-qa-check.ts` cobre CA-10, CA-12, CA-14 e os padrões de RF-1, RF-2 e RF-19. Sem ligação real testada.
- 2026-12-27 — **aprovada** pelo Weydson, com o celular também tocando (navegador do celular com o Órbita aberto).
- 2026-12-27 — pedido do Weydson: gravar as ligações e salvar no N-Box e no chat do lead. Entrou a Parte G (RF-19 a RF-25, CA-13 a CA-17) usando a gravação da própria Meta, com aviso aos dois lados; um evento Inngest por gravação.
- 2026-12-27 — pedido do Weydson: aviso de erro quando a Meta impedir algo, com como resolver. Entraram RF-15 a RF-18, o catálogo de impedimentos, CA-10 a CA-12 e o reaproveitamento do tradutor de erros da Meta que já existe nos modelos.
- 2026-12-27 — Weydson decidiu: toca para todos os participantes do funil. Informou que o número é da API oficial e que a Órbita é Tech Provider: entraram as regras de Tech Provider (webhook no app da Órbita, ativar chamadas pela API de configurações, permissões avançadas, `account_settings_update`, sandbox), RF-13, RF-14 e CA-9.
- 2026-12-27 — criada a pedido do Weydson, a partir do levantamento das chamadas da IA (specs 0086, 0087 e 0100). Aguarda aprovação.
