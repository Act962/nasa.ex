---
id: 0174
titulo: Arquivar, checklist, colunas e comentários do Workspace pelo MCP do ÓRBITA
dominio: external-ai
status: em implementação
autor: João Gabriel
criada: 2026-12-07
atualizada: 2026-12-07
branch: feature/external-ai-mcp-workspace-crud-20261207
pr:
peso: leve
---

# 0174 — Arquivar, checklist, colunas e comentários do Workspace pelo MCP do ÓRBITA

## 1. Contexto

A [spec 0143](0143-workspace-pelo-mcp.md) deu à IA da pessoa leitura e edição dos cards. Faltam as ações que fecham o
ciclo: tirar um card do quadro, corrigir ou riscar item do checklist, apagar coluna e conversar no card. Hoje a IA cria
um card errado e não consegue tirá-lo, e não consegue registrar no card o que combinou com a pessoa.

## 2. Objetivo

A IA arquiva e restaura cards, edita e remove itens do checklist, apaga coluna vazia, lê e escreve comentários no chat
do card, com as mesmas permissões da tela.

### Não-objetivos

- Excluir card de vez (fica na tela, que exige arquivar antes).
- Arquivar ou apagar workspace, grupos do checklist, anexos, capa e links.
- Corrigir as rotas da tela que não conferem permissão (ver Dívida).

## 3. Requisitos

- **RF-1 — Ferramentas novas**:

  | Ferramenta | O que faz | Permissão |
  | --- | --- | --- |
  | `workspace_archive_action` | Arquiva ou restaura o card | `canDelete` do card (quem criou, dono do workspace, admin) |
  | `workspace_update_checklist_item` | Título, feito e data do item | `canEdit` do card |
  | `workspace_remove_checklist_item` | Remove o item | `canEdit` do card |
  | `workspace_delete_column` | Apaga coluna sem cards | membro não VIEWER do workspace |
  | `workspace_list_comments` | Últimos comentários do chat do card | quem pode ver o chat na tela |
  | `workspace_add_comment` | Escreve no chat do card, com aviso aos participantes | quem pode ver o chat na tela |
  | `workspace_list_tags` | Etiquetas do workspace, com cor e quantos cards usam | membro do workspace |
  | `workspace_create_tag` | Cria etiqueta (nome único no workspace, até 100) | membro não VIEWER do workspace |
  | `workspace_update_tag` | Renomeia ou muda a cor | membro não VIEWER do workspace |
  | `workspace_delete_tag` | Apaga e tira de todos os cards | membro não VIEWER do workspace |

- **RF-2 — Mesmo código da tela**: o envio de comentário sai da rota do chat para `postActionChatMessage`, usado pela
  rota e pelo MCP (mensagem, tempo real, aviso aos participantes e histórico).
- **RF-3 — Confirmação**: arquivar, apagar coluna e apagar etiqueta só gravam com `confirm: true`; sem ele devolvem o resumo.
- **RF-4 — Coluna com cards**: recusada, com a contagem. Apagar coluna com cards deixa os cards sem coluna, fora do quadro.
- **RF-5 — Registro**: toda ação entra no histórico com `(via <nome da IA>)`; o comentário leva o nome da IA na mensagem.

## 4. Critérios de aceite

- **CA-1**: arquivar sem `confirm` devolve o resumo e não grava; com `confirm`, o card sai de `workspace_get_board`;
  restaurar devolve.
- **CA-2**: participante que não criou o card recebe recusa ao arquivar.
- **CA-3**: item do checklist marcado como feito aparece feito em `workspace_get_action`; removido some.
- **CA-4**: item de card de outra empresa responde "não encontrado".
- **CA-5**: coluna com cards é recusada; coluna vazia é apagada com `confirm`.
- **CA-6**: comentário aparece em `workspace_list_comments` e gera aviso para os outros participantes.
- **CA-7**: pessoa de papel `member` que não participa do card não lê nem escreve comentário.
- **CA-8**: etiqueta criada aparece em `workspace_list_tags` e pode ser posta no card com `workspace_update_tags`;
  nome repetido (sem diferenciar maiúsculas) é recusado com o id da que já existe.
- **CA-9**: apagar etiqueta sem `confirm` devolve o resumo com a contagem de cards; com `confirm`, ela some dos cards.
- **CA-10**: VIEWER do workspace, ou quem não é membro dele, não cria, edita nem apaga etiqueta.

## 5. Decisões

- **D-1 — Arquivar exige `canDelete`**: arquivar é o primeiro passo da exclusão na tela; participante não exclui.
- **D-2 — Coluna só vazia**: a relação do card com a coluna é `SetNull`; o card ficaria órfão e sumiria do quadro.
- **D-3 — Comentário pelo chat do card**: é onde a equipe conversa; não há outro tipo de comentário no card.
- **D-4 — Etiquetas no MCP mais restritas que na tela**: a tela deixa qualquer membro da empresa mexer nas etiquetas
  de qualquer workspace dela; o MCP exige ser membro não VIEWER do workspace, como nas colunas. Nome repetido é
  recusado porque a IA pode repetir a chamada e criar duas etiquetas iguais.

## 6. Dívida e pendências

- A rota da tela que apaga coluna (`column.delete`) não confere empresa nem permissão: qualquer pessoa logada apaga
  coluna de outra empresa pelo id. Tarefa separada, urgente.
- Arquivar card, editar e remover item do checklist na tela só conferem a empresa, não o papel. O MCP confere.

## Changelog

- 2026-12-07 — criada.
- 2026-12-07 — testada de ponta a ponta no banco local pelo `/api/mcp` com chaves (dono, participante e membro de fora
  do card): CA-1 a CA-7 conferidos. O teste mostrou que uma falha do Pusher depois de salvar a mensagem derrubava o
  envio (erro para quem mandou, sem aviso aos participantes nem histórico); o tempo real virou best-effort em
  `postActionChatMessage`, o que vale também para a tela.
- 2026-12-07 — renumerada de 0169 para 0174: o número 0169 já tinha sido usado por outra spec na main.
- 2026-12-08 — CRUD de etiquetas (`workspace_list_tags`, `workspace_create_tag`, `workspace_update_tag`,
  `workspace_delete_tag`), CA-8 a CA-10 e D-4. Motivo: organizar a carteira de clientes pelo MCP sem depender da tela.
- 2026-12-08 — checagem de nome e gravação da etiqueta na mesma transação, com trava por workspace
  (`pg_advisory_xact_lock`): duas criações iguais ao mesmo tempo não passam juntas (revisão do PR #567). Sem índice
  único no banco: etiquetas já criadas pela tela podem ter nome repetido e quebrariam a migration.
