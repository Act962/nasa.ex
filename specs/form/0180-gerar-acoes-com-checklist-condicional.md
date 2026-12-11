---
id: 0180
titulo: Card gerado pelo formulário nasce com checklist por seção, com itens condicionados às respostas
dominio: form
status: em-revisao
autor: João Gabriel (com Claude)
criada: 2026-12-10
atualizada: 2026-12-11
branch: feature/form-gerar-acoes-checklist-20261210
pr: 577
peso: leve
---

# 0180 — Card gerado pelo formulário nasce com checklist por seção, com itens condicionados às respostas

## 1. Contexto

A equipe da Órbita Hub (até 4 pessoas) implanta a plataforma para cada cliente novo. Depois do contrato e do grupo do WhatsApp, que já são automáticos, o cliente responde o formulário **"Entrada do Cliente — Implantação Órbita"**. A partir daí, hoje, alguém copia à mão o card MODELO no quadro **Implantação de Clientes** e apaga os itens que não valem para aquele cliente. Esquecer um item, como cobrar o convite da BM, é exatamente a dor que motivou a organização da carteira.

O formulário já tem **"Gerar ações"** (`FormSettings.generateActionsConfig`, `generateActionsForResponse`): cada resposta cria um card no quadro escolhido, com título, prazo, capa e o lead. O card nasce **sem checklist**, e não há como incluir uma tarefa só quando a resposta pede.

## 2. Objetivo

Quem configura o "Gerar ações" de um formulário define um checklist modelo, organizado pelas seções do próprio formulário; cada card gerado nasce com esse checklist, e cada item pode depender de uma resposta, ter prazo e ter responsável. A configuração fica onde a pessoa já trabalha: na seção, na opção da pergunta e na tela do "Gerar ações", com um simulador para conferir antes de publicar.

### Não-objetivos

- Mais de um card por resposta (multi-template). A config continua com um `template`.
- Condição composta (E/OU) num item. Um item tem no máximo uma condição.
- Tarefa ligada a seção **pulada**: o formulário não tem navegação condicional entre seções, então toda seção é sempre exibida. Item de seção entra pelas mesmas regras de condição.
- Responsável ou participante **do card** (só dos itens).
- Atualizar o card quando a equipe editar a resposta depois (`form.response_updated`).
- Criação ligada a produtos do contrato (Forge). Decisão do usuário em 2026-12-10.
- Gatilho novo nos Gatilhos Automáticos do workspace (`WS_*`). Ver D-1.
- **Responsável por função** ("quem cuida de Meta" em vez de um nome): pede guardar as funções de cada quadro, o que é decisão de schema (S3/S4). Fica para quando a equipe usar a fase 1 e confirmar a necessidade.
- **Resumo da manhã por pessoa**: é uma tarefa agendada do Claude lendo os quadros pelo MCP, não código da plataforma. Criada só quando o usuário pedir.

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | `ActionTemplate` ganha `checklist: ChecklistItemTemplate[]` (padrão `[]`). Cada item: `title` (texto, até 200 caracteres), `condition` (opcional), `dueDate` (`DueDatePreset` existente, opcional), `responsibleIds` (ids de usuário, até 5). |
| RF-2 | `condition` = `{ blockId, operator, value? }`, com `operator` ∈ `equals` (é igual a), `contains` (contém, para Checkbox e texto), `filled` (foi preenchida), `empty` (ficou vazia). `value` é obrigatório em `equals`/`contains`. Comparação sem diferenciar maiúscula/minúscula e ignorando espaços nas pontas. |
| RF-3 | Ao gerar o card, cada item entra se não tiver condição ou se a condição for verdadeira para a resposta; a ordem do modelo é mantida. |
| RF-4 | `dueDate` do item vira `finishDate` do item, calculado do horário do envio, como o vencimento do card. |
| RF-5 | `responsibleIds` vira responsável do item (`SubActionUserResponsible`), apenas para quem ainda é membro do quadro de destino no momento da geração; os demais são ignorados sem erro. |
| RF-6 | Na tela do formulário, seção "Gerar ações": lista do checklist com adicionar, editar, remover e reordenar; em cada item, condição (pergunta → operador → valor), prazo e responsáveis. Para pergunta de opções (Radio, Dropdown, Checkbox), o valor é escolhido entre as opções da pergunta. |
| RF-8 | Cada item tem `sectionId`: o id de um bloco **Separador de página** (`PageBreak`) do formulário, ou `null` (geral). No card, cada seção com pelo menos um item vira um bloco do checklist (`SubActionGroup`) com o título do separador ("Seção sem título" se vazio), na ordem das seções no formulário; itens gerais ficam fora de bloco, no topo. |
| RF-9 | No painel de propriedades do **Separador de página**: lista "Tarefas desta seção", com o mesmo editor de item de RF-6. |
| RF-10 | No painel de propriedades das perguntas de opção (Radio, Dropdown, Checkbox): "Tarefas por resposta", onde cada opção mostra as tarefas que ela gera e permite adicionar uma. A tarefa criada ali é um item com condição `equals` (Radio/Dropdown) ou `contains` (Checkbox) naquela opção. |
| RF-11 | Botão **Simular** no "Gerar ações": a pessoa escolhe respostas de teste só para as perguntas usadas em condições e vê os itens que entrariam, agrupados por seção, com prazo e responsáveis. Sem chamada ao servidor: usa a mesma regra pura do envio. |
| RF-12 | `ActionTemplate` ganha `descriptionFieldIds: string[]` (até 30). Ao gerar o card, a descrição recebe "Resumo da resposta": uma lista "Pergunta: resposta" das perguntas escolhidas, na ordem do formulário, só com as respondidas. Checkbox aparece pelos nomes das opções. Resposta longa é cortada em 500 caracteres. |
| RF-13 | Pergunta cujo nome parece senha (`senha`, `password`, `token`, `chave de acesso`) **nunca** vai para a descrição: a tela mostra "Senha não vai para o card" e bloqueia a escolha, o MCP recusa e a geração ignora mesmo se estiver salva. |
| RF-14 | Prazo do item ganha `after_item`: N dias depois do prazo de outra tarefa do checklist. Se a tarefa de referência não entrou no card, não tem prazo, foi apagada ou forma um ciclo, conta do envio. Na tela: opção "Depois de outra tarefa", com a escolha da tarefa e os dias. |
| RF-15 | MCP: `forms_get_task_template` mostra a configuração por nomes (quadro, coluna, título, resumo, checklist com condição, seção, prazo e responsáveis) e o que está disponível (seções, perguntas com opções, quadros ligados ao funil, membros do quadro). `forms_set_task_template` grava, mandando só o que muda; `checklist` substitui a lista. Sem `confirm` só devolve a prévia. Recusa quadro fora do funil, coluna de outro quadro, pergunta ou seção inexistente, opção que não existe, responsável fora do quadro e `after_item` apontando para tarefa fora da lista. Exige permissão de editar formulários na empresa. |
| RF-7 | O sanitizador do `update` do formulário (`src/app/router/form/update.ts`) normaliza o checklist: descarta item sem título ou com condição sem pergunta ou com operador inválido, limita a 50 itens e a 5 responsáveis por item. Condição `equals`/`contains` ainda sem valor é mantida e nunca casa; a tela mostra o aviso "Falta o valor", para a pessoa não perder o item ao salvar no meio da edição. |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | Sem migration, sem tabela, sem env var e sem função Inngest: o modelo mora no `generateActionsConfig` (Json de configuração livre do usuário, o caso permitido pela S3). |
| RNF-2 | Card e itens são gravados numa única transação, só com escritas de banco (regra 18). |
| RNF-3 | Falha na geração continua não derrubando o envio do formulário (comportamento atual, try/catch pós-commit). |

## 4. Critérios de aceite

- [ ] **CA-1** — Dado um checklist com 3 itens sem condição, quando o formulário é enviado, então o card nasce com os 3 itens, na ordem do modelo, todos desmarcados.
- [ ] **CA-2** — Dado o item "Cobrar convite da BM" com condição "Enviou o convite de acesso à BM?" **é igual a** "Vou enviar depois", quando a resposta é "Vou enviar depois", então o item entra; quando é "Sim, já enviei...", então não entra.
- [ ] **CA-3** — Dado um item com condição **contém** "Instagram" na pergunta Checkbox "Por onde os clientes chegam hoje", quando o cliente marca WhatsApp e Instagram, então o item entra.
- [ ] **CA-4** — Dado um item com condição **foi preenchida** em "ID da conta de anúncio", quando o campo fica vazio, então o item não entra; com **ficou vazia**, entra.
- [ ] **CA-5** — Dado um item com prazo "em 3 dias", quando o formulário é enviado, então o item tem `finishDate` no fim do 3º dia após o envio.
- [ ] **CA-6** — Dado um item com dois responsáveis, um deles fora do quadro de destino, quando o card é gerado, então só o membro do quadro vira responsável e o card é criado normalmente.
- [ ] **CA-7** — Dado um formulário com config salva antes desta mudança (sem `checklist`), quando é enviado, então o card nasce como hoje, sem itens e sem erro.
- [ ] **CA-8** — Dado um checklist em que nenhum item passa na condição, quando o formulário é enviado, então o card é criado sem itens.
- [ ] **CA-10** — Dado itens nas seções "Instagram" e "WhatsApp" e um item geral, quando o card é gerado, então o checklist tem o item geral no topo e dois blocos com esses nomes, na ordem do formulário.
- [ ] **CA-11** — Dado um item cuja seção (separador) foi apagada do formulário, quando o card é gerado, então o item entra como geral.
- [ ] **CA-12** — Dado o simulador com a resposta "Vou enviar depois", então ele mostra "Cobrar convite da BM"; trocando para "Sim, já enviei...", o item some — e o resultado é o mesmo que o envio real gera (mesma função).
- [ ] **CA-13** — Dado "Resumo da resposta" com CNPJ e "Por onde chegam" escolhidos, quando o cliente responde, então a descrição do card lista "CNPJ: ..." e "Por onde chegam: WhatsApp, Instagram", e pergunta sem resposta não aparece.
- [ ] **CA-14** — Dado a pergunta "Senha do Instagram" marcada no resumo (config antiga ou manual), quando o card é gerado, então a senha não aparece na descrição.
- [ ] **CA-15** — Dado o texto do cliente com `**` ou `#`, quando vai para a descrição, então aparece como texto, sem virar negrito ou título.
- [ ] **CA-16** — Dado "Convite BM" em 2 dias e "API oficial" 3 dias depois dele, quando o card é gerado, então a API vence no 5º dia; se "Convite BM" não entrar no card, a API vence no 3º dia.
- [ ] **CA-17** — Dado o MCP com `forms_set_task_template` sem `confirm`, então nada é gravado e a resposta traz a prévia; com `confirm=true`, a configuração é gravada e o editor mostra o mesmo checklist depois de recarregar.
- [ ] **CA-18** — Dado o MCP apontando um responsável que não é membro do quadro, então a gravação é recusada com o motivo.
- [ ] **CA-9** — Dado um item cuja condição aponta para uma pergunta que foi apagada do formulário, quando o formulário é enviado, então a condição é avaliada com a resposta vazia (`filled` → não entra, `empty` → entra, `equals`/`contains` → não entra).

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | Config antiga sem `checklist` | Normalizador devolve `[]` (CA-7). |
| CB-2 | Pergunta da condição apagada ou renomeada | Avalia como resposta vazia (CA-9); o editor mostra o item com aviso "pergunta não existe mais". |
| CB-3 | Opção da pergunta renomeada depois de salvar a condição | `equals` deixa de casar. O editor mostra aviso "opção não existe mais" para a pessoa corrigir. |
| CB-4 | Responsável saiu da empresa ou do quadro | Ignorado na geração (RF-5). |
| CB-5 | Envio repetido do mesmo formulário (dois cliques) | Cada envio é uma resposta própria e gera seu card, como hoje. Sem mudança. |
| CB-6 | Checklist com 50 itens | Gravados com um `createMany` na transação; responsáveis com outro `createMany`. Sem loop de queries. |
| CB-7 | Quadro de destino fora do funil do formulário | Mantém a regra atual: sem destino válido, não gera card (`skipped: no_target`). |
| CB-9 | Seção sem nenhum item que passe na condição | O bloco não é criado (sem bloco vazio). |
| CB-10 | Opção apagada da pergunta com tarefa ligada a ela | A tarefa continua na lista "Tarefas por resposta" marcada como "opção não existe mais", para a pessoa remover ou trocar. |
| CB-11 | Tarefas com prazo "depois de" uma da outra em ciclo (A depois de B, B depois de A) | Não trava: o ciclo conta do envio. |
| CB-12 | Pessoa apaga a tarefa usada como referência de prazo | O item mostra "Tarefa removida" e conta do envio até a pessoa trocar. |
| CB-13 | Editor aberto enquanto o MCP grava a configuração | O editor grava a versão antiga por cima ao salvar. O MCP avisa para recarregar a página (mesma nota das outras ferramentas de formulário). |
| CB-8 | Checkbox grava os ids das opções em `value` e os nomes em `meta.labels` | A condição compara pelo nome: lê `meta.labels`; resposta antiga só com ids é traduzida pelas opções do bloco. |

## 6. Decisões de design

### D-1 — Ampliar o "Gerar ações" do formulário, e não criar gatilho "Formulário respondido" nos Gatilhos Automáticos do workspace

O gatilho no workspace exigiria: valor novo em `NodeType` (migration), nova busca de fluxos por empresa + formulário (o evento não tem um `workspaceId` só), interpolação de respostas nos títulos e um filtro por resposta, que hoje para o fluxo inteiro em vez de ramificar. O "Gerar ações" já resolve destino, lead, prazo e pauta, roda após o commit e não usa Inngest. Fica tudo na tela do formulário, que é onde a pessoa pensa nas perguntas.

### D-2 — Uma condição por item

Cobre os casos levantados com o formulário de Entrada (BM, Instagram profissional, ERP, API). Composição E/OU só se aparecer o segundo caso real (S5).

### D-4 — Configuração centralizada, editada em três lugares

Todas as tarefas moram no `generateActionsConfig.template.checklist`. O painel da seção e o da pergunta são só atalhos que filtram e editam essa mesma lista. Gravar a tarefa dentro dos atributos do bloco (como `tagId` nas opções) espalharia a regra pelo `jsonBlock` e quebraria ao duplicar bloco ou trocar opção.

### D-3 — Manter a exigência de funil

O card herda o funil do formulário, para o lead e o card ficarem coerentes (regra atual de `resolveTarget`). Para o uso da Órbita Hub, o quadro **Implantação de Clientes** precisa estar ligado ao funil **TUDO EM ÓRBITA** (o do formulário de Entrada), nas configurações do quadro. É configuração, não código.

### D-5 — Descrição montada direto no formato do editor

A descrição do card é o JSON do TipTap. O resumo é montado direto nesse formato, sem passar por Markdown, para a resposta do cliente nunca virar formatação (CA-15) e para não depender de escapar caracteres.

### D-6 — Senha bloqueada pelo nome da pergunta

O formulário de Entrada pede a senha do Instagram em texto. Ela não pode parar na descrição do card, que toda a equipe vê. O bloqueio é pelo nome da pergunta, nos três pontos (tela, MCP e geração). A recomendação continua: tirar a pergunta de senha do formulário e usar o acesso de parceiro na BM.

## 9. Riscos e rollback

- **Risco:** condição que deixa de casar em silêncio depois que alguém renomeia uma opção (CB-3). Mitigação: aviso no editor.
- **Risco:** pergunta de senha com nome que o filtro não reconhece (ex.: "Código de acesso") ir para a descrição se alguém marcar. Mitigação: a escolha é manual e o nome aparece na tela; a recomendação é não pedir senha no formulário.
- **Rollback:** reverter o PR. Configs gravadas com `checklist` continuam válidas para o código antigo, que ignora a chave.

## 10. Changelog da spec

- 2026-12-10 — rascunho inicial.
- 2026-12-10 — fase 1 aprovada pelo usuário: blocos por seção (RF-8, RF-9), tarefa na opção da pergunta (RF-10), simulador (RF-11), D-4.
- 2026-12-10 — implementada na branch. Regra pura coberta por `scripts/form-checklist-qa-check.ts` (CA-1 a CA-5, CA-7 a CA-11, CB-9, RF-7). Sem teste automatizado: CA-6 (filtro de membros, no servidor) e CA-12 (simulador na tela, usa a mesma função). RF-7 ajustado: condição sem valor é mantida e nunca casa.
- 2026-12-11 — CB-8 corrigido após revisão do PR: o Checkbox grava ids, a condição agora compara pelos nomes das opções.
- 2026-12-11 — fases 2 e 3 no mesmo PR, a pedido do usuário: resumo da resposta na descrição (RF-12, RF-13, D-5, D-6), prazo depois de outra tarefa (RF-14) e ferramentas do MCP (RF-15). CA-13 a CA-16 e CB-11 cobertos no `scripts/form-checklist-qa-check.ts`. Responsável por função e resumo da manhã ficaram fora (não-objetivos).
