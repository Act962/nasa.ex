---
id: 0193
titulo: Painel do cliente — etapas com checklist, conversa interna e acompanhamento pelo link
dominio: leads
status: em implementação
autor: Weydson
criada: 2026-12-23
atualizada: 2026-12-23
branch: feature/W-leads-painel-do-cliente-20261223
pr:
peso: completa
---

# 0193 — Painel do cliente: etapas com checklist, conversa interna e acompanhamento pelo link

## 1. Contexto

Equipes que atendem um cliente ao longo de várias etapas (clínica, escola, assistência técnica,
imobiliária, consultoria) coordenam o "o que falta" em grupos de WhatsApp e planilhas. Exemplo que
originou o pedido: a EN CLINIC usa nove grupos (Exames, Cirurgias agendadas, Prontuário, Retornos,
Financeiro…). Em cada um, quase toda mensagem é sobre **um cliente específico**: "Fulana já mandou os
exames?", "contrato assinado", "falta o pagamento do sinal", "agendar retorno". Ninguém sabe, olhando
um lugar só, em que etapa cada cliente está e o que falta.

A spec 0192 resolveu o dia (chegada, sala, desfecho e quem reagendar). Esta spec resolve **a jornada
do cliente**: uma visão única, por cliente, do que já foi feito e do que falta, para a equipe e — no
que a empresa escolher — para o próprio cliente.

**Regra de produto:** nada aqui é de um nicho. "Paciente", "Pré-operatório", "Exames" são exemplos; a
empresa dá os nomes e monta as etapas. Textos fixos da tela são neutros ("cliente", "etapa",
"atendimento").

### O que já existe e será reaproveitado

| Já existe | Onde | Papel aqui |
| --- | --- | --- |
| Ficha do lead com abas (Observações, Jornada, Arquivos, Formulários, Vinculados, Contratos, Produtos, Tráfego) | `src/features/leads/components/lead-details.tsx` | O painel vira **uma aba nova** ("Acompanhamento") e um resumo no topo. Nada de tela nova. |
| Card do Workspace ligado ao lead (`Action.leadId`) com checklist em blocos (`SubActionGroup`/`SubActions`), responsáveis, prazos, anexos e conversa do card | `prisma/schema.prisma` (Action, SubActions), Workspace | **A etapa é um card.** O checklist do card é o "o que falta"; a conversa do card é a conversa interna da equipe sobre o cliente. |
| Workspace ligado a um funil (`Workspace.trackingId`), colunas, automações | Workspace | O quadro da jornada: **colunas = etapas**. Mover o card muda a etapa e dispara as automações que já existem. |
| Checklist modelo gerado por formulário (spec 0180, PR #577) | `FormSettings.generateActionsConfig` | Mesma ideia de modelo; ver D-2. |
| Link público do lead (`Lead.publicToken`, `/lead/[token]`) com etapa, responsável, fichas e formulários | `src/app/(public)/lead/[token]/page.tsx` | Vira o **link de acompanhamento**: ganha a seção "O que falta". |
| Agenda com desfecho, presença e lista "A reagendar" (spec 0192) | `src/features/agenda` | A aba mostra próximos agendamentos e o último desfecho. |
| Contratos e propostas do Forge, arquivos do lead (`LeadFile`) | abas existentes | Aparecem como itens do resumo, sem duplicar a aba. |
| Permissão por app (`lead-produtos` já esconde a aba Produtos) | `src/features/permissions/lib/app-permission-catalog.ts` | Base para esconder valores e financeiro (RF-12). |

## 2. Objetivo

Quem abre a ficha de um cliente vê, em um lugar só, **em que etapa ele está, o que falta, quem é o
responsável por cada item e o que a equipe conversou** — e o cliente, pelo link, vê o que falta da
parte dele. Sucesso: a equipe da empresa-piloto para de usar os grupos de "o que falta por cliente"
(Exames, Cirurgias agendadas, Prontuário).

### Não-objetivos

- Prontuário clínico (evolução médica, prescrição, CID). É de nicho e tem regra legal própria.
- Chat interno geral da equipe (grupo "Empresa", "Dia a dia"). Fica para outra spec.
- Pedido de receita/exame com geração de PDF (spec futura) e financeiro ligado ao cliente (spec futura).
- Cliente editar o checklist pelo link. Nesta spec ele só vê; o que ele envia vai por formulário (já existe).

## 3. Requisitos

### Funcionais

| Id | Requisito |
| --- | --- |
| RF-1 | **Jornada por funil.** A empresa escolhe, por funil, um Workspace como "quadro da jornada". As colunas desse quadro são as etapas. Um funil sem quadro de jornada não mostra nada novo. |
| RF-2 | **Etapa = card.** Cada cliente tem um card nesse quadro (`Action.leadId`). A coluna do card é a etapa atual. Um cliente tem no máximo um card ativo por quadro de jornada. |
| RF-3 | **Iniciar a jornada.** Na aba "Acompanhamento", botão "Iniciar acompanhamento" cria o card do cliente na primeira coluna, com o checklist do modelo (RF-4). Também pode nascer por automação do funil ("lead entrou na etapa X do funil") — reaproveitando os gatilhos existentes. |
| RF-4 | **Modelo de checklist por etapa.** Para cada coluna do quadro, a empresa define um checklist modelo (itens com título, responsável opcional, prazo em dias opcional, e "visível ao cliente" sim/não). Ao colocar o cliente, o card nasce com os blocos de **todas** as etapas (`SubActionGroup` com o nome da etapa). A coluna diz só em que etapa ele está. O prazo conta da chegada na etapa: até lá, o item aparece sem data. |
| RF-5 | **Aba "Acompanhamento" na ficha.** Mostra: etapa atual e linha das etapas (feitas, atual, próximas); o checklist do card agrupado por etapa, com marcar/desmarcar, responsável e prazo; itens vencidos em destaque; a conversa do card (comentários internos); próximos agendamentos e o último desfecho (0192); contratos e propostas com status (sem valores sem permissão, RF-12). |
| RF-6 | **Resumo no topo da ficha.** Uma linha: "Etapa: X · faltam N itens · próximo atendimento dd/mm". Clicar abre a aba. |
| RF-7 | **Conversa interna.** Comentar no painel grava na conversa do card (mesmo lugar que o Workspace usa) e avisa responsáveis e participantes, como hoje. Menção com @ avisa só quem foi mencionado. |
| RF-8 | **Anexar no item.** Um item do checklist pode receber arquivo (ex.: "Exames": o arquivo enviado). O arquivo vai para os arquivos do lead (`LeadFile`) e fica ligado ao item. |
| RF-9 | **Link de acompanhamento.** A página `/lead/[token]` ganha a seção "O que falta": etapas (nomes) e os itens marcados como visíveis ao cliente, com feito/pendente. Nunca mostra itens internos, conversa interna, responsáveis internos nem valores. |
| RF-10 | **Item concluído pelo cliente via formulário.** Um item visível pode apontar para um formulário do Órbita Forms; quando a resposta do cliente chega, o item é marcado como feito sozinho. |
| RF-11 | **Busca.** Na lista de contatos, filtro por etapa da jornada e por "tem item vencido". |
| RF-12 | **Permissão.** Valores (proposta, contrato, produtos) só aparecem para quem tem a permissão de ver valores do lead (`lead-produtos` hoje). A aba "Acompanhamento" segue a visibilidade do lead (quem não vê o lead não vê o painel). O link público nunca mostra valores. |
| RF-13 | **Nomes da empresa.** O nome da aba e o rótulo "Etapa" podem ser trocados pela empresa (ex.: "Prontuário", "Jornada", "Processo"), no mesmo padrão dos nomes configuráveis da Agenda (0192, D-8). |
| RF-14 | **Editar item no painel.** Quem pode editar o card (gestor, dono do quadro, quem criou ou participa — mesma regra do Workspace) vê um lápis em cada item para trocar nome, prazo e responsável. Responsável tem de ser membro do quadro. A permissão é conferida no servidor. |
| RF-15 | **Visão geral na tela Acompanhamento.** Por quadro de jornada e por etapa: clientes que estão nela e itens daquela etapa feitos, abertos e vencidos. Filtros: período (prazo dos itens), etiquetas do cliente e pessoas (participante do card ou responsável por item). Gestor da empresa vê tudo; os demais, só os cards em que participam ou têm item. Clicar no quadro ou na etapa abre o Workspace. Nos blocos do painel do cliente, o nome da etapa abre o card no Workspace. |
| RF-16 | **Várias jornadas.** Qualquer quadro do Workspace pode ser marcado como jornada, e a empresa tem quantas quiser, cada uma com etapas, checklist e mensagens próprias. Uma jornada pode ser copiada para criar outra. |
| RF-17 | **Tela "Configurar jornada"** em `/acompanhamento/[jornada]/configurar`, com as abas "Etapas e checklist" (uma etapa por vez, um item aberto por vez) e "Geral" (dono, administrador ou moderador): criar, copiar, renomear e desligar jornada; criar, renomear, reordenar e apagar etapa (só etapa sem cliente); itens de cada etapa; tracking que envia; nomes da aba e da etapa. Substitui a configuração em "Personalizar board". |
| RF-18 | **Escolher a jornada ao colocar o cliente.** Pela ficha, pela conversa (janela "Jornada") ou pela tela Acompanhamento. O card nasce na primeira etapa com o checklist pronto. O cliente pode estar em mais de uma jornada; a mesma jornada não cria dois cards. |
| RF-19 | **Mensagem ao concluir item.** Cada item pode ter um texto (com `{{nome}}`, `{{item}}` e `{{etapa}}`) e um modelo aprovado da Meta. Ao marcar o item como feito (pela ficha, pelo Workspace, pelo MCP ou pelo formulário do cliente), a mensagem sai na hora. Sai **uma vez por item**: desmarcar e marcar de novo não reenvia. |
| RF-20 | **Quando não dá para enviar** (sem telefone, janela de 24h fechada sem modelo, sem Stars, erro do WhatsApp), o item continua concluído, quem marcou vê o motivo e a linha do tempo do lead registra. Marcar de novo tenta outra vez. |
| RF-21 | **Início e tela da jornada.** `/acompanhamento` mostra, nesta ordem, um cartão por jornada com os clientes por etapa, os últimos colocados e quem tem item vencido. `/acompanhamento/[jornada]` tem etapas em abas, busca, filtros (prazo, etiqueta, pessoa) num botão e 20 clientes por página, os mais atrasados primeiro. O estado fica na URL. Substitui a visão geral do RF-15 (totais de itens por etapa saíram, a pedido). |
| RF-22 | **Quem envia.** Cada jornada pode ter um tracking fixo, cujo número manda todas as mensagens; sem ele, vale o número da conversa do cliente. Tracking sem número não pode ser escolhido. |
| RF-27 | **Item que abre, com subitens.** Na ficha e no card do Workspace, cada item abre para mostrar a observação e os subitens (título e feito); fechado, mostra "1 de 3" e os ícones. Etapas também recolhem, e um botão mostra ou oculta todos os detalhes. Subitem não conta no progresso, no atraso nem no link do cliente, e concluir todos não conclui o item (concluir pode mandar mensagem). |
| RF-26 | **Ver o card completo sem sair da ficha.** O botão "Abrir card", no topo de "O que falta", abre o card do Workspace por cima da ficha (descrição, anexos, conversa, histórico); ao fechar, a pessoa continua onde estava e o painel relê. Item com descrição mostra um ícone de observação, só como aviso. No celular, a aba do acompanhamento é a primeira da lista de cima e a página rola inteira. |
| RF-25 | **Acompanhamento pelo MCP.** A IA da pessoa monta e muda jornadas (criar inteira numa chamada, copiar, ligar um quadro, etapas, itens, mensagens, número que envia, nomes) e cuida dos clientes (listar, ver, colocar, mover, concluir item), pelas mesmas funções e permissões das telas. Fica no escopo do Workspace, sem chave nova. Apagar e desligar pedem confirmação; o template é conferido na Meta (existe, está aprovado e tem todas as variáveis) antes de gravar. Script: `scripts/acompanhamento-mcp-qa-check.ts`. |
| RF-24 | **Escolher o cliente em "Nova ação".** Em quadro de acompanhamento, a janela oferece o mesmo seletor de cliente da proposta (com cadastro rápido). Com cliente, o card nasce ligado a ele, na coluna escolhida, com o checklist completo; o nome preenche o título vazio. Cliente que já está na jornada é recusado. Sem cliente, é uma tarefa comum. |
| RF-23 | **Configurar pelo Workspace.** As configurações do quadro têm a aba "Acompanhamento": liga o quadro como jornada e edita checklist, mensagens e o tracking que envia, com as mesmas peças e a mesma permissão da tela Configurar. |

### Não-funcionais

| Id | Requisito |
| --- | --- |
| RNF-1 | A aba abre com no máximo 4 consultas fixas ao banco, independentemente do número de itens. Nada de consulta por item. |
| RNF-2 | Toda leitura e escrita filtra por `organizationId` do lead; o link público filtra por `publicToken` e só devolve itens visíveis. |
| RNF-3 | Sem função ou cron novo no Inngest. Prazos vencidos aparecem na leitura (comparação com a data atual); aviso de vencimento, se um dia existir, entra em spec própria. |
| RNF-4 | Funil sem quadro de jornada: zero mudança de comportamento. |

## 4. Critérios de aceite

- **CA-1** Funil sem quadro de jornada: a ficha fica igual a hoje.
- **CA-2** Com quadro configurado, "Iniciar acompanhamento" cria um card na primeira coluna com os itens do modelo dessa etapa; clicar duas vezes não cria dois cards.
- **CA-3** O card nasce com o checklist de todas as etapas; mover, voltar e avançar não duplica bloco. Chegar na etapa preenche o prazo dos itens dela.
- **CA-4** Marcar item na aba aparece marcado no Workspace e vice-versa.
- **CA-5** Comentário na aba aparece na conversa do card e avisa responsáveis/participantes.
- **CA-6** Link público mostra só itens "visíveis ao cliente"; item interno, conversa e valores nunca aparecem (testar lendo a resposta da rota, não só a tela).
- **CA-7** Resposta de formulário ligado a um item marca o item como feito.
- **CA-8** Usuário sem permissão de valores não vê valores de proposta/contrato na aba.
- **CA-9** Usuário de outra empresa, com o id do lead ou do card, recebe "não encontrado".
- **CA-10** Empresa renomeia a aba para "Prontuário" e a etapa para "Fase": os textos mudam na ficha e no link.

## 5. Casos de borda

- Card da jornada arquivado ou apagado: a aba volta a mostrar "Iniciar acompanhamento"; o histórico do card arquivado fica acessível pelo Workspace.
- Lead muda de funil: o card continua ligado ao lead; se o novo funil tem outro quadro de jornada, a aba mostra o card antigo como "jornada anterior" e oferece iniciar a nova.
- Coluna renomeada ou apagada no quadro: blocos já criados mantêm o nome antigo; o modelo da coluna apagada some.
- Item do modelo alterado depois: só vale para blocos criados dali em diante (não reescreve o que já está no card).
- Lead sem `publicToken`: o link é gerado sob demanda pela rota que já existe (`generate-public-link`).
- Vinculados do lead (`LeadMember`, ex.: dependentes): fora desta spec; o painel é do lead titular.

## 6. Decisões de design

### D-1 — Etapa é card do Workspace, não tabela nova

O card já tem tudo que o painel precisa: ligação com o lead, checklist em blocos, responsáveis, prazos,
anexos, conversa, automações e o MCP do Workspace. Uma tabela nova de "etapas do cliente" duplicaria
isso e criaria dois lugares para o mesmo "o que falta". Custo: o painel depende do Workspace; quem
não usa Workspace não tem jornada (aceitável — é opt-in, RNF-4).

### D-2 — Onde fica o modelo de checklist por etapa

Opção recomendada: **um campo Json de configuração na coluna do Workspace** (`WorkspaceColumn.checklistTemplate`),
com a lista de itens modelo da etapa. É configuração livre da empresa (payload que não é filtrado nem
somado), então Json é adequado; é lido só ao mover o card. Mesmo formato do checklist modelo da spec
0180, para reaproveitar o editor e o `buildChecklistPlan`. Alternativa descartada: tabela de itens
modelo — só se justificaria se fossem consultados sozinhos, e não são.

### D-3 — "Visível ao cliente" e "formulário que conclui" ficam no item

Duas colunas novas em `SubActions`: `isClientVisible Boolean @default(false)` e `completedByFormId String?`.
São filtradas (link público) e usadas na hora do envio do formulário, por isso colunas tipadas e não Json.
Default `false` garante que nada vaza para o link por engano.

### D-4 — Quadro da jornada por funil

Uma coluna nova em `Tracking`: `journeyWorkspaceId String?` (FK para Workspace, `SetNull`). Um funil tem
no máximo um quadro de jornada; o mesmo quadro pode servir a mais de um funil.

### D-5 — Nomes configuráveis

Duas colunas em `Organization`: `clientPanelLabel String?` (nome da aba) e `journeyStageLabel String?`
(rótulo de "Etapa"). Mesmo padrão de `agendaRoomLabel` (0192) e `leadMemberLabelSingular`.

### D-6 — Link público continua sendo o `/lead/[token]`

Não criar portal novo. A página já tem etapa do funil, responsável, fichas e formulários; ganha a
seção "O que falta". Uma rota pública nova (`leads.publicJourney`) devolve só os campos permitidos,
montados no servidor — a tela não recebe o card inteiro.

### D-7 — Jornada é uma marca no quadro (`Workspace.isClientJourney`), não um vínculo com o funil

Substitui a D-4. Com o vínculo por funil, cada lead só podia seguir a jornada do próprio funil. `Tracking.journeyWorkspaceId` foi removido antes de chegar a produção. Sem tabela nova.

### D-8 — A mensagem fica no modelo da etapa; o item guarda só de qual item do modelo veio

`SubActions.templateItemId` aponta para o item do modelo, então mudar o texto na configuração vale para os clientes que já estão na jornada. `SubActions.clientNotifiedAt` é gravado **antes** do envio, com `updateMany` condicionado a estar vazio: dois cliques, ou formulário e equipe ao mesmo tempo, mandam uma mensagem só. Se o envio falhar, volta a ficar vazio.

### D-9 — Envio direto, sem Inngest

É uma mensagem por ação de uma pessoa (~1 a 2 s). Não há espera nem repetição, então não entra função nova (S11). Atrasos e condições continuam nos Gatilhos Automáticos.

### D-10 — Enviar por outro tracking usa o contato do cliente naquele tracking

Um lead tem uma conversa só (`Conversation.leadId` é único) e pertence a um tracking. Para a jornada enviar por um tracking fixo, a mensagem vai para o lead com o mesmo telefone naquele tracking; se não existir, ele é criado na primeira coluna, como já acontece quando o cliente escreve para o número. Consequência aceita: a mesma pessoa pode passar a existir nos dois trackings.

### D-11 — Subitens em tabela própria (`SubActionStep`)

A alternativa era uma auto-relação em `SubActions`. Ela é lida em cerca de 30 lugares (progresso, atraso, link do cliente, insights): cada um teria de ignorar os subitens, e um esquecido erraria as contas em silêncio. A tabela é pequena, some com o item (`CASCADE`) e chega na empresa pela ação.

### Regras da Meta e segurança

- Número oficial: texto livre só com a janela de 24h aberta; fora dela, só modelo aprovado. Sem modelo, nada sai.
- Só o cliente do próprio card recebe. Nenhum valor, conversa interna ou responsável entra na mensagem.
- Configurar exige gestor da empresa; tudo é filtrado pela empresa ativa.

## 7. Impacto

- **Banco** (uma migration aditiva): `Tracking.journeyWorkspaceId`, `WorkspaceColumn.checklistTemplate` (Json),
  `SubActions.isClientVisible`, `SubActions.completedByFormId`, `Organization.clientPanelLabel`,
  `Organization.journeyStageLabel`. Nenhuma tabela nova.
- **Rotas**: leitura do painel por lead; iniciar acompanhamento; configurar quadro de jornada do funil e
  modelo da coluna; leitura pública da jornada por token. Marcar item, comentar e mover reutilizam as
  rotas do Workspace.
- **Telas**: aba nova na ficha, resumo no topo, configuração do modelo na coluna do Workspace, seção no
  link público.
- **Formulário**: no envio, marcar itens com `completedByFormId` daquele formulário e daquele lead
  (fora da transação do envio, como os efeitos da regra 18).
- **Guia do Astro** (regra 21): âncoras para "Iniciar acompanhamento" e para o modelo da coluna.
- **Inngest**: nada novo.

## 8. Plano de testes

- Script de QA em `scripts/` citando CA-2, CA-3, CA-6, CA-7 e CA-9 (criação idempotente, bloco por
  etapa sem duplicar, link público sem itens internos nem valores, formulário conclui item, isolamento
  entre empresas).
- Teste na empresa de teste (EN CLINIC TESTES, banco de desenvolvimento) com um quadro "Jornada"
  de 4 etapas.

## 9. Riscos e rollback

- **Vazamento pelo link público** (maior risco): mitigado pelo default `false`, pela rota pública que
  monta só os campos permitidos e pelo CA-6 testado na resposta da rota.
- **Card duplicado por clique duplo ou automação + clique**: criação dentro de transação que confere o
  card ativo do lead no quadro antes de criar.
- **Rollback**: tirar o quadro de jornada do funil desliga tudo (RNF-4). As colunas novas podem ficar
  sem uso até uma migration de limpeza.

## Ordem de entrega sugerida

1. Etapa 1: RF-1 a RF-7, RF-12, RF-13 (painel interno, sem link público).
2. Etapa 2: RF-8 a RF-11 (anexo no item, link "O que falta", formulário conclui item, filtros).

## 10. Changelog da spec

- 2026-12-24 — anexo de item apagado não vai para o link do cliente (RF-9; `LeadFile.isFromJourneyItem`, migration `20261225010000_lead_file_from_journey_item`); restaurar card arquivado, pela tela ou pelo MCP, confere se o cliente já está na jornada (CA-2).
- 2026-12-24 — code-review da PR 616: anexo de item interno fora do link do cliente e "Preencher" só com formulário publicado (RF-9); concluir item pelo MCP e mexer em subitens exigem poder editar o card (RF-25, RF-27); mover card confere se o cliente já está na jornada de destino, e mesclar leads arquiva o card repetido da origem (CA-2); trocar o status dentro do card também inicia os prazos da etapa (RF-4); mensagem que saiu e não foi gravada não é reenviada (RF-19); gravar uma etapa que mudou desde a leitura é recusado (RF-17); duplicar jornada mantém o número que envia (RF-16); "Precisam de atenção" escolhe os atrasos mais antigos (RF-21).
- 2026-12-24 — RF-26 e RF-27: card por cima da ficha, item que abre e subitens. Migration `20261225000000_sub_action_steps`.
- 2026-12-24 — RF-24 (cliente em "Nova ação") e RF-25 (ferramentas `journey_*` no MCP).
- 2026-12-24 — RF-4 mudou a pedido: o checklist inteiro nasce ao colocar o cliente, e não mais etapa por etapa ao mover o card.
- 2026-12-24 — Telas novas aprovadas em mock (RF-21, RF-22, D-10): Início, jornada e configuração por jornada; o vínculo com o funil saiu e entrou o tracking que envia. Migration `20261224230000_client_journey_sender`.
- 2026-12-24 — Etapa 3 (RF-16 a RF-20, D-7 a D-9): várias jornadas por empresa, tela de configuração própria, escolha da jornada ao colocar o cliente e mensagem automática ao concluir item. Migration `20261224210000_client_journey_boards`.
- 2026-12-24 — Etapa 2 (RF-8 a RF-11): item "visível ao cliente" e "formulário que conclui" no item e no modelo da etapa; "O que falta" no link do cliente (rota pública própria, só itens visíveis, sem conversa, responsável ou valor); resposta do formulário conclui o item depois do commit; anexo no item vai para os arquivos do lead (`LeadFile.subActionId`); filtro por etapa e por item vencido em Contatos (a tabela filtra; os números dos cartões do topo não). Migration `20261224120000_client_journey_client_items`. Diferença: o formulário só conclui o item quando a resposta cai no mesmo lead (o envio acha o lead pelo telefone/e-mail).
- 2026-12-23 — RF-15: visão geral por etapa com filtros na tela Acompanhamento; nome da etapa no painel abre o card no Workspace; a busca deixou de abrir o teclado sozinha (o resumo fica acima dela).
- 2026-12-23 — RF-14: lápis em cada item para editar nome, prazo e responsável, com a permissão de editar o card.
- 2026-12-23 — acesso rápido pelo celular: tela "/acompanhamento" (busca por nome ou telefone; sem busca, lista quem tem item vencido, depois quem tem atendimento hoje), item opcional no menu, "Ver ficha" da Agenda e da lista "A reagendar" e botão na conversa abrem direto a aba; no celular a aba vira o primeiro botão do menu de baixo da ficha.
- 2026-12-23 — etapa 1 implementada (sem teste no banco ainda). Divergências: o resumo do RF-6 fica no topo da própria aba (a aba só aparece quando o funil tem quadro); a configuração fica em "Personalizar board" › "Acompanhamento do cliente"; o bloco da etapa é criado ao mover o card pela tela, pelo MCP, pela automação e pelo mover em lote, e, para os outros caminhos (IA do Workspace, Astro), quando a aba é aberta; o modelo de item ainda não tem "visível ao cliente" na tela (entra com o link, etapa 2). Encontrado no caminho e fora do escopo: `leads.get` não filtra pela empresa.
- 2026-12-23 — rascunho inicial.
