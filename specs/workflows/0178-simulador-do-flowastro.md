# 0178 — Simulador de celular no editor do FlowAstro

- **Status**: implementada
- **Peso**: leve
- **Domínio**: workflows / attendance-flows
- **Relacionadas**: 0139 (FlowAstro), 0090 F (espera do clique), 0168 (Requisição HTTP)

## Problema

Hoje, para testar um fluxo de atendimento, a equipe liga o fluxo, pega um celular e conversa com o número no WhatsApp. É lento, prende o número de teste e não dá para repetir o mesmo caminho várias vezes. Fluxo com erro chega aos clientes porque testar custa caro.

## Solução

Botão **Testar** no editor abre, à direita, um celular com a cara do WhatsApp. A pessoa conversa com o fluxo como cliente: recebe as mensagens, toca nos botões, escolhe item de lista, responde perguntas e manda "foto". O fluxo roda no **mesmo motor da produção** (`runWorkflow`), com um modo de simulação.

## Requisitos

- **RF-1** Botão "Testar" no topo do editor; o painel do celular abre à direita e fecha sem perder o desenho.
- **RF-2** Cliente fictício ("Cliente teste", nome editável antes de começar). **Nada** vai para o WhatsApp, o funil, o banco de leads ou sistemas de fora.
- **RF-3** A primeira mensagem digitada inicia o fluxo pelo Bloco inicial, qualquer que seja a regra de entrada (palavra-chave, boas-vindas).
- **RF-4** Enviar mensagem mostra texto, cabeçalho, rodapé, botões, lista, botão de link, imagem, vídeo, áudio e documento como no WhatsApp. Template mostra o texto aprovado com as variáveis preenchidas; menu salvo da aba Botões mostra as opções dele.
- **RF-5** Botões e lista esperam o toque e seguem pela saída do botão; digitar em vez de tocar segue por "não tocou", como na produção.
- **RF-6** Pergunta valida a resposta (e-mail, número, data, foto) com as mesmas regras e tentativas da produção; a resposta vai para o cliente fictício e para as variáveis.
- **RF-7** Condição, Randomizador, variáveis (`{{primeiro_nome}}`, `{{vars.x}}`) e Atraso usam a lógica da produção. Etiqueta, coluna e responsável valem para o cliente fictício, então a Condição enxerga o que o fluxo fez.
- **RF-8** O que mexe fora da conversa aparece no celular como aviso ("Adicionaria a etiqueta Quente", "Chamaria POST https://..."), sem executar: Etiqueta, Mover coluna, Finalizar, Distribuição, Avisar a equipe, Requisição HTTP, Acionar automação.
- **RF-9** O Agente de IA responde de verdade no teste: mesma IA do funil (ou o assistente próprio do bloco), mesmas instruções, dados a coletar e saídas, com a conversa do celular como histórico. Vê o mesmo catálogo do funil (etiquetas, menus salvos, agendas, formulários) e tem as mesmas ferramentas: consultar horário livre roda de verdade, etiqueta aplicada vale para o cliente fictício, menu salvo aparece no celular e o resto (marcar horário, mandar documento etc.) vira aviso. Cobra Stars como uma resposta da IA, só depois que ela responde. Os blocos da promoção não consultam a campanha: o celular explica e a pessoa escolhe o resultado.
- **RF-10** Esperas: "Pular espera" no Atraso e "Simular sem resposta" quando o bloco espera o cliente (vai pela saída de prazo, ou encerra se o bloco não tem prazo).
- **RF-11** "Reiniciar" começa a conversa de novo.
- **RF-12** "Pedir aceite" e "Preencher formulário pela conversa" rodam com a mesma lógica da produção (perguntas, validação, resumo, correção); o aceite e a ficha viram aviso, sem gravar.
- **RF-13** Conexão de fluxo leva o teste para o fluxo de destino, com as variáveis do anterior, e a conversa continua nele, com as mesmas recusas da produção (fluxo desligado, sem Início, mais de 5 conexões seguidas).

## Não requisitos

- Executar a Requisição HTTP de verdade (decisão do dev: nada de fora no teste).
- Executar de verdade o que a IA faria fora da conversa (marcar horário, mandar documento, pedido do catálogo).

## Decisões

- **D-1 Motor real, executores de simulação.** `runWorkflow` ganha `simulate`: não grava execução, não trava lead e, ao contrário do `dryRun`, **para nas esperas** e devolve o estado. A travessia do grafo, saídas, botões, prazos e condições são os da produção. Só os executores que enviam ou mexem fora da conversa são trocados por versões de simulação (`server/simulator/`).
- **D-2 Sem estado no servidor.** O estado da conversa (fila e contexto) vai e volta com o navegador a cada mensagem. Funciona com várias instâncias e sem tabela. Adulterar o estado só muda o próprio teste: o servidor confere o acesso ao fluxo a cada chamada e só lê nomes de etiqueta e coluna da empresa.
- **D-3 Sem tabela, sem função Inngest, sem flag.** Cada mensagem do teste é uma chamada oRPC curta.
- **D-4 Usa o desenho salvo.** O editor salva sozinho; o painel avisa quando há alteração ainda não salva.
- **D-5 Passos de conversa por porta.** "Pedir aceite" e "Preencher formulário" recebem de fora quem envia e onde grava (`ConversationStepPort`): a produção grava no lead, o teste guarda as respostas no estado do passo. A lógica não é copiada.
- **D-6 Ferramentas da IA com a mesma descrição.** O teste monta as ferramentas reais do funil e troca só o que elas fazem; assim a IA decide igual à produção. O catálogo do funil (etiquetas, menus, agendas, formulários) é carregado pelas mesmas funções da IA de produção (`context.ts`).

## Critérios de aceite

- **CA-1** Fluxo com mensagem de botões: tocar no botão segue pela saída do botão; digitar segue por "não tocou".
- **CA-2** Pergunta de e-mail: resposta inválida recebe a mensagem de erro; a válida segue por "respondeu" e preenche `{{vars.x}}`.
- **CA-3** Etiqueta seguida de Condição "tem a etiqueta" sai por "corresponde".
- **CA-4** Nenhuma linha nova em `WorkflowRun`, `Message` ou `Lead` depois de um teste.
- **CA-5** Atraso mostra "Esperaria N" e segue com "Pular espera".
- **CA-7** Template mostra o texto com as variáveis; menu salvo mostra as opções.
- **CA-8** Pedir aceite e formulário pela conversa perguntam, validam e seguem pela saída certa, sem gravar resposta de formulário.
- **CA-9** Conexão de fluxo continua a conversa no fluxo de destino.
- **CA-10** Etiqueta aplicada pela IA no teste aparece no cliente fictício e não em lead real.
- **CA-6** Agente de IA responde no celular com a IA configurada, lembra do que o cliente já disse no teste e segue pela saída que a IA escolher.

## Changelog

- 2026-12-10: criada.
- 2026-12-10: Agente de IA passa a rodar de verdade no teste (RF-9, CA-6), a pedido do time.
- 2026-12-10: template com texto, menu salvo, Pedir aceite, formulário pela conversa, Conexão de fluxo e ferramentas da IA passam a rodar no teste (RF-4, RF-9, RF-12, RF-13).
