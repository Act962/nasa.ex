---
id: 0214
titulo: A conversa acompanha o número em que o cliente escreve
dominio: tracking-chat
status: implementada
autor: Claude (a pedido do João Gabriel)
criada: 2026-12-30
atualizada: 2026-12-30
branch: claude/funny-planck-qticv3
pr:
peso: leve
---

# 0214 — A conversa acompanha o número em que o cliente escreve

## 1. Contexto

Cada funil tem o seu número de WhatsApp, e o banco permite uma conversa por lead. O lead muda de funil (arraste no board, agenda, proposta, catálogo) e a conversa ora ficava, ora ia junto. Daí vinham três problemas:

- o sistema levava a conversa para o funil novo e, quando o cliente escrevia ao número antigo, nascia **outro lead**;
- o cliente escrevia ao número do funil novo e a resposta saía **pelo número antigo**. Na API Oficial ela ainda podia ser recusada, porque a janela de 24 h vale por número;
- a automação procurava a conversa pelo funil do lead e parava sem avisar (corrigido na [0139](../workflows/0139-fluxo-de-atendimento.md), CB-20).

## 2. Objetivo

O cliente é reconhecido e respondido pelo número em que escreveu, esteja o lead no funil que estiver, com o histórico numa conversa só.

### Não-objetivos

- Várias conversas por lead: mexeria em cerca de 40 arquivos (chat, fluxos, IA, propostas, catálogo).
- Juntar leads quando o cliente escreve a um funil onde nunca esteve: continua nascendo um lead novo, que pode ser outra negociação.
- Devolver ao número antigo as conversas levadas antes desta mudança: não há registro de onde vieram.

## 3. Requisitos

| ID | Requisito |
| --- | --- |
| RF-1 | `Conversation.trackingId` é o funil do número da vez. `previousTrackingIds` guarda os números por onde a conversa já passou. |
| RF-2 | Mensagem do cliente em outro número conhecido (o do funil do lead ou um anterior) passa a conversa para ele. Mensagem da equipe pelo celular, aviso repetido e outros canais não mudam o número. |
| RF-3 | Ao mudar de número, termina o fluxo do FlowAstro que esperava no antigo: a mensagem segue as regras do número novo. |
| RF-4 | Mover o lead **pelo sistema** leva a conversa só se o funil de destino tem WhatsApp conectado, porque a venda guiada e o catálogo continuam a conversa por ele. O número antigo fica guardado. O arraste no board nunca leva a conversa. |
| RF-5 | Envio automático (link, botões, template) sai pelo número da conversa. |

## 4. Critérios de aceite

Conferidos por `scripts/conversation-number-check.ts`, pela entrada real das mensagens.

- [x] **CA-1** — Dado um lead movido no board, quando o cliente escreve ao número antigo, então a mensagem entra na mesma conversa e o lead continua no funil novo.
- [x] **CA-2** — Dado o mesmo lead, quando ele escreve ao número do funil novo, então a conversa passa para esse número.
- [x] **CA-3** — Dado que ele volta a escrever ao número antigo, então a conversa volta com ele, com o histórico inteiro.
- [x] **CA-4** — Dado um lead movido pelo sistema, então a conversa só vai junto se o destino tem WhatsApp conectado, e escrever ao número antigo não cria lead.
- [x] **CA-5** — Dado um número de um funil onde ele nunca esteve, então nascem lead e conversa novos.
- [x] **CA-6** — Dado um aviso repetido de mensagem antiga, então o número da conversa não muda.

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | Outra conversa já ocupa o mesmo telefone no número de destino | A conversa fica onde está, com aviso no log; a mensagem entra nela. |
| CB-2 | Funil de um número anterior foi apagado | O id fica sem uso na lista; nada quebra. |
| CB-3 | Dois leads juntados | O número da conversa que some entra na lista da que fica. |
| CB-4 | Conversa antiga, sem números guardados | Vale o comportamento de antes até a próxima mudança. |

## 9. Rollout

A migration só acrescenta uma coluna com padrão vazio. Sem flag. Para desfazer, basta voltar o código: a coluna fica sem uso.

## 10. Changelog da spec

| Data | Autor | Mudança |
| --- | --- | --- |
| 2026-12-30 | Claude | Criada e implementada |
