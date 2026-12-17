---
id: 0183
titulo: Visto azul, "digitando…" e avisos da conta do WhatsApp oficial
dominio: tracking-chat
status: implementada
autor: João Gabriel (com Claude)
criada: 2026-12-17
atualizada: 2026-12-17
branch: claude/meta-official-alerts
pr:
peso: leve
---

## 1. Contexto

Com o ÓRBITA HUB APP aprovado como Tech Provider, cada vez mais clientes usam o número oficial. Dois buracos apareceram:

- O ÓRBITA nunca marca a mensagem recebida como lida na API oficial. O cliente final vê só os tracinhos cinza, mesmo com a equipe ou a IA respondendo.
- A Meta já manda, para o webhook do app, avisos de modelo aprovado ou recusado, de limite do número, de alertas da conta e de bloqueio. Eles caíam em `no_phone_number_id` e eram ignorados. O dono só descobria ao abrir a tela ou quando a campanha parava.

## 2. Objetivo

- Visto azul quando alguém da equipe abre a conversa, e "digitando…" enquanto a IA prepara a resposta.
- Aviso no sino e no push dos admins da empresa para: modelo aprovado, recusado (com motivo), com reclamações, pausado ou desativado; mudança no limite diário; alertas da conta (`account_alerts`); violação, restrição, bloqueio, desbloqueio e conta apagada (`account_update`).

Fora do escopo: perfil comercial do número, WhatsApp Flows, opt-out de marketing, conversões de anúncios.

## 3. Requisitos

- **RF-1:** a IA mostra "digitando…" (que também marca como lida) dentro da etapa `run-agent`, só na mensagem do cliente e só no número oficial.
- **RF-2:** `message/mark-read` manda o visto azul da última mensagem não lida, só em conversa de WhatsApp, sem esperar a Meta.
- **RF-3:** os avisos da conta são conferidos pela assinatura da WABA (mesma regra do `account_update`), cada WABA à parte. WABA que não é de nenhuma instância recebe 200 sem conferir.
- **RF-4:** o aviso vai para admins e donos de cada empresa com instância na WABA, tipo `WHATSAPP_ACCOUNT_ALERT`, com dedupe de 7 dias por pessoa e pela chave do aviso, que inclui o `entry.time`. Se a gravação falhar no meio, o webhook responde 500 e a reentrega da Meta completa só quem ficou sem o aviso.
- **RF-5:** em `phone_number_quality_update`, o `THROUGHPUT_UPGRADE` (mais velocidade de envio) tem aviso próprio, separado da mudança do limite diário; `ONBOARDING` não gera aviso.
- **RNF-1:** nenhuma tabela nova e nenhuma função nova no Inngest. Tudo roda no webhook. O visto nunca lança; o aviso que falha no meio responde 500 para a Meta reentregar (RF-4).

## 4. Critérios de aceite

- **CA-1:** cliente manda mensagem num número oficial com IA ativa → vê "digitando…" e depois a resposta.
- **CA-2:** atendente abre a conversa → o cliente vê o visto azul.
- **CA-3:** modelo recusado na Meta → admins recebem "Modelo recusado" com o motivo.
- **CA-4:** `DISABLED_UPDATE` com `REINSTATE` → aviso informativo de desbloqueio, não crítico.
- **CA-5:** a mesma entrega repetida pela Meta não gera um segundo aviso.

## 5. Casos de borda

- Mensagem importada do histórico ou com mais de 30 dias: a Meta pode recusar o visto. O erro é engolido e só registrado no log.
- Funil sem número (só Instagram): o visto não é mandado e nada é registrado no log.
- Duas entregas simultâneas do mesmo aviso podem duplicá-lo (risco aceito, ver §9).
- Nos eventos `PARTNER_*`, o `entry.id` é o portfólio do parceiro: a WABA vem de `waba_info.waba_id`.

## 9. Riscos e rollback

- **Risco aceito:** dedupe por "checa e depois grava". Uma corrida rara gera aviso repetido. Uma trava exigiria tabela nova.
- **Rollback:** reverter o PR. Os campos do webhook já estavam inscritos antes, e os avisos voltam a ser ignorados.

## 10. Changelog da spec

| Data | Mudança |
| --- | --- |
| 2026-12-17 | Criada junto com a implementação. |
| 2026-12-17 | Revisão do Codex: aumento de vazão separado do limite diário (RF-5); dedupe por pessoa e 500 quando o aviso falha no meio (RF-4). |
