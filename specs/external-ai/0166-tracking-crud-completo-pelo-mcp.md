# 0166 — Tracking pelo MCP: CRUD completo

- **Status:** implementada
- **Peso:** leve
- **Domínio:** external-ai / trackings
- **Depende de:** [0145](0145-tracking-pelo-mcp.md)

## Problema

A 0145 deu à IA leitura e escrita básica de leads. Faltava o resto do que a tela faz: criar e arquivar funil, mexer em colunas e participantes, encerrar lead (ganho/perdido), mandar para a lixeira, mover entre funis e cuidar das etiquetas. O dev pediu "controle full" do app pelo MCP.

## Decisões

- **D-1. Um caminho só.** A lógica das rotas foi para `src/features/trackings/server/tracking-commands.ts` (criar/editar/arquivar funil, participantes, colunas, encerrar lead, lixeira, etiquetas). As rotas da tela viraram chamadas a esses comandos; o MCP chama os mesmos. Efeitos iguais: Stars, fluxos-padrão, pontos, jornada, conta a receber do ganho, histórico de atividades.
- **D-2. Permissões do MCP** (a tela continua como estava, ver "Fora do escopo"):
  - Ler: participar do funil.
  - Lead (criar, editar, mover, etiquetar, encerrar, lixeira): participar sem ser VIEWER.
  - Nome do funil, colunas e participantes: dono/admin do funil, ou dono/admin/moderador da empresa.
  - Arquivar funil: dono/admin/moderador da empresa (igual à tela).
  - Etiquetas (da empresa): dono/admin/moderador, ou quem não é VIEWER em algum funil da empresa.
  - Chave `orb_live_` só alcança as empresas dela.
- **D-3. "Apagar" é o da tela.** Lead vai para a lixeira (`currentAction=DELETED`), funil é arquivado (apagado de vez em 30 dias pelo cron), etiqueta é arquivada (volta com `restore`). Apagar lead de vez não existe pelo MCP.
- **D-4. Confirmação.** Lixeira, arquivar funil, apagar coluna, arquivar etiqueta e tirar participante exigem `confirm: true`; sem ele, a ferramenta responde o que vai sair (quantos leads, em quantos leads está a etiqueta).
- **D-5. Travas extras do MCP:** coluna só sai vazia (qualquer lead, até lixeira), sem fluxo apontando para ela e sem `systemKey`; não tira o último dono do funil; encerrar só lead em andamento e com motivo do próprio funil; mover entre funis só na mesma empresa, recusando se o destino já tem o telefone.
- **D-6. Ordem de colunas.** `position` (1 = primeira) põe a coluna entre as vizinhas. Funis antigos nasceram com todas as colunas na ordem 0; na primeira reordenação elas são renumeradas 0..n. Funis novos já nascem 0, 1, 2.
- **D-7. App visível para gestor sem funil.** Dono/admin/moderador de empresa vê o app mesmo sem participar de funil, para poder criar o primeiro.

## Ferramentas novas

`tracking_close_lead`, `tracking_trash_lead`, `tracking_create_tracking`, `tracking_update_tracking`, `tracking_archive_tracking`, `tracking_add_participants`, `tracking_remove_participant`, `tracking_create_column`, `tracking_update_column`, `tracking_delete_column`, `tracking_create_tag`, `tracking_update_tag`, `tracking_archive_tag`. `tracking_move_lead` passou a aceitar coluna de outro funil; `tracking_list_trackings` passou a trazer motivos de ganho/perda, cor e SLA das colunas.

## Critérios de aceite

- **CA-1** Funil criado pelo MCP nasce igual ao da tela (3 colunas, 6 motivos, IA, fluxos-padrão desligados, Stars).
- **CA-2** VIEWER não mexe em lead; MEMBER não mexe em coluna nem participante.
- **CA-3** Ferramentas de remoção sem `confirm: true` não alteram nada.
- **CA-4** Coluna com lead, com fluxo ou de sistema não é apagada.
- **CA-5** Ganho pelo MCP gera o mesmo histórico, jornada e conta a receber que o modal da tela.
- **CA-6** Mover para funil de outra empresa ou com telefone repetido é recusado com mensagem clara.

## Fora do escopo (reportado à parte)

- **IDOR nas rotas da tela**: `status.create/update/delete/updateNewOrder`, `tracking.update/delete`, `tracking.removeParticipant`, `leads.archive`, `leads.updateLeadAction`, `tags.update/delete/purge`, `tagGroups.update/delete` não conferem a empresa do usuário. Esta spec só moveu o código; a correção fica em tarefa separada.
- **Editar/apagar anotação**: não existe na tela (o histórico do lead é imutável). Não entra no MCP.
- **Reabrir lead ganho/perdido**: não existe na tela. Reabrir um ganho deixaria a conta a receber órfã; precisa de decisão de produto.
- **Bug**: o cron `delete-archived-trackings` usa `tracking.deleteMany`, mas `ai_setting` aponta para o funil sem `onDelete: Cascade`. Todo funil criado pela tela tem `ai_setting`, então o apagar de vez falha e derruba o lote inteiro: funil arquivado nunca é apagado. Visto no teste local.
- **Bug**: `archive-tracking` do Astro grava só `archivedAt`, não `isArchived`; o funil não some e o cron não apaga.

## Changelog

- 2026-12-04: criada e implementada.
