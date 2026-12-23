---
id: 0191
titulo: Filtros do chat salvos por pessoa
dominio: tracking-chat
status: em-revisao
autor: João Gabriel (com Claude)
criada: 2026-12-23
atualizada: 2026-12-23
branch: feature/tracking-chat-filtros-salvos-20261223
pr:
peso: leve
---

# 0191 — Filtros do chat salvos por pessoa

## 1. Contexto

Quem atende trabalha com a lista de conversas filtrada, mas os filtros somem sozinhos. Parte deles morava na URL (responsável, temperatura, status, favoritas, ordenação) e parte só na memória da tela (canal, etiquetas, etapa, arquivados). Com isso:

- abrir uma conversa por uma notificação de mensagem troca o endereço e apaga os da URL;
- no celular, abrir uma conversa desmonta a lista e apaga os da memória;
- trocar de funil apaga etiquetas e etapa; recarregar a página apaga tudo o que não está na URL.

## 2. Objetivo

Cada pessoa mantém os próprios filtros do chat, em qualquer aparelho, até ela mesma desfazer.

### Não-objetivos

- Salvar o texto da busca.
- Vários conjuntos de filtros com nome, ou filtro definido pelo gestor para a equipe.
- Mudar os filtros do board, que continuam na URL.

## 3. Requisitos

| ID | Requisito |
| --- | --- |
| RF-1 | Todo filtro da lista (canal, conta do Instagram, etapa, status, temperatura, responsável, etiquetas, favoritas, arquivados) e a ordenação são salvos ao mudar, sem botão de salvar. |
| RF-2 | São da pessoa: ninguém mais vê nem é afetado. |
| RF-3 | Há um conjunto por funil. "Todas as empresas" tem o seu, e "Todos os funis" tem um por empresa. |
| RF-4 | Com algum filtro ativo, a lista avisa que ele está salvo e oferece "Limpar tudo" em um clique. |

## 4. Critérios de aceite

- [x] **CA-1** — Dado um filtro ativo, quando recarrego a página ou entro em outro aparelho, então ele continua aplicado.
- [x] **CA-2** — Dado um filtro ativo, quando a conversa abre por um endereço sem parâmetros (notificação), então a lista continua filtrada.
- [x] **CA-3** — Dado um filtro ativo, quando chega mensagem nova, então ele continua aplicado.
- [x] **CA-4** — Dado filtros diferentes nos funis A e B, quando alterno entre eles, então cada um volta com os seus.
- [x] **CA-5** — Quando clico em "Limpar tudo", então a lista volta ao normal e continua assim depois de recarregar.
- [x] **CA-6** — No celular, quando abro uma conversa e volto, então os filtros continuam.
- [ ] **CA-7** — Os filtros de uma pessoa não aparecem para outra.

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | Etiqueta, etapa ou participante salvo deixou de existir | A lista pode ficar vazia; o aviso e "Limpar filtros" aparecem. |
| CB-2 | Pessoa sem nada salvo | Lista igual à de hoje. |
| CB-3 | Duas abas em funis diferentes | Uma não apaga o que a outra salvou: o servidor troca só a chave do funil. |
| CB-4 | Falha ao salvar | O filtro vale na tela e um aviso aparece. |
| CB-5 | Canal E-mail | Não é salvo: abre outra caixa, não filtra conversas. |
| CB-6 | Link antigo com filtro na URL | O filtro da URL é ignorado no chat. |

## 6. Decisões de design

- **D-1 — Coluna `conversation_filters` (JSON) em `user_chat_preferences`, sem tabela nova.** Já é a linha de preferências de chat da pessoa. É configuração livre, lida inteira e nunca filtrada no banco.
- **D-2 — Um conjunto por funil, não um só.** Etiqueta, etapa e participante são do funil: carregados para outro, esvaziariam a lista.
- **D-3 — Fora da URL.** É o que fazia a notificação apagar os filtros. Os componentes do board aceitam valor de fora; sem ele, seguem na URL.

## 9. Riscos e rollback

- **Filtro esquecido parece conversa perdida.** Mitigado pelo RF-4.
- Migration só adiciona uma coluna nula; voltar o código não exige desfazê-la.
