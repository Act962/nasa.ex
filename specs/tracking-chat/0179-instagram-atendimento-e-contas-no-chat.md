---
id: 0179
titulo: Atender pelo Instagram no chat e saber de qual conta é cada conversa
dominio: tracking-chat
status: em-revisao
autor: João Gabriel
criada: 2026-12-15
atualizada: 2026-12-15
branch: feature/tracking-chat-instagram-contas-20261215
pr:
peso: leve
---

# 0179 — Atender pelo Instagram no chat e saber de qual conta é cada conversa

## 1. Contexto

As conversas do Instagram já chegam ao chat (spec 0062), e o servidor já envia pela
conta certa (spec 0069, RF-18). Mesmo assim, a equipe não consegue responder:

- **Caixa de mensagem travada.** O rodapé do chat foi feito só para o WhatsApp:
  - funil **sem WhatsApp** conectado: o campo fica desligado e pede "Conectar instância";
  - funil com **WhatsApp Oficial**: a tela confere a janela de 24h contando só
    mensagens do WhatsApp. Numa conversa do Instagram nunca acha nenhuma, mostra
    "Fora da janela de 24h — envie um template" e trava o campo.

  Caso real: funil "ATENDIMENTO ÓRBITA", com 2 contas do Instagram, 16 conversas do
  Instagram e nenhum WhatsApp.
- **Envio que finge ter saído.** Quando nenhuma conta consegue enviar (conversa
  antiga e conta conectada pelo formulário), `message.create` grava a mensagem
  como enviada sem mandar nada.
- **Conta invisível.** A empresa pode ter até 20 contas (spec 0069). A tela não
  mostra por qual conta a conversa chegou e não deixa filtrar por conta. A conta só
  existe dentro do JSON de cada mensagem (`metadata.instagram.channelId`), que não
  serve para filtrar a lista com volume.

## 2. Objetivo

Responder pelo Instagram no chat, vendo por qual conta a conversa chegou e filtrando
a lista por conta.

## 3. Requisitos

| ID | Requisito |
| --- | --- |
| RF-1 | Conversa do Instagram libera o campo de texto mesmo sem WhatsApp no funil e mesmo com WhatsApp Oficial. |
| RF-2 | Na conversa do Instagram, a janela de 24h é contada pelas mensagens **diretas** que o cliente mandou pelo Instagram. Fora dela vale a RF-10. |
| RF-3 | Na conversa do Instagram ficam escondidos os envios que o Instagram não aceita pelo chat (áudio, arquivo, foto, figurinha, localização, contato, orçamento). Só texto. |
| RF-4 | Se nenhuma conta consegue enviar, o envio falha com mensagem clara, nada é gravado como enviado e nenhuma estrela é cobrada quando a empresa não tem conta ativa nem integração antiga. |
| RF-5 | A conversa guarda a conta do Instagram por onde chegou (`Conversation.socialChannelId`). Ela é atualizada a cada mensagem recebida. |
| RF-6 | O topo da conversa sempre mostra a conta ("via @conta"). O card da lista mostra só quando a empresa tem mais de uma conta do Instagram. |
| RF-7 | Com mais de uma conta na empresa, clicar no ícone do Instagram abre o menu "Contas do Instagram": "Todas as contas" e cada conta (inicial colorida e @), com o número de leads sem resposta. Escolher filtra a lista pelo Instagram e pela conta; a inicial da conta escolhida fica no canto do ícone. Com o Instagram ativo, o menu oferece "Ver todos os canais". Com uma conta só, o ícone filtra direto. |
| RF-8 | O filtro só lista contas da empresa da pessoa. Conta de outra empresa passada na mão não devolve nada. |
| RF-10 | Solução provisória fora das 24h (o Instagram não tem template). A mensagem direta é **bloqueada** na tela e no servidor, antes de cobrar a estrela. A tela mostra o botão "Abrir no Instagram", que abre a conversa com o @ do cliente (`ig.me/m/<@>`), ou a caixa de entrada sem o @, e diz com qual conta entrar. Marcar um comentário do cliente libera a resposta nele. Sai quando a Meta aprovar o recurso "Human Agent" (prazo de 7 dias para resposta humana): aí o envio pelo chat passa a valer até 7 dias, com a tag `HUMAN_AGENT`. |
| RF-9 | A resposta usa a conta gravada na conversa quando nenhuma mensagem registra a conta. A assinatura do atendente sai sem asteriscos no Instagram, que não tem negrito por asterisco. |

## 4. Critérios de aceite

- [x] **CA-1** — Dado um funil sem WhatsApp e uma conversa do Instagram, quando a pessoa abre a conversa, então pode digitar e enviar texto.
- [ ] **CA-2** — Dado um funil com WhatsApp Oficial e uma conversa do Instagram com DM recebida há 2 horas, quando a pessoa abre a conversa, então o campo está livre e não aparece "envie um template".
- [x] **CA-3** — Dada uma conversa do Instagram cuja última DM do cliente tem mais de 24h, então o campo fica bloqueado e aparece "Abrir no Instagram" com o link para a conversa do cliente.
- [ ] **CA-8** — Dada a mesma conversa com um comentário do cliente marcado, então o campo libera e a resposta sai no comentário.
- [ ] **CA-9** — Dada a mesma conversa, quando o envio é chamado direto no servidor, então volta erro e nenhuma estrela é cobrada.
- [ ] **CA-4** — Dada uma conversa sem conta que consiga enviar, quando a pessoa envia, então recebe erro e a mensagem não aparece como enviada.
- [ ] **CA-5** — Dada uma DM nova pela conta B, então a conversa passa a apontar para B.
- [x] **CA-6** — Dada uma empresa com contas A e B, quando a pessoa escolhe A no menu do ícone do Instagram, então só aparecem conversas de A e a inicial de A fica no ícone.
- [x] **CA-7** — Dadas conversas criadas antes desta spec, depois da migration cada uma aponta para a conta da última mensagem recebida que registra a conta. Sem esse registro (integração antiga), fica sem conta: aparece só em "Todas as contas" e continua respondendo pela integração antiga.

## 5. Casos de borda

| ID | Caso | Comportamento |
| --- | --- | --- |
| CB-1 | Conta apagada | `onDelete: SetNull`: a conversa fica sem conta, sem selo, e só aparece em "Todas". |
| CB-2 | Empresa com uma conta só | Sem selo no card e sem menu de contas: o ícone filtra direto. |
| CB-3 | Conversa de WhatsApp | Nada muda: a coluna fica nula e o rodapé segue igual. |
| CB-4 | Visão "Todas as empresas" | O menu de contas não aparece (as contas são de várias empresas). |

## 9. Changelog

- 2026-12-15 — criada. CA-1, 3, 6 e 7 conferidos no ambiente local; CA-2, 4 e 5 sem teste real (pedem WhatsApp Oficial no funil e envio de verdade pelo Instagram).
- 2026-12-15 — RF-7: a fileira de chips virou menu no ícone do Instagram, com contador de sem resposta por conta. CA-7: a migration não preenche mais a conta mais antiga em conversa sem registro (eram da integração antiga e passariam a responder pela conta errada). RF-4: recusa antes de cobrar quando a empresa não tem conta ativa nem integração antiga.
- 2026-12-15 — RF-10 (provisória): fora das 24h a mensagem direta pelo chat é bloqueada, com o botão "Abrir no Instagram". "Chamar no WhatsApp" ficou de fora: o lead do Instagram não tem telefone de verdade (o campo guarda o código do Instagram). CA-3 conferido no navegador; CA-8 e CA-9 sem teste (um erro no código mandaria mensagem real ao cliente).
- 2026-12-15 — RF-2: a janela de 24h também conta a mensagem direta da integração antiga "Instagram DM", gravada sem metadata (apontado na revisão do PR #581). Sem isso, a conversa antiga ficava liberada depois das 24h e a Meta recusava o envio já cobrado.
