---
id: 0190
titulo: Ordem pessoal dos trackings e visão do gestor
dominio: trackings
status: em-revisao
autor: João Gabriel
criada: 2026-12-22
atualizada: 2026-12-22
branch: feature/tracking-order-access-20261222
pr:
peso: leve
---

# 0190 — Ordem pessoal dos trackings e visão do gestor

## 1. Contexto

Um usuário pediu para deixar os cards de `/tracking` na ordem dele; hoje a lista sai sem ordem definida. Além disso, a página só mostra os trackings de que a pessoa participa: nem o Master enxerga os outros da própria empresa.

## 2. Objetivo

Cada pessoa organiza os seus trackings arrastando, e o gestor da empresa vê todos os trackings dela e pode entrar em qualquer um.

### Não-objetivos

- Ordem única para a empresa inteira.
- Mudar quem lê os leads: continua sendo só quem participa do tracking.
- Aplicar a ordem em outros seletores de tracking (chat, filtros, insights).

## 3. Requisitos

| ID | Requisito |
| --- | --- |
| RF-1 | Arrastar o card pela alça muda a ordem e salva só para a pessoa. |
| RF-2 | Tracking nunca ordenado fica no fim, do mais antigo ao mais novo. |
| RF-3 | Dono, administrador e moderador da empresa veem, em seção separada, os trackings de que não participam. |
| RF-4 | O gestor entra com um clique, como `ADMIN` do tracking, e isso fica no registro de atividades. |
| RF-5 | Só dono/admin do tracking ou gestor da empresa adiciona participantes (rota e Astro); o papel `OWNER` não é concedido por aí. |

## 4. Critérios de aceite

- [x] **CA-1** — Dado dois ou mais trackings, quando a pessoa arrasta um card, então a ordem continua após recarregar.
- [x] **CA-2** — Dado que uma pessoa ordenou, quando um colega abre a página, então a ordem dele não mudou.
- [x] **CA-3** — Dado um gestor fora de um tracking, quando abre a página, então o vê em "Outros trackings da organização", sem link para abrir.
- [x] **CA-4** — Dado o CA-3, quando toca em "Participar", então o card passa para a lista dele e abre com os leads.
- [x] **CA-5** — Dado um membro comum, quando abre a página ou chama `tracking.join`, então só vê os seus e recebe FORBIDDEN.
- [x] **CA-6** — Dado um membro comum, quando chama `tracking.addParticipant`, então recebe FORBIDDEN; admin do tracking e Master adicionam.
- [x] **CA-7** — Dado um arraste, quando a pessoa solta o card, então ele fica onde foi solto, sem os outros voltarem à ordem antiga.
- [x] **CA-8** — Dado um celular, quando a pessoa segura o card na borda da tela, então a alça segue sob o dedo e a rolagem para no fim da lista.

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | Registros antigos, sem posição | Coluna nula: vão para o fim (RF-2). |
| CB-2 | Id de outra empresa ou de que não participa no `reorder` | Ignorado. |
| CB-3 | Busca ligada | Sem alça: a lista está incompleta. |
| CB-4 | Dois cliques em "Participar" | Uma participação só (`skipDuplicates`). |
| CB-5 | Falha ao salvar a ordem | A tela volta à ordem anterior e avisa. |
| CB-6 | Id de tracking de empresa alheia em `get` e `listParticipants` | NOT_FOUND. |

## 6. Decisões de design

### D-1 — `position` em `TrackingParticipant`

- **Escolha**: coluna na tabela que já tem uma linha por pessoa e tracking.
- **Alternativas descartadas**: tabela de preferências (redundante); `Tracking.order` (a ordem de um mudaria a de todos); navegador (não segue a pessoa em outro aparelho).
- **Consequência**: só dá para ordenar o que se participa. Ao sair do tracking, a posição some junto.

### D-2 — O gestor vê o card, mas entra para ler os leads

- **Escolha**: manter a regra de leitura de leads e tornar a entrada explícita e registrada.
- **Alternativas descartadas**: liberar os leads a todo gestor; a regra está em dezenas de rotas (leads, chat, insights) e o acesso não deixaria rastro.

### D-3 — Limite próprio para a rolagem automática

- **Escolha**: ligar e desligar o `autoScroll` do dnd-kit a cada movimento, conforme a borda da lista.
- **Alternativas descartadas**: a opção `canScroll` da biblioteca, que não é consultada de novo com o dedo parado e deixava a página rolar até o fim.

## 9. Riscos e rollback

A migration só adiciona uma coluna nula, reversível com `DROP COLUMN`. O gestor passa a ver nome, etapas, contagem de leads e participantes de trackings que antes não apareciam para ele.

## 10. Changelog da spec

| Data | Autor | Mudança |
| --- | --- | --- |
| 2026-12-22 | João Gabriel | Criada |
| 2026-12-22 | João Gabriel | Incluídos RF-5, CA-6 a CA-8, CB-6 e D-3 (participantes, card flutuante e celular) |
