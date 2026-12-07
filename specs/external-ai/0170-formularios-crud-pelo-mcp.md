---
id: 0170
titulo: Editar, reordenar e remover campos e apagar formulário vazio pelo MCP do ÓRBITA
dominio: external-ai
status: implementada
autor: João Gabriel
criada: 2026-12-07
atualizada: 2026-12-07
branch: feature/external-ai-mcp-forms-crud-20261207
pr:
peso: leve
---

# 0170 — Editar, reordenar e remover campos e apagar formulário vazio pelo MCP do ÓRBITA

## 1. Contexto

A [spec 0154](0154-formulario-pelo-mcp.md) deu à IA ler respostas, criar formulário, acrescentar campos e publicar. Ela
não consegue corrigir: um rótulo errado, uma opção a mais ou um campo fora de ordem obrigam a pessoa a abrir o editor.

## 2. Objetivo

A IA edita nome, descrição e destino dos leads do formulário, edita, reordena e remove campos, e apaga formulário que
ainda não recebeu nenhuma resposta, com a permissão do app Formulários na tela.

### Não-objetivos

- Apagar formulário com respostas (a exclusão leva as respostas junto, em cascata). Para tirar do ar: despublicar.
- Editar blocos avançados além de rótulo e obrigatório (lista de itens, cálculo, assinatura, matriz).
- Aparência, mensagem final, pixel, retomada de sessão e geração de tarefas.
- Corrigir a rota da tela que apaga formulário sem conferir o papel (ver Dívida).

## 3. Requisitos

- **RF-1 — Ferramentas novas**:

  | Ferramenta | O que faz | Permissão |
  | --- | --- | --- |
  | `forms_update_form` | Nome, título do topo, descrição e funil/coluna onde os leads caem | `formularios.edit` |
  | `forms_update_field` | Pergunta, obrigatório, placeholder, ajuda e opções de um campo | `formularios.edit` |
  | `forms_move_field` | Muda a posição de um campo (com o grupo dele) | `formularios.edit` |
  | `forms_remove_field` | Remove um campo | `formularios.edit` |
  | `forms_delete_form` | Apaga formulário sem respostas, despublicado e fora de tarefas | `formularios.delete` |

- **RF-2 — Id do campo não muda**: editar mantém o id do bloco, então as respostas antigas continuam ligadas à pergunta.
  Opções de escolha única mantêm a etiqueta ligada a elas quando o texto da opção não muda.
- **RF-3 — Confirmação**: remover campo e apagar formulário só gravam com `confirm: true`; sem ele devolvem o resumo
  (quantas respostas o formulário tem e o que acontece com elas).
- **RF-4 — Campo em uso**: campo usado no título ou na capa da tarefa gerada pelo formulário não pode ser removido; a
  ferramenta diz onde ele é usado.
- **RF-5 — Cabeçalho travado**: o grupo travado do topo (título e descrição) não se move nem é removido.
- **RF-6 — Registro**: toda ação entra no histórico com `(via <nome da IA>)`.

## 4. Critérios de aceite

- **CA-1**: mudar a pergunta e marcar como obrigatório aparece em `forms_get_form`, com o mesmo `fieldId`.
- **CA-2**: trocar as opções de uma escolha única mantém a etiqueta da opção que não mudou.
- **CA-3**: mover um campo para depois de outro muda a ordem em `forms_get_form`; o cabeçalho continua no topo.
- **CA-4**: remover sem `confirm` devolve o resumo e não grava; com `confirm`, o campo some e as respostas antigas
  mostram a pergunta como "campo removido".
- **CA-5**: campo usado no título da tarefa gerada é recusado.
- **CA-6**: apagar formulário com resposta, publicado ou numa tarefa é recusado; vazio e despublicado é apagado.
- **CA-7**: papel sem `edit` ou `delete` no app recebe recusa.

## 5. Decisões

- **D-1 — Apagar só formulário vazio**: não existe arquivar formulário, e criar a coluna seria tabela mexida para um caso
  que despublicar já resolve. A exclusão serve para limpar o que a própria IA criou errado.
- **D-2 — Edição sobre o JSON de blocos no servidor**: funções puras em `features/form/lib/edit-form-blocks.ts`. O
  editor é de cliente e grava o JSON inteiro; se ele estiver aberto, salvar por cima desfaz a edição da IA (a instrução
  pede para recarregar a página, como já fazia em `forms_add_fields`).

## 6. Dívida e pendências

- A rota da tela que apaga formulário (`form.delete`) confere só a empresa, não o papel no app Formulários.
- Editar o formulário com o editor aberto em outra aba sobrescreve a edição da IA (o editor salva o JSON inteiro).
- Apagar não confere se outro formulário (botão "próximo formulário", pauta da tarefa) ou um fluxo aponta para este;
  a referência fica solta. O risco é baixo porque só se apaga formulário vazio e despublicado.

## Changelog

- 2026-12-07 — criada.
- 2026-12-07 — implementada. Apagar também recusa formulário com ficha, fechamento de período ou onboarding (todos
  apagariam junto ou perderiam o vínculo). `forms_update_form` ganhou `title` (título do topo). Teste ponta a ponta no
  banco local: CA-1 a CA-7 passando.
- 2026-12-07 — revisão da PR: opções com o mesmo texto mantêm cada uma o seu id (e a etiqueta, na escolha única). Antes
  as repetidas herdavam o mesmo id, e respostas de caixa de seleção que marcavam a primeira deixavam de bater.
