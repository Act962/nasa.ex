// Catálogo de âncoras que os guias do Astro podem destacar (spec 0046).
// O componente usa `data-guide={GUIDE_ANCHORS.x.id}`; `pnpm guides:check`
// confere que cada âncora usada por um guia ainda existe no código.

export const GUIDE_ANCHORS = {
  commentsConnectInstagram: {
    id: "comments.connect-instagram",
    description: "Botão que abre o passo a passo para conectar uma conta do Instagram, em /comments → Integrações e nos Satélites",
  },
  commentsAccountSelect: {
    id: "comments.account-select",
    description: "Seletor da conta do Instagram em uso, no topo de /comments",
  },
  plannerAccountFilter: {
    id: "planner.account-filter",
    description: "Filtro \"Conta\" do calendário do Planner: mostra só os posts de uma conta do Instagram",
  },
  plannerBrandKitSwitcher: {
    id: "planner.brand-kit.switcher",
    description: "Lista de kits da empresa (padrão e adicionais) e o botão \"Novo kit\", na aba Kit da Marca do Planner",
  },
  plannerBrandKitPage: {
    id: "planner.brand-kit.page",
    description: "Tela Kit da Marca do Planner (logos, cores, fontes, voz, produtos, materiais e referências)",
  },
  plannerBrandKitMeter: {
    id: "planner.brand-kit.meter",
    description: "Medidor de completude do Kit da Marca, com o que falta",
  },
  plannerAstroGenerate: {
    id: "planner.astro-generate",
    description: "Botão \"Gerar com o Astro\" no Roteiro do Novo conteúdo",
  },
  externalAiGenerateKey: {
    id: "external-ai.generate-key",
    description: "Botão \"Gerar chave\" em Satélites → IA externa (MCP do ÓRBITA para Claude Code)",
  },
  plannerWeeklyMindMap: {
    id: "planner.weekly-mind-map",
    description: "Botão \"Planejar a semana\" da aba Mapas Mentais do Planner",
  },
  plannerWeekdayTheme: {
    id: "planner.weekday-theme",
    description: "Etiqueta do tema fixo do dia da semana, acima do dia no calendário semanal do Planner",
  },
  plannerContentFilter: {
    id: "planner.content-filter",
    description: "Filtro \"Conteúdo\" do calendário do Planner (pautas da semana com o botão Criar)",
  },
  plannerImportWeeklyScript: {
    id: "planner.import-weekly-script",
    description: "Opção \"Conteúdo (roteiro da semana)\" do menu Criar do Planner",
  },
  plannerCreationsTab: {
    id: "planner.creations-tab",
    description: "Filtro \"Origem\" do Kanban do Planner (conteúdos criados por IA)",
  },
  commentsConnectWithMeta: {
    id: "comments.connect-with-meta",
    description: "Botão \"Usar @conta\" que conecta o Instagram já ligado na Meta",
  },
  workflowViewModeToggle: {
    id: "workflow-editor.view-mode",
    description: "Chave \"Ícones / Visual\" ao lado do botão Salvar no editor de Gatilhos Automáticos, que troca o desenho dos quadros",
  },
  workflowsViewToggle: {
    id: "workflows.view-toggle",
    description: "Chave \"Lista / Mapa\" na página de Gatilhos Automáticos do funil; o Mapa mostra todos os fluxos numa tela só",
  },
  workflowToolsButton: {
    id: "workflow-editor.tools-button",
    description: "Botão de engrenagem \"Configurações\" no editor de Gatilhos Automáticos, que mostra Histórico, Testar passo a passo e Clipboard",
  },
  automationsHubButton: {
    id: "automations-hub.button",
    description: "Botão \"Gatilhos Automáticos\" no rodapé da barra lateral, que abre a central de automações",
  },
  astroFlowButton: {
    id: "automations-hub.astro-flow-button",
    description: "Botão \"Criar fluxo com ASTRO\" nos Gatilhos Automáticos, que abre o campo para descrever a automação",
  },
  gatilhosOpenTrackingFlows: {
    id: "automations-hub.open-tracking-flows",
    description: "Botão da central de Gatilhos Automáticos que abre os fluxos e o mapa do último funil visitado",
  },
  trackingFlowsOpenCentral: {
    id: "workflows.open-central",
    description: "Botão \"Central de Gatilhos\" na página de fluxos de um funil, que leva à lista de todas as automações da empresa",
  },
  trackingFlowsAttendanceTemplate: {
    id: "workflows.attendance-template",
    description: "Botão \"Criar modelo de atendimento\" na página de fluxos de um funil, que cria um exemplo de atendimento por menu, desligado",
  },
  flowastroHubTabs: {
    id: "flowastro.hub-tabs",
    description: "Menu lateral da central do FlowAstro: Resumo; Atendimento (fluxos, IA, cliente sem resposta, consultores); Campanhas (disparos, modelos, contatos, analytics); Lembretes (meus lembretes, agenda de envios, retornos do lead, mensagens da agenda, cobranças, avisos da equipe) e Números",
  },
  flowastroAttendanceNumber: {
    id: "flowastro.attendance-number",
    description: "Seletor do número nas telas de Atendimento do FlowAstro: escolhe de qual número de WhatsApp são a IA, as interações e os consultores mostrados",
  },
  flowAstroAudience: {
    id: "flowastro.audience",
    description: "Campo \"Quem entra neste fluxo\" no bloco Início do editor do FlowAstro: todos, só leads com etiqueta ou só membros da equipe",
  },
  flowAstroSimulator: {
    id: "flowastro.simulator",
    description: "Botão \"Testar\" no topo do editor do FlowAstro: abre um celular à direita para conversar com o fluxo como cliente, sem WhatsApp",
  },
  flowAstroRunAutomation: {
    id: "flowastro.run-automation",
    description: "Escolha da automação no bloco \"Acionar automação\" do editor do FlowAstro, que dispara uma automação dos Gatilhos Automáticos para o lead",
  },
  flowAstroSaveReply: {
    id: "flowastro.save-reply",
    description: "Campo \"Guardar a resposta em\" do bloco Enviar mensagem com botões no FlowAstro, que grava o botão tocado numa variável do fluxo",
  },
  flowAstroNotifyTeam: {
    id: "flowastro.notify-team",
    description: "Configuração do bloco \"Avisar a equipe\" no FlowAstro: para quem (responsável, membros ou número de WhatsApp), o texto do aviso com variáveis e o resumo da IA",
  },
  flowAstroHttpRequest: {
    id: "flowastro.http-request",
    description: "Configuração do bloco \"Requisição HTTP\" no FlowAstro: método, URL, cabeçalhos, corpo com variáveis e a variável que guarda a resposta",
  },
  workflowMenuOptionOutputs: {
    id: "workflows.menu-option-outputs",
    description: "Lista de opções do menu salvo dentro do quadro Enviar Mensagem, no editor de um fluxo: cada pergunta tem um ponto de saída à direita para ligar um passo",
  },
  agendaLeadMoves: {
    id: "agenda.lead-moves",
    description: "Seção \"Movimentação do lead\" na aba Funil de uma agenda: coluna para onde o lead vai ao marcar, remarcar, cancelar e concluir (spec 0167)",
  },
  agendaClientMessages: {
    id: "agenda.client-messages",
    description: "Lista \"Mensagens ao cliente\" de uma agenda: liga, desliga e edita as mensagens automáticas ao cliente (spec 0185)",
  },
  agendaMessagesButton: {
    id: "agenda.messages-button",
    description: "Botão \"Mensagens\" da tela da Agenda: abre a lista das mensagens ao cliente de hoje, dos próximos dias e com falha (spec 0185)",
  },
  agendaNoticeEvents: {
    id: "agenda.notice-events",
    description: "Toggles \"Avisar a equipe\" na aba Avisos da equipe de uma agenda: cliente marcou, remarcou e cancelou (spec 0167)",
  },
  agendaNoticeRecipients: {
    id: "agenda.notice-recipients",
    description: "Lista \"Quem recebe\" o aviso à equipe, na aba Avisos da equipe de uma agenda (spec 0168)",
  },
  agendaNoticeMessage: {
    id: "agenda.notice-message",
    description: "Campo \"Mensagem do aviso\" com as variáveis, na aba Avisos da equipe de uma agenda (spec 0168)",
  },
  agendaNoticeChannels: {
    id: "agenda.notice-channels",
    description: "Toggles de WhatsApp e e-mail do aviso à equipe, na aba Avisos da equipe de uma agenda (spec 0167)",
  },
  agendaLevelsFields: {
    id: "agenda.levels-fields",
    description: "Campos Especialidade, Unidade e Ficha do profissional na aba Geral de uma agenda, que organizam o agendamento pelo WhatsApp em níveis",
  },
  workflowConsentStep: {
    id: "workflows.consent-step",
    description: "Janela de configuração do passo \"Pedir aceite\" de um fluxo: texto dos termos, link da política e os dois botões",
  },
  workflowGroupMessageStep: {
    id: "workflows.group-message-step",
    description: "Janela de configuração do passo \"Enviar para grupo\" de um fluxo: grupo de WhatsApp que recebe e o texto, com os números do dia",
  },
  workflowFormChatStep: {
    id: "workflows.form-chat-step",
    description: "Janela de configuração do passo \"Preencher formulário pela conversa\": formulário do Órbita Forms e os campos que serão perguntados no WhatsApp",
  },
  astroFlowEditButton: {
    id: "automations-hub.astro-flow-edit-button",
    description: "Botão \"Pedir ao ASTRO\" no editor de um fluxo, que abre o campo para pedir uma mudança naquele fluxo",
  },
  astroFlowEditField: {
    id: "automations-hub.astro-flow-edit-field",
    description: "Campo na base do editor de fluxo onde a pessoa diz o que o Astro deve inserir, tirar ou trocar",
  },
  astroFlowField: {
    id: "automations-hub.astro-flow-field",
    description: "Campo na base da página dos Gatilhos Automáticos onde a pessoa descreve o fluxo para o Astro montar",
  },
  automationsHubList: {
    id: "automations-hub.list",
    description: "Lista das automações da empresa na central de Gatilhos Automáticos, com busca, filtros e interruptor de ligar",
  },
  settingsChatbotTab: {
    id: "tracking.settings.chatbot-tab",
    description: "Aba \"Fluxo de atendimento\" nas configurações do funil",
  },
  chatbotIaCapabilitiesTab: {
    id: "tracking.chatbot-ia.capabilities-tab",
    description: "Aba \"O que o Astro pode fazer\" do Fluxo de atendimento",
  },
  attendanceSettingsSection: {
    id: "tracking.chatbot-ia.attendance-settings",
    description: "Seção \"Atendimento\": quem responde primeiro (equipe ou IA), tempos de espera e textos fixos (spec 0113)",
  },
  appointmentCheckCard: {
    id: "chat.appointment-check-card",
    description: "Cartão interno acima da conversa, no horário do agendamento: o cliente veio? Sim / Não / Cancelou (spec 0113)",
  },
  chatbotIaKnowledgePicker: {
    id: "tracking.chatbot-ia.knowledge-picker",
    description: "Seletor \"Documentos que o atendimento pode usar\" na aba \"O que o Astro pode fazer\" do Fluxo de atendimento",
  },
  trackingList: {
    id: "tracking.list",
    description: "Lista de trackings da organização em /tracking",
  },
  trackingReorder: {
    id: "tracking.reorder",
    description: "Alça de arrastar o card de um tracking em /tracking",
  },
  trackingJoin: {
    id: "tracking.join",
    description: "Botão \"Participar\" num tracking de que o gestor não participa, em /tracking",
  },
  trackingNewButton: {
    id: "tracking.new-button",
    description: "Botão \"Novo tracking\" em /tracking",
  },
  trackingCreateName: {
    id: "tracking.create.name",
    description: "Campo de nome no modal de criar tracking",
  },
  trackingCreateSubmit: {
    id: "tracking.create.submit",
    description: "Botão \"Criar\" no modal de criar tracking",
  },
  boardColumns: {
    id: "tracking.board.columns",
    description: "Área das colunas (etapas) do board do tracking",
  },
  boardNewLeadButton: {
    id: "tracking.board.new-lead",
    description: "Botão \"Novo Lead\" na barra do board",
  },
  boardCustomizeButton: {
    id: "tracking.board.customize",
    description: "Botão \"Personalizar\" na barra do board",
  },
  boardCustomizeSheet: {
    id: "tracking.board.customize-sheet",
    description: "Sheet \"Personalizar board\" com os toggles de campos",
  },
  catalogOrderSendQuote: {
    id: "catalog-order.send-quote",
    description: "Botão \"Enviar valor\" do pedido do Catálogo online, na aba Produtos/Serviços dos Detalhes do lead",
  },
  salesApproversCard: {
    id: "catalog.sales-approvers",
    description: "Cartão \"Venda guiada · aprovação dos setores\" em Integrações → NERP: aprovadores por setor e fluxos prontos",
  },
  orderApprovalsPanel: {
    id: "catalog-order.approvals-panel",
    description: "Lista de aprovações dos setores na aba Pedido do Propostas e Orçamentos do chat",
  },
  erpCarteiraImportButton: {
    id: "integrations.nerp.erp-carteira-import",
    description: "Botão \"Importar carteira\" do card Carteira de clientes do Winthor, em Integrações → NERP",
  },
  contactsSendEmailButton: {
    id: "contacts.selection.send-email",
    description: "Botão \"Disparar email\" da barra que aparece ao marcar contatos em /contatos",
  },
  emailTemplateSaveButton: {
    id: "campanhas.email-template.save",
    description: "Botão \"Salvar modelo\" do editor de Modelos de email das Campanhas",
  },
  catalogOrderConfirmPayment: {
    id: "catalog-order.confirm-payment",
    description: "Botão \"Confirmar pagamento recebido\" da aba Pedido, para loja que recebe PIX sem Asaas",
  },
  catalogOrderChatQuoteTab: {
    id: "catalog-order.chat-quote-tab",
    description: "Aba \"Pedido\" do painel Propostas e Orçamentos do chat, com os preços do NERP para enviar o valor do pedido do Catálogo online",
  },
  leadSheetName: {
    id: "lead-sheet.name",
    description: "Campo de nome no Sheet de novo lead",
  },
  leadSheetPhone: {
    id: "lead-sheet.phone",
    description: "Campo de WhatsApp no Sheet de novo lead",
  },
  leadSheetSubmit: {
    id: "lead-sheet.submit",
    description: "Botão \"Criar lead\" no Sheet de novo lead",
  },
  chatConversationList: {
    id: "chat.conversation-list",
    description: "Lista de conversas em /tracking-chat",
  },
  chatComposer: {
    id: "chat.composer",
    description: "Caixa de escrever e enviar mensagem na conversa aberta",
  },
  chatInstagramAccountMenu: {
    id: "chat.instagram-account-menu",
    description: "Ícone do Instagram na lista de conversas, que abre a escolha da conta (com mais de uma conta)",
  },
  chatSettingsButton: {
    id: "chat.settings-button",
    description: "Engrenagem da lista de conversas (abre as configurações do funil)",
  },
  chatNewLeadButton: {
    id: "chat.new-lead-button",
    description: "Botão \"+\" da lista de conversas no celular (abre o Novo Lead com o tracking atual)",
  },
  settingsInstanceTab: {
    id: "tracking-settings.instance-tab",
    description: "Aba \"Integrações\" nas configurações do tracking",
  },
  whatsappInstancesPanel: {
    id: "whatsapp.instances-panel",
    description: "Painel de instâncias de WhatsApp na aba Integrações",
  },
  whatsappCreateFirstInstance: {
    id: "whatsapp.create-first-instance",
    description: "Botão \"Criar primeira instância\" (funil sem número)",
  },
  whatsappProviderChoice: {
    id: "whatsapp.provider-choice",
    description: "Escolha do provedor no modal de nova instância",
  },
  whatsappInstanceName: {
    id: "whatsapp.instance-name",
    description: "Campo de nome no modal de nova instância",
  },
  whatsappInstanceSubmit: {
    id: "whatsapp.instance-submit",
    description: "Botão \"Criar\" no modal de nova instância",
  },
  whatsappQrDialog: {
    id: "whatsapp.qr-dialog",
    description: "Modal \"Conectar Instância\" com o QR Code",
  },
  agendaNewButton: {
    id: "agenda.new-button",
    description: "Botão \"Nova\" na lista de agendas, à esquerda em /agendas",
  },
  agendaCopyLinkButton: {
    id: "agenda.copy-link",
    description: "Botão \"Copiar link\" da primeira agenda na lista à esquerda",
  },
  agendaCreateTitle: {
    id: "agenda.create.title",
    description: "Campo de título no modal de nova agenda",
  },
  agendaCreateTracking: {
    id: "agenda.create.tracking",
    description: "Select de tracking no modal de nova agenda",
  },
  agendaCreateSubmit: {
    id: "agenda.create.submit",
    description: "Botão \"Continuar\" no modal de nova agenda",
  },
  forgeProposalsTab: {
    id: "forge.proposals-tab",
    description: "Aba \"Propostas\" no Comercial",
  },
  forgeNewProposalButton: {
    id: "forge.new-proposal",
    description: "Botão \"Nova Proposta\" na aba Propostas",
  },
  forgeClosingDefaultTemplate: {
    id: "forge.closing-default-template",
    description: "Campo \"Modelo de contrato padrão\" na aba Automação do Comercial → Modelo do contrato",
  },
  forgeAutomationTab: {
    id: "forge.automation-tab",
    description: "Aba \"Automação\" no Comercial",
  },
  forgeEventRules: {
    id: "forge.event-rules",
    description: "Jornada na aba Automação: passos da proposta (enviada, abriu, aceitou, recusou), do contrato (gerado, assinado, cancelado) e modelo do contrato",
  },
  forgeEventRuleSave: {
    id: "forge.event-rule-save",
    description: "Botão \"Salvar\" de um acontecimento na aba Automação do Comercial",
  },
  forgeRegisterSaleButton: {
    id: "forge.register-sale",
    description: "Botão \"Registrar venda\" na aba Propostas",
  },
  forgeRegisterSaleSubmit: {
    id: "forge.register-sale-submit",
    description: "Botão \"Gerar recibo\" na janela Registrar venda",
  },
  chatReceiptMenuItem: {
    id: "chat.receipt-menu-item",
    description: "Item \"Recibo\" no menu de anexos (+) do chat",
  },
  forgeReceiptsCard: {
    id: "forge.receipts-card",
    description: "Cartão \"Recibos\" no Painel do Comercial (abre Meus recibos)",
  },
  chatMyReceiptsButton: {
    id: "chat.my-receipts",
    description: "Botão \"Meus recibos\" no topo da tela Recibos do chat",
  },
  chatReceiptSubmit: {
    id: "chat.receipt-submit",
    description: "Botão \"Gerar e enviar\" na tela Recibo do chat",
  },
  forgeSettingsButton: {
    id: "forge.settings-button",
    description: "Botão de configurações (engrenagem) do Comercial",
  },
  forgeProposalLookOpen: {
    id: "forge.proposal-look-open",
    description: "Botão \"Personalizar visual\" nas configurações do Comercial",
  },
  forgeProposalLookSave: {
    id: "forge.proposal-look-save",
    description: "Botão \"Salvar visual\" na janela Visual da proposta",
  },
  forgeProposalTitle: {
    id: "forge.proposal.title",
    description: "Campo de título no formulário de proposta",
  },
  forgeProposalAddProduct: {
    id: "forge.proposal.add-product",
    description: "Botão \"Adicionar\" produto no formulário de proposta",
  },
  forgeProposalSave: {
    id: "forge.proposal.save",
    description: "Botão \"Salvar Proposta\"",
  },
  forgeProposalShareButton: {
    id: "forge.proposal.share",
    description: "Botão \"Copiar link\" no card da proposta",
  },
  forgeProductsTab: {
    id: "forge.products-tab",
    description: "Aba \"Produtos\" no Comercial",
  },
  forgeNewProductButton: {
    id: "forge.new-product",
    description: "Botão \"Novo Produto\" na aba Produtos",
  },
  forgeProductName: {
    id: "forge.product.name",
    description: "Campo de nome no modal de produto",
  },
  forgeProductSku: {
    id: "forge.product.sku",
    description: "Campo de SKU no modal de produto",
  },
  forgeProductValue: {
    id: "forge.product.value",
    description: "Campo de valor no modal de produto",
  },
  forgeProductSave: {
    id: "forge.product.save",
    description: "Botão \"Salvar Produto\"",
  },
  formList: {
    id: "form.list",
    description: "Lista de formulários em /form",
  },
  plannerRecordVideo: {
    id: "planner.record-video",
    description: "Botão \"Gravar vídeo com teleprompter\" no passo Criação do post do Planner",
  },
  formReportButton: {
    id: "form.report-button",
    description: "Ícone \"Relatório\" na linha do formulário em /form",
  },
  formResponsesDashboard: {
    id: "form.responses-dashboard",
    description: "Painel de respostas por pergunta em /form/responses/<id>",
  },
  formCreateButton: {
    id: "form.create-button",
    description: "Botão \"Criar formulário\" em /form",
  },
  formResponsesVisibility: {
    id: "form.settings.responses-visibility",
    description: "Opção \"Quem vê as fichas\" nas configurações do formulário (spec 0198)",
  },
  nerpFeaturesButton: {
    id: "nerp.features-button",
    description: "Botão \"Escolher funcionalidades\" do NERP (spec 0199)",
  },
  nerpFeaturesList: {
    id: "nerp.features-list",
    description: "Lista de funcionalidades do NERP na janela de escolha",
  },
  formBuilderSettingsTab: {
    id: "form.builder.settings-tab",
    description: "Aba Configurações no editor de formulário",
  },
  formStarterTemplates: {
    id: "form.starter-templates",
    description: "Lista de modelos prontos de formulário",
  },
  formCreateTitle: {
    id: "form.create.title",
    description: "Campo de título no modal de novo formulário",
  },
  formCreateSubmit: {
    id: "form.create.submit",
    description: "Botão \"Criar\" no modal de novo formulário",
  },
  formRecordsClosingButton: {
    id: "form.records.closing-button",
    description: "Botão \"Fechamento por cliente\" na lista de fichas de um formulário",
  },
  formWorkspaceNewRecord: {
    id: "form.workspace.new-record",
    description: "Botão grande que abre uma ficha nova na tela inicial das fichas de um formulário",
  },
  formWorkspaceSendLink: {
    id: "form.workspace.send-link",
    description: "Atalho \"Enviar link ao cliente\" na tela inicial das fichas, para o cliente conferir as fichas dele",
  },
  formRecordsDateFilter: {
    id: "form.records.date-filter",
    description: "Filtro de datas da lista de fichas, que também muda os números do painel",
  },
  leadMembersTab: {
    id: "lead.members.tab",
    description: "Aba \"Vinculados\" nos detalhes do lead (filhos, filiais, unidades ligados a ele)",
  },
  leadMembersNewButton: {
    id: "lead.members.new-button",
    description: "Botão \"Novo vinculado\" na aba Vinculados do lead",
  },
  leadMemberName: {
    id: "lead.members.name",
    description: "Campo de nome no cadastro de um vinculado do lead",
  },
  leadMemberSave: {
    id: "lead.members.save",
    description: "Botão \"Salvar\" no cadastro de um vinculado do lead",
  },
  formPublishButton: {
    id: "form.publish",
    description: "Botão \"Publicar\" no editor do formulário",
  },
  contactsNewLeadButton: {
    id: "contacts.new-lead",
    description: "Botão \"Adicionar novo lead\" em /contatos",
  },
  leadSheetTracking: {
    id: "lead-sheet.tracking",
    description: "Select de tracking no Sheet de novo lead (aberto fora de um tracking)",
  },
  contactsSearchField: {
    id: "contacts.search-field",
    description: "Campo \"Buscar contato\" em /contatos (abre a busca)",
  },
  contactsSearchDialog: {
    id: "contacts.search-dialog",
    description: "Janela de busca de leads",
  },
  workspaceNewButton: {
    id: "workspace.new-button",
    description: "Botão \"Novo workspace\" em /workspaces",
  },
  workspaceList: {
    id: "workspace.list",
    description: "Lista de workspaces em /workspaces",
  },
  workspaceCreateName: {
    id: "workspace.create.name",
    description: "Campo de nome no modal de novo workspace",
  },
  workspaceCreateSubmit: {
    id: "workspace.create.submit",
    description: "Botão \"Criar workspace\"",
  },
  actionNewButton: {
    id: "action.new-button",
    description: "Botão \"Nova ação\" dentro do workspace",
  },
  actionCreateTitle: {
    id: "action.create.title",
    description: "Campo de título no modal de nova ação",
  },
  actionCreateSubmit: {
    id: "action.create.submit",
    description: "Botão \"Criar ação\"",
  },
  playNewGame: {
    id: "play.new-game",
    description: "Botão \"Novo jogo\" do Órbita Play",
  },
  playPrizesTab: {
    id: "play.prizes-tab",
    description: "Aba \"Prêmios\" do jogo no Órbita Play",
  },
  playTotemTab: {
    id: "play.totem-tab",
    description: "Aba \"Totem\" do jogo: senha do admin e aparelhos vinculados",
  },
  playLiveTab: {
    id: "play.live-tab",
    description: "Aba Partida do Bingo e da Adedonha: regras da partida ao vivo",
  },
  playPhotoTab: {
    id: "play.photo-tab",
    description: "Aba Foto do Foto Totem no Órbita Play: moldura, câmera, Instagram e WhatsApp",
  },
  playOnlineTab: {
    id: "play.online-tab",
    description: "Aba Online do jogo no Órbita Play: link aberto, QR, limites e código pelo WhatsApp",
  },
  playDevicesNew: {
    id: "play.devices-new",
    description: "Botão Novo aparelho na tela Aparelhos do Órbita Play (totem com vários jogos).",
  },
  playDevicesCurrentGame: {
    id: "play.devices-current-game",
    description: "Seletor do jogo do momento de um aparelho, na tela Aparelhos do Órbita Play.",
  },
  actionRecurrence: {
    id: "action.recurrence",
    description: "Campo \"Repetir\" da ação (todo dia, dias úteis, semana, 15 dias, mês)",
  },
  actionAudioRecord: {
    id: "action.audio.record",
    description: "Botão \"Gravar áudio\" na descrição da ação",
  },
  paymentTabsBar: {
    id: "payment.tabs-bar",
    description: "Barra de abas do Financeiro (Painel, Receita, Despesa…)",
  },
  paymentNewReceivableButton: {
    id: "payment.new-receivable",
    description: "Botão \"Nova Receita\" na aba Receita do Financeiro",
  },
  paymentNewPayableButton: {
    id: "payment.new-payable",
    description: "Botão \"Nova Despesa\" na aba Despesa do Financeiro",
  },
  paymentMessagingSender: {
    id: "payment.messaging-sender",
    description: "Escolha do tracking (número de WhatsApp) que envia as cobranças, em Cobranças → Réguas e mensagens",
  },
  paymentDunningMessagesButton: {
    id: "payment.dunning-messages-button",
    description: "Botão \"Réguas e mensagens\" da aba Cobranças: edita os avisos e o texto enviado ao cliente",
  },
  paymentChargesView: {
    id: "payment.charges-view",
    description: "Aba Cobranças do Financeiro: cada receita com cliente, o status do pagamento e o envio dos avisos",
  },
  paymentBankConnect: {
    id: "payment.bank-connect",
    description: "Botão que abre o passo a passo para conectar a conta à API do banco (PIX com baixa automática), na aba Contas do Financeiro",
  },
  paymentBankConnectionBadge: {
    id: "payment.bank-connection-badge",
    description: "Selo da conexão com o banco na conta, na aba Contas do Financeiro: abre o painel da conexão",
  },
  paymentBankChargeMethod: {
    id: "payment.bank-charge-method",
    description: "Seção \"Como cobrar\" do painel da conexão com o banco: só PIX ou boleto com PIX, com multa, juros e desconto",
  },
  paymentBankConnectSubmit: {
    id: "payment.bank-connect-submit",
    description: "Botão \"Conectar e testar\" do passo a passo de conexão com o banco",
  },
  paymentEntryChargeSettings: {
    id: "payment.entry-charge-settings",
    description: "Bloco opcional \"Cobrança automática\" no formulário de nova receita (escolha da régua)",
  },
  paymentEntryDescription: {
    id: "payment.entry.description",
    description: "Campo de descrição no formulário de lançamento",
  },
  paymentEntryAmount: {
    id: "payment.entry.amount",
    description: "Campo de valor no formulário de lançamento",
  },
  paymentEntrySave: {
    id: "payment.entry.save",
    description: "Botão \"Salvar\" do lançamento",
  },
  paymentEntriesTable: {
    id: "payment.entries-table",
    description: "Tabela de lançamentos da aba Receita/Despesa (desktop)",
  },
  paymentOpenEntryMenu: {
    id: "payment.entry-menu",
    description: "Menu de ações de um lançamento em aberto (tabela)",
  },
  paymentRegisterPayment: {
    id: "payment.register-payment",
    description: "Item \"Registrar pagamento\" do menu do lançamento",
  },
  paymentPaidAmount: {
    id: "payment.paid-amount",
    description: "Campo \"Valor pago\" no diálogo de pagamento",
  },
  paymentConfirmPay: {
    id: "payment.confirm-pay",
    description: "Botão \"Confirmar Pagamento\"",
  },
  officialNumberBanner: {
    id: "official-number.banner",
    description: "Aviso \"Conecte seu WhatsApp oficial\" em /campanhas (sem número oficial)",
  },
  officialNumberWizard: {
    id: "official-number.wizard",
    description: "Assistente de conexão do número oficial (trazer/comprar, Meta, cartão)",
  },
  whatsappTemplateNewButton: {
    id: "whatsapp-template.new-button",
    description: "Botão \"Novo modelo\" em Campanhas › Modelos do WhatsApp",
  },
  whatsappTemplateName: {
    id: "whatsapp-template.name",
    description: "Campo de nome do modelo do WhatsApp",
  },
  whatsappTemplateBody: {
    id: "whatsapp-template.body",
    description: "Corpo do modelo do WhatsApp, com negrito, itálico, emoji e variável",
  },
  whatsappTemplateSubmit: {
    id: "whatsapp-template.submit",
    description: "Botão \"Enviar para análise\" do modelo do WhatsApp",
  },
  campaignNewButton: {
    id: "campaign.new-button",
    description: "Botão \"Nova campanha\" em /campanhas",
  },
  campaignName: {
    id: "campaign.name",
    description: "Campo de nome no diálogo de nova campanha",
  },
  campaignSendingNumber: {
    id: "campaign.sending-number",
    description: "Select \"Número de origem\" (WhatsApp oficial)",
  },
  campaignCreateSubmit: {
    id: "campaign.create.submit",
    description: "Botão \"Criar campanha\"",
  },
  memberAddButton: {
    id: "settings.member-add",
    description: "Botão \"Adicionar Membro\" em /settings/members",
  },
  memberInviteEmail: {
    id: "settings.member-email",
    description: "Campo de e-mail no modal de adicionar membro",
  },
  memberInviteSubmit: {
    id: "settings.member-submit",
    description: "Botão \"Adicionar\" no modal de membro",
  },
  trafegoNewCampaign: {
    id: "trafego.new-campaign",
    description: "Botão \"Nova campanha\" em /trafego/painel",
  },
  trafegoStartButton: {
    id: "trafego.start",
    description: "Botão \"Montar minha campanha\" na página do trafeGO",
  },
  trafegoWizard: {
    id: "trafego.wizard",
    description: "Assistente de montagem da campanha na página do trafeGO",
  },
  trafegoPublishTab: {
    id: "trafego.publish-tab",
    description: "Botão \"Publicar e editar\" no painel de uma campanha do trafeGO",
  },
  trafegoCreateDraft: {
    id: "trafego.create-draft",
    description: "Botão \"Criar rascunho\" na revisão da campanha de WhatsApp",
  },
  trafegoPublishCampaign: {
    id: "trafego.publish-campaign",
    description: "Botão \"Publicar\" de um rascunho de campanha no painel",
  },
  trafegoReviewFixes: {
    id: "trafego.review-fixes",
    description: "Botão \"Avaliar melhorias e aprovar\" de um rascunho que a equipe pediu ajustes",
  },
  pagesNewButton: {
    id: "pages.new-button",
    description: "Botão \"Novo site\" em /pages",
  },
  pagesList: {
    id: "pages.list",
    description: "Lista de sites em /pages",
  },
  pagesWizard: {
    id: "pages.wizard",
    description: "Assistente de criação de site (modelo → detalhes → criar)",
  },
  pagesPublishButton: {
    id: "pages.publish",
    description: "Botão \"Publicar\" no editor do site",
  },
  pagesSeoPanel: {
    id: "pages.seo-panel",
    description: "Bloco \"SEO e compartilhamento\" na aba Ajustes do editor do site",
  },
  pagesDeviceSwitcher: {
    id: "pages.device-switcher",
    description: "Seletor Computador / Tablet / Celular no topo do editor do site",
  },
  linnkerNewButton: {
    id: "linnker.new-button",
    description: "Botão \"Nova página\" em /linnker",
  },
  linnkerList: {
    id: "linnker.list",
    description: "Lista de páginas Linnker",
  },
  linnkerCreateTitle: {
    id: "linnker.create.title",
    description: "Campo de título no diálogo de nova página Linnker",
  },
  linnkerCreateSubmit: {
    id: "linnker.create.submit",
    description: "Botão \"Criar página\" do Linnker",
  },
  linnkerAddLinkButton: {
    id: "linnker.add-link",
    description: "Botão \"Adicionar link\" no editor Linnker",
  },
  linnkerLinkTitle: {
    id: "linnker.link.title",
    description: "Campo de título do link",
  },
  linnkerLinkUrl: {
    id: "linnker.link.url",
    description: "Campo \"URL de destino\" do link",
  },
  linnkerLinkSubmit: {
    id: "linnker.link.submit",
    description: "Botão \"Adicionar\" do link",
  },
  nboxUploadButton: {
    id: "nbox.upload",
    description: "Botão \"Enviar\" do N-Box",
  },
  nboxDropzone: {
    id: "nbox.dropzone",
    description: "Área de arrastar arquivos no envio do N-Box",
  },
  nboxNewFolderButton: {
    id: "nbox.new-folder",
    description: "Botão \"Pasta\" do N-Box",
  },
  nboxFolderName: {
    id: "nbox.folder.name",
    description: "Campo de nome da pasta",
  },
  nboxFolderSubmit: {
    id: "nbox.folder.submit",
    description: "Botão \"Criar\" da pasta",
  },
  nboxTransfersButton: {
    id: "nbox.transfers",
    description: "Botão \"Transferir\" do N-Box (link com prazo)",
  },
  nboxTransferDropzone: {
    id: "nbox.transfer.dropzone",
    description: "Área de arrastar arquivos da nova transferência",
  },
  nboxTransferCreateButton: {
    id: "nbox.transfer.create",
    description: "Botão \"Criar link\" da transferência",
  },
  nboxUploadLinksNav: {
    id: "nbox.upload-links",
    description: "Seção \"Pedidos de arquivos\" na lateral do N-Box (links de envio para clientes)",
  },
  nboxMoreActionsButton: {
    id: "nbox.more-actions",
    description: "Seta ao lado de \"Enviar\" do N-Box: abre Pedir arquivos, Transferir, Nova pasta e Guardar link",
  },
  nboxRequestFilesButton: {
    id: "nbox.request-files",
    description: "Botão \"Pedir arquivos\" do N-Box (link para cliente enviar arquivos)",
  },
  nboxRequestFilesCreateButton: {
    id: "nbox.request-files.create",
    description: "Botão \"Criar link de envio\" da janela Pedir arquivos",
  },
  plannerNewButton: {
    id: "planner.new-button",
    description: "Botão \"Novo Planner\" em /nasa-planner",
  },
  plannerList: {
    id: "planner.list",
    description: "Lista de planners",
  },
  plannerOrgPicker: {
    id: "planner.org-picker",
    description: "Seletor de empresa no novo planner",
  },
  plannerName: {
    id: "planner.name",
    description: "Campo de nome do planner",
  },
  plannerSubmit: {
    id: "planner.submit",
    description: "Botão \"Criar Planner\"",
  },
  plannerPostsTab: {
    id: "planner.posts-tab",
    description: "Aba \"Posts\" dentro do planner",
  },
  plannerNewPostButton: {
    id: "planner.new-post",
    description: "Botão \"Novo Post\"",
  },
  plannerPostTitle: {
    id: "planner.post.title",
    description: "Campo de título do post",
  },
  plannerPostSubmit: {
    id: "planner.post.submit",
    description: "Botão \"Criar Post\"",
  },
  plannerCalendar: {
    id: "planner.calendar",
    description: "Calendário do Planner (Semana/Mês) em /nasa-planner",
  },
  plannerTodayButton: {
    id: "planner.today-button",
    description: "Botão \"Hoje\" do calendário do Planner",
  },
  plannerViewToggle: {
    id: "planner.view-toggle",
    description: "Alternador Semana | Mês do calendário do Planner",
  },
  plannerClientFilter: {
    id: "planner.client-filter",
    description: "Filtro de clientes (empresas) do calendário do Planner",
  },
  plannerTypeFilter: {
    id: "planner.type-filter",
    description: "Filtro de formato (Feed, Carrossel, Reel, Story) do Planner",
  },
  plannerCreateMenu: {
    id: "planner.create-menu",
    description: "Botão \"Criar\" do calendário do Planner",
  },
  plannerBestTimeSlot: {
    id: "planner.best-time-slot",
    description: "Horário sugerido tracejado \"Programar\" no calendário",
  },
  plannerDraftsTab: {
    id: "planner.side-panel.drafts",
    description: "Coluna \"Rascunho\" do Kanban do Planner",
  },
  plannerApprovalTab: {
    id: "planner.side-panel.approval",
    description: "Coluna \"Aguardando aprovação\" do Kanban do Planner",
  },
  plannerComposerClient: {
    id: "planner.composer.client",
    description: "Escolha do cliente e da conta no criador de post",
  },
  plannerComposerAccounts: {
    id: "planner.composer.accounts",
    description: "Escolha das contas do Instagram (uma ou várias) no criador de post",
  },
  plannerComposerGroupAccounts: {
    id: "planner.composer.group-accounts",
    description: "Barra com as contas do grupo no criador de post: status de cada conta e \"conteúdo diferente nesta conta\"",
  },
  plannerComposerScheduleScope: {
    id: "planner.composer.schedule-scope",
    description: "Escolha entre programar em todas as contas ou só nesta, e o intervalo entre contas",
  },
  plannerComposerType: {
    id: "planner.composer.type",
    description: "Escolha do formato no criador de post",
  },
  plannerComposerSubmitApproval: {
    id: "planner.composer.submit-approval",
    description: "Botão \"Enviar para aprovação\" no criador de post",
  },
  plannerComposerSchedule: {
    id: "planner.composer.schedule",
    description: "Botão \"Programar\" no criador de post",
  },
  plannerReelCoverFromVideo: {
    id: "planner.reel.cover-from-video",
    description: "Botão \"Usar este quadro\" que define a capa do Reel a partir do vídeo",
  },
  plannerReviewApprove: {
    id: "planner.review.approve",
    description: "Botão \"Aprovar\" na revisão do post",
  },
  plannerReviewRequestChanges: {
    id: "planner.review.request-changes",
    description: "Botão \"Pedir ajustes\" na revisão do post",
  },
  plannerCommentsPanel: {
    id: "planner.comments-panel",
    description: "Painel \"Comentários automáticos\" (Comments) dentro do post do Planner",
  },
  plannerCommentsSave: {
    id: "planner.comments-save",
    description: "Botão \"Salvar automação\" do Comments no post do Planner",
  },
  plannerBroadcastSubmit: {
    id: "planner.broadcast-submit",
    description: "Botão \"Programar disparo\" do disparo de WhatsApp no Planner",
  },
  plannerFailedRetry: {
    id: "planner.failed-retry",
    description: "Botão \"Tentar de novo\" de post que falhou",
  },
  routeNewCourseButton: {
    id: "route.new-course",
    description: "Botão \"Novo curso\" no painel do criador",
  },
  routeCourseList: {
    id: "route.course-list",
    description: "Lista de cursos do criador",
  },
  routeCourseTitle: {
    id: "route.course.title",
    description: "Campo de título do curso",
  },
  routeCourseSubmit: {
    id: "route.course.submit",
    description: "Botão de salvar o curso",
  },
  routeNewLessonButton: {
    id: "route.new-lesson",
    description: "Botão \"Nova aula\" no editor do curso",
  },
  routeLessonTitle: {
    id: "route.lesson.title",
    description: "Campo de título da aula",
  },
  routeLessonSubmit: {
    id: "route.lesson.submit",
    description: "Botão de salvar a aula",
  },
  stationNick: {
    id: "station.nick",
    description: "Campo @nick da Space Station",
  },
  stationSubmit: {
    id: "station.submit",
    description: "Botão \"Criar Space Station\" / \"Salvar Perfil\"",
  },
  starFriendsRewardsTab: {
    id: "star-friends.rewards-tab",
    description: "Aba \"Cartões e prêmios\" do STAR FRIENDS",
  },
  starFriendsCampaignTab: {
    id: "star-friends.campaign-tab",
    description: "Aba \"Campanha\" do STAR FRIENDS (sorteio por cupom)",
  },
  starFriendsCampaignSave: {
    id: "star-friends.campaign-save",
    description: "Botão \"Salvar campanha\"",
  },
  starFriendsCampaignReviewApprove: {
    id: "star-friends.campaign-review-approve",
    description: "Botão \"Aprovar\" do cupom em conferência",
  },
  starFriendsLiveDraw: {
    id: "star-friends.live-draw",
    description: "Botão \"Abrir sorteio ao vivo\" da aba Campanha",
  },
  starFriendsDrawSimulator: {
    id: "star-friends.draw-simulator",
    description: "Botão \"Simular sorteio\" da aba Campanha",
  },
  starFriendsNotifyWinners: {
    id: "star-friends.notify-winners",
    description: "Botão \"Avisar ganhadores\" do quadro Sorteio da aba Campanha",
  },
  starFriendsDrawNext: {
    id: "star-friends.draw-next",
    description: "Botão \"Sortear\" da tela do sorteio ao vivo",
  },
  starFriendsPrizeCount: {
    id: "star-friends.prize-count",
    description: "Campo \"Quantidade de ganhadores\" do sorteio",
  },
  starFriendsCampaignManualReceipt: {
    id: "star-friends.campaign-manual-receipt",
    description: "Botão \"Lançar cupom manual\" da aba Campanha",
  },
  starFriendsCampaignVoidReceipt: {
    id: "star-friends.campaign-void-receipt",
    description: "Botão \"Anular cupom\" de um cupom aceito na aba Campanha",
  },
  starFriendsMemberDelete: {
    id: "star-friends.member-delete",
    description: "Botão de excluir participante (lixeira) na aba Participantes",
  },
  starFriendsNewReward: {
    id: "star-friends.new-reward",
    description: "Botão \"Novo prêmio\"",
  },
  starFriendsRewardName: {
    id: "star-friends.reward.name",
    description: "Campo de nome do prêmio",
  },
  starFriendsRewardCost: {
    id: "star-friends.reward.cost",
    description: "Campo de custo em ⭐ do prêmio",
  },
  starFriendsRewardSave: {
    id: "star-friends.reward.save",
    description: "Botão \"Salvar\" do prêmio",
  },
  integrationsSearch: {
    id: "integrations.search",
    description: "Busca dos Satélites (marketplace de integrações)",
  },
  integrationsConnectButton: {
    id: "integrations.connect",
    description: "Botão \"Conectar\" de um card de integração",
  },
  integrationsAiCompany: {
    id: "integrations.ai-company",
    description: "Seção IA da empresa em Satélites: consumo de IA, chaves e modelo de cada uso",
  },
  integrationsConfigDialog: {
    id: "integrations.config-dialog",
    description: "Janela de configuração da integração",
  },
  insightsSaveReportButton: {
    id: "insights.save-report",
    description: "Botão \"Salvar Relatório\" na lateral do Insights",
  },
  insightsReportName: {
    id: "insights.report.name",
    description: "Campo de nome do relatório",
  },
  insightsReportSave: {
    id: "insights.report.save",
    description: "Botão \"Salvar\" do relatório",
  },
  insightsReportFolderField: {
    id: "insights.report.folder",
    description: "Escolha da pasta ao salvar o relatório",
  },
  insightsNewReportFolder: {
    id: "insights.reports.new-folder",
    description: "Botão \"Nova pasta\" em Relatórios salvos",
  },
  insightsReportFolderList: {
    id: "insights.reports.folders",
    description: "Lista de pastas em Relatórios salvos",
  },
  insightsFolderMetric: {
    id: "insights.reports.folder-metric",
    description: "Escolha do número no gráfico de evolução da pasta",
  },
  insightsReportsViewMode: {
    id: "insights.reports.view-mode",
    description: "Troca entre blocos e lista nos relatórios salvos",
  },
  insightsAddInsightButton: {
    id: "insights.add-insight",
    description: "Botão \"Adicionar Insight\" de uma seção",
  },
  insightsAddInsightSheet: {
    id: "insights.add-insight-sheet",
    description: "Painel de indicadores da seção",
  },
  commentsConnectDialog: {
    id: "comments.connect-dialog",
    description: "Janela do passo a passo para conectar o Instagram",
  },
  commentsNewAutomation: {
    id: "comments.new-automation",
    description: "Botão \"Nova\" automação de comentários",
  },
  astroAgentsPanel: {
    id: "astro.agents-panel",
    description: "Painel de agentes na aba Permissões do Astro",
  },
  astroChatAddSite: {
    id: "astro-chat.add-site",
    description: "Botão \"Adicionar site\" do Astro Chat",
  },
  astroChatSiteDialog: {
    id: "astro-chat.site-dialog",
    description: "Janela \"Adicionar site\" do Astro Chat",
  },
  astroChatSiteSubmit: {
    id: "astro-chat.site-submit",
    description: "Botão \"Criar e ativar\" do site",
  },
  nerpConnectButton: {
    id: "nerp.connect",
    description: "Botão \"Conectar com nerp\"",
  },
  forgeProductCost: {
    id: "forge.product-cost",
    description: "Bloco \"Custo e margem\" no cadastro de produto do Comercial (custo por unidade e margem padrão)",
  },
  forgeImportCatalog: {
    id: "forge.import-catalog",
    description: "Botão \"Importar planilha\" na aba Produtos do Comercial",
  },
  forgeImportCatalogConfirm: {
    id: "forge.import-catalog-confirm",
    description: "Botão \"Importar N item(ns)\" que grava o catálogo depois da prévia",
  },
  forgeQuotesTab: {
    id: "forge.quotes-tab",
    description: "Aba \"O.S. e Orçamentos\" do Comercial (custo, margem e envio ao cliente)",
  },
  forgeQuoteSendActions: {
    id: "forge.quote-send-actions",
    description: "Botões Enviar, Copiar e Baixar proposta no cartão do orçamento",
  },
  forgeQuoteApprove: {
    id: "forge.quote-approve",
    description: "Botão \"Aprovar\" no cartão do orçamento: gera a O.S. no Workspace, a conta a receber e o lead ganho",
  },
  forgeQuoteDueDate: {
    id: "forge.quote-due-date",
    description: "Campo \"Prazo do serviço\" no editor do orçamento (o prazo de cada item fica na linha)",
  },
  forgeQuoteMarginFooter: {
    id: "forge.quote-margin-footer",
    description: "Rodapé do orçamento com custo, preço, lucro e margem por tipo",
  },
  forgeQuoteSettings: {
    id: "forge.quote-settings",
    description: "Ajuste \"Trabalho com ordens de serviço\" e margem padrão por tipo, nos ajustes do Comercial",
  },
  timeClockPunchButton: {
    id: "ponto.punch-button",
    description: "Botão \"Marcar ponto\" na tela de marcação do app Ponto",
  },
  timeClockTeamTab: {
    id: "ponto.team-tab",
    description: "Aba \"Equipe\" do app Ponto (só para quem gerencia)",
  },
  timeClockConfigureMember: {
    id: "ponto.configure-member",
    description: "Botão \"Configurar\" no cartão de um colaborador, na aba Equipe do Ponto",
  },
  timeClockDailyRate: {
    id: "ponto.daily-rate",
    description: "Campo \"Valor da diária\" na configuração do colaborador no Ponto",
  },
  timeClockRules: {
    id: "ponto.rules",
    description: "Seção \"Regras de adicional\" e o botão \"Nova regra\" na configuração do colaborador",
  },
  timeClockReportTab: {
    id: "ponto.report-tab",
    description: "Aba \"Relatório\" do app Ponto (horas e valores do mês)",
  },
  timeClockReportExport: {
    id: "ponto.report-export",
    description: "Botões \"Planilha\" e \"PDF\" do relatório do mês do Ponto",
  },
  timeClockScheduleTab: {
    id: "ponto.schedule-tab",
    description: "Aba \"Escala\" do app Ponto: calendário de turnos e folgas do mês (só para quem gerencia)",
  },
  timeClockGenerateSchedule: {
    id: "ponto.generate-schedule",
    description: "Botão \"Gerar mês 5x2\" da aba Escala do Ponto",
  },
  timeClockMemberHistory: {
    id: "ponto.member-history",
    description: "Botão da ficha do colaborador (últimos meses de jornada, folgas e extras) no cartão da aba Equipe do Ponto",
  },
  timeClockAdmissionDate: {
    id: "ponto.admission-date",
    description: "Campos \"Data de admissão\" e \"Férias em dia até\" na configuração do colaborador do Ponto",
  },
  timeClockMarkVacation: {
    id: "ponto.mark-vacation",
    description: "Botão \"Marcar férias\" da aba Escala do Ponto",
  },
  timeClockLaborRisks: {
    id: "ponto.labor-risks",
    description: "Quadro \"Riscos trabalhistas\" no topo do Relatório do Ponto: férias vencidas, folgas não dadas e jornada extrapolada",
  },
  webhooksAddEndpoint: {
    id: "webhooks.add-endpoint",
    description: "Botão \"Adicionar destino\" do App Webhooks, que cadastra uma URL (n8n, Make) para receber os eventos da empresa",
  },
  webhooksEndpointUrl: {
    id: "webhooks.endpoint-url",
    description: "Campo \"URL do destino\" no cadastro de destino do App Webhooks",
  },
  webhooksEvents: {
    id: "webhooks.events",
    description: "Lista de eventos (lead criado, mudou de etapa, formulário respondido...) no cadastro de destino do App Webhooks",
  },
  webhooksSendTest: {
    id: "webhooks.send-test",
    description: "Botão \"Enviar evento de teste\" na tela de um destino do App Webhooks",
  },
} as const;

export type GuideAnchorKey = keyof typeof GUIDE_ANCHORS;

export function guideSelector(anchorKey: GuideAnchorKey): string {
  return `[data-guide="${GUIDE_ANCHORS[anchorKey].id}"]`;
}
