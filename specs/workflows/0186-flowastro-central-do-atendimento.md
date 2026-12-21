---
id: 0186
titulo: FlowAstro como central do atendimento (fase 1)
dominio: workflows
status: em-revisao
autor: João Gabriel
criada: 2026-12-21
atualizada: 2026-12-21
branch: feature/flowastro-central-atendimento-20261221
pr:
peso: leve
---

# 0186 — FlowAstro como central do atendimento (fase 1)

## 1. Contexto

Tudo que fala com o cliente no WhatsApp está espalhado:

- **FlowAstro** (fluxos): só aparece no painel de Apps, sem item no menu lateral.
- **Campanhas**: app próprio, com os modelos da Meta dentro.
- **IA, interações e consultores**: abas das Configurações de cada tracking. A aba "Fluxo de atendimento" mostra a IA.
- **Retorno do lead** (follow-up): só no lead e no chat.
- **Números**: aba "Integrações" das Configurações do tracking.

O cliente não sabe onde configurar nem o que está ligado. O pedido do produto é um lugar só, com a cara das telas que já existem. O layout aprovado foi a opção A do mock, com abas no topo. Depois de ver as duas fileiras de abas na tela (FlowAstro e Campanhas), o produto pediu um menu lateral agrupado, como as Configurações da Meta.

## 2. Objetivo

O FlowAstro vira a central do atendimento: Resumo, Fluxos, Atendimento, Campanhas, Lembretes e Números, num lugar só, reaproveitando as telas existentes e sem mudar como os envios funcionam.

## 3. Escopo

**Entra**

- RF-1. Casca do FlowAstro: faixa de números no topo (conversas nos fluxos hoje, fluxos ligados, números conectados, pedem atenção) e menu lateral à esquerda, com grupos que abrem e fecham: Resumo; Atendimento (Fluxos, IA do atendimento, Cliente sem resposta, Consultores); Campanhas (Como funciona?, Disparos, Modelos do WhatsApp, Modelos de e-mail, Contatos, Analytics); Lembretes (Retornos do lead); Configurações (Números). Cada item mostra o total ou o alerta dele. No celular, o menu vira uma linha rolável com as áreas principais. Vale para todas as telas do FlowAstro, menos o editor de fluxo.
- RF-2. **Resumo** (`/flowastro`): "Pede atenção" (número desconectado, campanha com falha nos últimos 7 dias, retorno do lead com erro) com o botão que resolve, e "Seus números" com o que está ligado em cada um.
- RF-3. **Fluxos** (`/flowastro/fluxos`): a lista atual do FlowAstro, sem mudança. O "Voltar" do editor leva para cá.
- RF-4. **Atendimento** (`/flowastro/atendimento`): escolhe o número (tracking com WhatsApp) e mostra as telas que já existem nas Configurações do tracking: IA do atendimento, Interações e Consultores. Cada uma é um item do menu lateral (`?secao=ia|interacoes|consultores`), sem abas na página.
- RF-5. **Campanhas** (`/flowastro/campanhas`): as telas de Campanhas abrem dentro do FlowAstro, com as seções de Campanhas como itens do grupo Campanhas no menu lateral (o menu de seções que ficava no topo da página saiu). Na aba Campanhas, a faixa de cima mostra os números de Campanhas (disponível hoje, gasto do mês, relatório). O endereço antigo `/campanhas/...` redireciona para o novo, com o mesmo caminho e os mesmos parâmetros.
- RF-6. **Lembretes** (`/flowastro/lembretes`): os retornos do lead programados (próximos envios e os que falharam), com link para o lead; e o atalho para os fluxos de aniversário.
- RF-7. **Números** (`/flowastro/numeros`): os números da empresa, com funil, tipo (oficial ou não) e estado. "Reconectar" e "Conectar número" levam à aba Integrações do tracking.
- RF-8. Menu lateral: item **FlowAstro** visível por padrão. Campanhas sai do padrão (quem já ligou o item continua vendo).

**Não entra (próximas fases)**

- Tirar IA, Interações, Consultores e Integrações das Configurações do tracking (fase 2, depois que a equipe se acostumar). Até lá, os dois caminhos levam à mesma tela, sem duplicar código.
- Lembretes personalizados ("quando X, mande Y") e as mensagens ao cliente da agenda (spec 0185, PR #598) na aba Lembretes (fase 2).
- Cobrança vencida e lembretes do chat (internos da equipe) na aba Lembretes.

## 4. Decisões

- D-1. **Sem tabela nova e sem função nova no Inngest.** O Resumo é uma consulta de leitura (`attendanceFlow.hubOverview`), com escopo pela organização.
- D-2. **Telas reaproveitadas, não copiadas.** A aba Atendimento importa os componentes das Configurações do tracking com o `trackingId` do número escolhido; as permissões continuam as deles.
- D-3. **Campanhas mora em `/flowastro/campanhas`**. Os links do código apontam para o endereço novo; `/campanhas/[[...path]]` só redireciona, para não quebrar notificações já gravadas, e-mails e favoritos. O redirecionamento é uma página, não um `redirects()` do `next.config`, porque `/campanhas/meta-tech-provider.png` é um arquivo público.
- D-4. Cada parte confere a própria permissão: a central e o editor pedem `flowastro`; a aba Campanhas pede `campanhas`. Quem só pode ver Campanhas entra em `/flowastro/campanhas` e vê só essa aba. A aba Campanhas some para quem não pode ver Campanhas.

## 5. Critérios de aceite

- CA-1. `/flowastro` mostra o Resumo; `/flowastro/fluxos` mostra a lista de fluxos de antes; o editor abre em `/flowastro/<id>` sem o menu lateral.
- CA-2. Um número desconectado aparece em "Pede atenção" com "Reconectar".
- CA-3. Na aba Atendimento, trocar o número troca as configurações mostradas, e salvar grava no tracking daquele número.
- CA-4. A aba Lembretes lista só retornos do lead da organização ativa.
- CA-5. Usuário sem permissão de Campanhas não vê a aba Campanhas.
- CA-6. O menu lateral mostra "FlowAstro" para quem não personalizou o menu.
- CA-7. `/campanhas/<id>?lista=1` redireciona para `/flowastro/campanhas/<id>?lista=1`, e `/campanhas/meta-tech-provider.png` continua sendo a imagem.

## 9. Changelog

| Data | Autor | Mudança |
| --- | --- | --- |
| 2026-12-21 | João Gabriel | Criação (fase 1, layout aprovado: opção A). |
| 2026-12-21 | João Gabriel | Campanhas passa a abrir dentro do FlowAstro (`/flowastro/campanhas`), com redirecionamento do endereço antigo (RF-5, D-3, D-4, CA-7). |
| 2026-12-21 | João Gabriel | As abas do FlowAstro e o menu de seções das Campanhas viram um menu lateral agrupado (RF-1, RF-4, RF-5). |
