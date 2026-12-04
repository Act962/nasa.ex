---
id: 0161
titulo: Forge — Ordens de serviço em destaque e orçamento com custo e margem (etapa 1)
dominio: forge
status: aprovada
autor: Weydson
criada: 2026-12-04
atualizada: 2026-12-04
branch: feature/W-ponto-marcacao-adicional-20261203
pr:
peso: completa
---

# 0161 — Forge: Ordens de serviço em destaque e orçamento com custo e margem (etapa 1)

## 1. Contexto

Cliente EM ENG (Eliomar "Leo" Marinho, engenharia industrial). A equipe dele trabalha dentro da AMBEV e os orçamentos são **por demanda**. Hoje ele usa uma planilha com o custo dos insumos (tubo metalon, chapa galvanizada, bastão de solda...), das peças e da mão de obra. Antes de mandar o orçamento, ele confere o custo e ajusta a margem na mão, para mais ou para menos, conforme cada situação.

O pedido original era renomear o Forge para "O.S." e montar estoque, compras e cotações dentro do Órbita. Isso foi discutido e ajustado (decisões em D-1 a D-3):

- O **Forge mantém o nome**: ele atende todos os clientes (propostas e contratos). As **Ordens de serviço ganham destaque** dentro dele, para as empresas que trabalham com serviço técnico.
- **Estoque, compras e cotações ficam no NERP**, que já é o ERP de estoque e já conversa com o Órbita.
- O trabalho é dividido em 3 etapas. **Esta spec é a etapa 1**: orçamento com custo e margem. A etapa 2 é a O.S. (abertura, execução e consumo de materiais) e a etapa 3 é a baixa no estoque do NERP.

Hoje o Forge já tem:

- **Produtos** (`ForgeProduct`): nome, código, unidade e **preço de venda** (`value`). Não guarda custo.
- **Proposta** (`ForgeProposal` + `ForgeProposalProduct`): quantidade e preço unitário por item. Quando é paga ou fechada, vira conta a receber no Financeiro (integração que já existe).
- **Simulador** (`ForgeSimulation` + `ForgePriceItem`): **ferramenta interna da Órbita**, só para admin do sistema, feita para precificar software (tokens de IA, WhatsApp) e licitações. Não serve como base para o cliente (D-2).
- **Formulários prontos** "Abertura de O.S." e "Controle de consumo de materiais", em `src/features/form/lib/starter-templates.ts`. Eles continuam como porta de entrada e passam a alimentar a O.S. na etapa 2.

## 2. Objetivo

A empresa cadastra o custo dos seus insumos, peças e mão de obra e monta o orçamento vendo o custo e a margem de cada linha, de cada tipo e do total. Ajusta a margem por tipo, por item ou no geral antes de enviar, e, do próprio orçamento, envia, copia ou baixa a proposta. O cliente recebe só o valor final, nunca o custo.

### Não-objetivos

- Registro de O.S. (abertura, execução, fotos, assinatura, consumo de materiais): **etapa 2**, que virou a spec [0162](0162-forge-aprovado-gera-os-no-workspace.md): a O.S. é a tarefa do Workspace gerada pelo "Aprovado".
- Estoque, inventário, compras, cotações, correções e transferências: ficam no **NERP** (etapa 3, integração).
- Renomear o Forge ou o app.
- Mexer no Simulador interno da Órbita (`ForgeSimulation`), que continua só para admin do sistema.
- Composição de preço com encargos, BDI ou impostos por linha. A margem é um percentual simples sobre o custo; o imposto embutido continua na precificação da aba Contábil (spec 0051).
- Histórico de variação de custo do insumo. O custo do item na proposta é uma foto do momento (D-4), o que basta nesta etapa.

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | Ajuste da empresa no Forge: **"Trabalho com ordens de serviço"**. Ligado, aparece a aba **"O.S. e Orçamentos"** como **primeira aba** do Forge e primeiro item do menu de baixo no celular. Desligado (padrão), o Forge fica exatamente como hoje. |
| RF-2 | O produto do Forge ganha **tipo** (Serviço, Material, Peça, Mão de obra), **custo** (R$ por unidade) e **margem padrão** (%). O preço de venda continua editável; quando há custo e margem, o preço sugerido é `custo × (1 + margem)`, e o usuário pode trocar por outro valor. |
| RF-3 | Unidades usadas no serviço técnico: un, m, m², kg, h, barra, chapa, peça, litro, diária, além de texto livre (o campo `unit` já é texto). |
| RF-4 | **Importar catálogo da planilha** (CSV ou colar da planilha): nome, código, tipo, unidade, custo, margem e preço. Prévia antes de gravar, mostrando o que é novo, o que atualiza (mesmo código) e o que tem erro. |
| RF-5 | A aba "O.S. e Orçamentos" lista os orçamentos (propostas) com **custo total, preço total e margem em %**, em **blocos ou em planilha**, que dá para alternar. A planilha é editável nas colunas quantidade, custo, margem e preço. |
| RF-6 | No editor da proposta, cada item mostra **custo unitário, margem % e preço unitário**. Mexer na margem recalcula o preço; mexer no preço recalcula a margem. O rodapé mostra, **separado por tipo** (Mão de obra, Material, Peça, Serviço) e no total: custo, preço, lucro em R$ e margem %. |
| RF-7 | **Ajuste geral de margem**: um campo "+/- % em todos os itens", que aplica o percentual sobre o preço de cada linha e pode ser desfeito antes de salvar. |
| RF-8 | Item avulso (que não está no catálogo) aceita custo e preço digitados na hora, sem obrigar cadastro. |
| RF-9 | O custo de cada item é gravado na proposta no momento em que o item entra (`unitCost`). Mudar o custo no catálogo depois **não altera** propostas já feitas. Há um botão "Atualizar custos pelo catálogo" para o rascunho. |
| RF-10 | **O custo nunca sai para o cliente**: a página pública da proposta, o PDF, o link de pagamento, o contrato e as ferramentas do Astro e do MCP externo voltadas ao cliente não recebem custo nem margem. |
| RF-11 | Custo e margem só aparecem para quem tem **"Editar"** no Forge. Quem só tem "Ver" enxerga os preços, como hoje. |
| RF-13 | **Margem padrão por tipo**, nos ajustes do Forge: um percentual para Mão de obra, Material, Peça e Serviço. Ordem de prioridade ao entrar um item: margem **digitada na linha** > margem padrão **do produto** > margem padrão **do tipo** > 0%. Trocar a margem do tipo não altera orçamentos já feitos; o rascunho tem "Aplicar margens padrão" para recalcular. |
| RF-14 | **O que o cliente vê**, escolhido por orçamento: **"Só o valor final"** (o cliente vê a descrição do serviço e o valor total) ou **"Itens com preço final"** (vê cada item com o preço de venda). Orçamento criado em "O.S. e Orçamentos" nasce com "Só o valor final"; propostas antigas e as criadas fora dessa aba continuam mostrando os itens, como hoje. Em nenhum dos dois o cliente vê custo ou margem. |
| RF-15 | Ações no próprio orçamento, lado a lado: **"Enviar proposta ao cliente"**, **"Copiar proposta"** (link público) e **"Baixar proposta"** (PDF da página pública). "Enviar" manda o link pela conversa de WhatsApp do lead no Chat do Órbita quando o número está conectado e a conversa existe; senão, abre o WhatsApp com a mensagem e o link prontos. Enviar ou copiar muda o status de Rascunho para Enviada. |
| RF-12 | Os formulários prontos "Abertura de O.S." e "Controle de consumo de materiais" ganham, na aba "O.S. e Orçamentos", um atalho "Abrir pelo formulário". Nesta etapa é só o link para o formulário; a criação automática da O.S. é a etapa 2. |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | **Nenhuma tabela nova**: colunas novas em `ForgeProduct`, `ForgeProposalProduct` e `ForgeSettings` (D-1). |
| RNF-2 | Importação de até 2.000 linhas em uma operação, gravada em lote (`createMany` / `updateMany` por código), sem consulta por linha. |
| RNF-3 | Lista de orçamentos paginada (`take` 50), com custo e preço somados no banco, não no navegador. |
| RNF-4 | Sem função nova no Inngest, sem env var nova e sem lib nova (o CSV é lido no navegador com o `papaparse`, se já estiver no projeto, ou com um leitor simples de `;`/`,`). |
| RNF-5 | Celular primeiro (`docs/apps-mobile-playbook.md`): em tela pequena, a planilha vira cartões por item e o editor de margem abre em gaveta de baixo. |

## 4. Critérios de aceite

- [ ] **CA-1**: Dada uma empresa com "Trabalho com ordens de serviço" desligado, quando abre o Forge, então as abas e o menu ficam iguais a hoje.
- [ ] **CA-2**: Dado o ajuste ligado, quando abre o Forge, então "O.S. e Orçamentos" é a primeira aba e o primeiro item do menu de baixo.
- [ ] **CA-3**: Dado o insumo "Tubo inox 1,5 pol" com custo R$ 300/m e margem 40%, quando entra numa proposta com 10 m, então o preço sugerido é R$ 420/m, o custo da linha R$ 3.000, o preço R$ 4.200 e a margem da linha 40%.
- [ ] **CA-4**: Dada essa linha, quando o usuário digita o preço R$ 390/m, então a margem mostrada passa a 30%; quando digita margem 50%, o preço passa a R$ 450/m.
- [ ] **CA-5**: Dada uma proposta com custo R$ 10.000 e preço R$ 14.000, quando aplica o ajuste geral de −5%, então o preço vai a R$ 13.300 e a margem geral a 33%.
- [ ] **CA-6**: Dada uma proposta salva com custo R$ 300/m, quando o custo do catálogo muda para R$ 320/m, então a proposta continua com R$ 300/m até alguém clicar em "Atualizar custos pelo catálogo".
- [ ] **CA-7**: Dada uma proposta com custo, quando a página pública, o PDF ou a rota pública (`proposals.getPublic`) é consultada, então a resposta **não contém** `unitCost`, `costValue` nem margem (conferido no corpo da resposta, não só na tela).
- [ ] **CA-8**: Dado um usuário com "Ver" e sem "Editar" no Forge, quando abre a proposta ou lista os produtos, então a resposta da rota não traz custo nem margem.
- [ ] **CA-9**: Dada uma planilha com 3 linhas novas, 2 com código já existente e 1 sem preço nem custo, quando importa, então a prévia mostra 3 novas, 2 atualizações e 1 erro, e só grava depois de confirmar.
- [ ] **CA-11**: Dada a margem padrão de Material em 30% e um produto de material sem margem própria, quando entra no orçamento, então a linha nasce com 30%; se o produto tem margem própria de 45%, nasce com 45%; se o usuário digita 20% na linha, vale 20%.
- [ ] **CA-12**: Dado um orçamento com 2 linhas de mão de obra (custo R$ 1.000, preço R$ 1.500) e 1 de material (custo R$ 3.000, preço R$ 3.900), então o rodapé mostra Mão de obra: lucro R$ 500 e margem 50%; Material: lucro R$ 900 e margem 30%; Total: custo R$ 4.000, preço R$ 5.400 e margem 35%.
- [ ] **CA-13**: Dado um orçamento em "Só o valor final", quando a rota pública é consultada, então a resposta traz a descrição e o total, **sem** a lista de itens com preço unitário; em "Itens com preço final", traz os itens com preço de venda e sem custo.
- [ ] **CA-14**: Dada uma proposta criada antes desta mudança, quando o cliente abre o link, então vê os itens como hoje (`showItemPricesToClient` = verdadeiro).
- [ ] **CA-15**: Dado um orçamento em rascunho, quando o usuário clica em "Copiar proposta" ou "Enviar proposta ao cliente", então o status passa a Enviada; "Baixar proposta" abre o PDF e não muda o status.
- [ ] **CA-10**: Dada uma proposta paga, quando vira conta a receber no Financeiro, então o valor é o preço de venda, como hoje (nada muda na integração).

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | Produto antigo, sem custo (todos os que existem hoje) | Custo vazio: a linha mostra "sem custo", a margem fica "—" e o total de custo avisa "X itens sem custo". Nada quebra. |
| CB-2 | Custo zero | Margem "—" (não divide por zero); o preço vale como digitado. |
| CB-3 | Preço abaixo do custo | Margem negativa em vermelho; salva normalmente, com aviso "vendendo abaixo do custo". |
| CB-4 | Proposta criada antes desta mudança | `unitCost` nulo em todos os itens; a tela trata como CB-1. |
| CB-5 | Desconto da proposta (já existe, em % ou fixo) | A margem geral é calculada sobre o preço **depois** do desconto. |
| CB-6 | Importação com o mesmo código repetido na planilha | Vale a última linha; a prévia avisa a repetição. |
| CB-7 | Importação com custo em "1.234,56" ou "1234.56" | Aceita os dois formatos; texto que não é número vira erro daquela linha. |
| CB-8 | Ajuste "O.S." desligado depois de usado | Só some o destaque; os custos e as margens continuam gravados e visíveis no editor para quem tem "Editar". |
| CB-9 | Proposta duplicada ou usada como modelo | Leva o `unitCost` junto. |
| CB-11 | "Enviar" com lead sem telefone | O botão avisa "Lead sem telefone" e oferece "Copiar proposta". |
| CB-12 | "Enviar" com WhatsApp desconectado ou fora da janela de 24 h do número oficial | Não tenta mandar pelo Chat: abre o WhatsApp do usuário com a mensagem pronta (regra da Meta: fora da janela só sai template aprovado). |
| CB-13 | Orçamento trocado de "Itens" para "Só o valor final" depois de enviado | O link é o mesmo; o cliente passa a ver só o total da próxima vez que abrir. |
| CB-10 | Usuário de outra empresa passando o id de um produto ou de uma proposta | Recusado; toda consulta filtra por `organizationId`. |

## 6. Decisões de design

### D-1: Colunas em models que já existem, nenhuma tabela nova

- **Escolha**: `ForgeProduct.kind` (enum `ForgeProductKind`: SERVICE, MATERIAL, PART, LABOR; padrão SERVICE), `ForgeProduct.costValue Decimal(15,2)?`, `ForgeProduct.defaultMarginBps Int?`, `ForgeProposalProduct.unitCost Decimal(15,2)?`, `ForgeProposal.showItemPricesToClient Boolean @default(true)`, `ForgeSettings.isServiceOrdersEnabled Boolean @default(false)` e a margem padrão por tipo em 4 colunas tipadas de `ForgeSettings` (`laborMarginBps`, `materialMarginBps`, `partMarginBps`, `serviceMarginBps`, todas `Int @default(0)`).
- **Por que 4 colunas e não `Json`**: a margem por tipo entra em cálculo; colunas tipadas são validadas pelo banco. Os tipos são fixos (enum), então não há chave livre.
- **Por quê**: o insumo do Leo é um produto do catálogo com custo; o orçamento é a proposta que já existe e já integra com o Financeiro. Uma tabela de "orçamento" separada duplicaria a proposta.
- **Descartado**: tabela `ServiceQuote` própria (duplica a proposta e a integração com o Financeiro); campo `Json` com a composição de custo (vai ser somado e filtrado, então precisa de colunas tipadas).

### D-2: Não usar o Simulador interno

- **Escolha**: o Simulador (`ForgeSimulation`, `ForgePriceItem`) continua como ferramenta interna da Órbita, só para admin do sistema.
- **Por quê**: ele é desenhado para tokens de IA, conversas de WhatsApp e licitação, e tem campos que não fazem sentido para insumo. Abrir para clientes misturaria o preço interno da Órbita com o catálogo da empresa.

### D-3: Estoque e compras no NERP

- **Escolha**: o Órbita não guarda saldo de estoque. A etapa 3 dá baixa no estoque do NERP a partir do consumo da O.S.
- **Por quê**: dois estoques são dois saldos que nunca batem. O NERP já tem estoque, e o Órbita já lê do NERP (`src/app/router/nerp/stocks`).

### D-4: Custo como foto na proposta

- **Escolha**: `unitCost` é gravado no item da proposta, e a margem é derivada (`unitValue / unitCost − 1`), sem coluna própria.
- **Por quê**: a margem mostrada sempre bate com o preço e o custo; guardar as três daria margem para divergirem.

### D-5: Destaque por ajuste da empresa, não por `if` de cliente

- **Escolha**: `ForgeSettings.isServiceOrdersEnabled`, ligado na tela de ajustes do Forge.
- **Por quê**: o destaque serve a qualquer empresa de serviço técnico (oficina, manutenção, engenharia), não só à EM ENG; agência e varejo continuam com o Forge de hoje.

### O que reaproveita

| Peça | De onde |
| --- | --- |
| Catálogo | `ForgeProduct` (produtos do Forge) |
| Orçamento | `ForgeProposal` + `ForgeProposalProduct` |
| Proposta → conta a receber | integração Forge → Payment que já existe |
| Página e PDF do cliente | proposta pública que já existe (com a seleção de campos corrigida, RF-10) |
| Copiar link e PDF | botão "Copiar link" da lista de propostas e a impressão da página pública (`proposal-document.tsx`) |
| Enviar pelo WhatsApp | envio de mensagem do Chat (`message.create`) na conversa do lead |
| Formulários de O.S. | modelos "Abertura de O.S." e "Controle de consumo de materiais" (`starter-templates.ts`) |
| Estoque | NERP (etapa 3) |

## 7. Impacto

- [x] Schema / migration: 1 enum e 10 colunas, todas anuláveis ou com padrão; só acrescenta.
- [x] Procedures oRPC: `forge.products.*` (custo, tipo, margem e importação), `forge.proposals.*` (custo por item; `getPublic` com seleção explícita de campos), `forge.settings.update` (ajuste de O.S.).
- [ ] Realtime
- [ ] Automações (Inngest): nenhuma.
- [ ] Env vars novas: nenhuma.
- [ ] Breaking change: não. Empresas sem o ajuste não veem diferença.
- [x] Documentação: âncoras e guia do Astro para "O.S. e Orçamentos" e "Importar catálogo" (regra 21); changelog do playbook de Apps.

## 8. Plano de testes

| Critério | Tipo | Como verificar |
| --- | --- | --- |
| CA-3, CA-4, CA-5, CB-2, CB-3, CB-5 | automatizado | Função pura de custo e margem (`lib/compute-quote-margin.ts`) em `scripts/forge-quote-qa-check.ts`, com os casos nomeados pelo CA. |
| CA-7, CA-8, CB-10 | manual (curl) | Corpo da resposta da rota pública e das rotas com usuário só "Ver": procurar `unitCost`, `costValue` e `margin`. |
| CA-9, CB-6, CB-7 | automatizado + manual | Leitor da planilha como função pura; importação real com uma planilha de exemplo da EM ENG. |
| CA-1, CA-2, CA-6, CA-10 | manual | Empresa EM ENG no banco de desenvolvimento (já montada com proposta e Financeiro). |

## 9. Riscos e rollback

- **Vazamento de custo para o cliente (o mais grave)**: a rota pública hoje usa `include` nos itens da proposta e mandaria `unitCost` junto. Mitigação: seleção explícita de campos nas rotas públicas e de contrato, e CA-7 conferido no corpo da resposta.
- **Margem calculada errada**: o Leo decide preço por ela. Mitigação: função pura com os CAs e o rodapé sempre mostrando custo, preço e lucro em R$, para conferência visual.
- **Importação sobrescrevendo preço por engano**: prévia obrigatória e atualização só por código igual.
- **Rollback**: desligar o ajuste esconde o destaque. As colunas novas são anuláveis e podem ficar; se a funcionalidade sair, remover em migration separada (S9).

## 10. Segurança de dados

- Custo e margem são dado comercial sensível da empresa: só voltam nas rotas autenticadas e para quem tem "Editar" no Forge (RF-11, CA-8).
- Nenhuma rota pública, de contrato ou do cliente final expõe custo (RF-10, CA-7). Em "Só o valor final", nem o preço por item sai (CA-13).
- "Enviar proposta ao cliente" só manda para o telefone do próprio lead do orçamento, nunca para um número digitado por outra tela.

### Regras da Meta

- O envio pelo Chat só acontece dentro da janela de 24 h da última mensagem do cliente no número oficial; fora dela, o Órbita não manda texto livre e abre o WhatsApp do usuário (CB-12).
- O envio é um por clique, para um lead: não há disparo em massa nesta funcionalidade.
- Toda leitura e escrita filtra por `organizationId` (CB-10).

## 11. Perguntas respondidas

1. **Margem padrão por tipo?** Sim, padrão e manual (RF-13): tipo > produto > linha, com a linha vencendo.
2. **Mão de obra separada do material no rodapé?** Sim (RF-6, CA-12).
3. **O que o cliente vê?** Só o valor final gerado no orçamento, com opção de mostrar os itens com preço (RF-14).
4. **Ações no orçamento?** Enviar ao cliente, Copiar e Baixar, lado a lado (RF-15).

## 12. Changelog da spec

| Data | Autor | Mudança |
| --- | --- | --- |
| 2026-12-04 | Weydson (com Claude) | Criada a partir da necessidade do cliente EM ENG. Etapa 1 de 3 (orçamento com custo e margem); etapa 2 = O.S.; etapa 3 = baixa no estoque do NERP. |
| 2026-12-04 | Weydson (com Claude) | Respostas do Leo: margem padrão por tipo (RF-13), rodapé por tipo (RF-6), "Só o valor final" para o cliente (RF-14), ações Enviar, Copiar e Baixar no orçamento (RF-15). Seções de segurança e regras da Meta ampliadas. |
| 2026-12-04 | Weydson (com Claude) | Implementação da etapa 1. Ajustes: RF-8 (item avulso fora do catálogo) **não entrou**: todo item do orçamento vem do catálogo; para algo novo, cadastre ou importe antes. RF-5: a planilha editável é a grade de itens do editor (quantidade, custo, margem e preço); a lista de orçamentos em planilha é só leitura. RNF-3: custo e preço da lista são somados no servidor por página de 50, não em SQL. "Baixar proposta" abre a página pública com `?print=1`, que já dispara o "Salvar como PDF". O recibo público também respeita "Só o valor final". Conferência dos CAs de cálculo em `scripts/forge-quote-qa-check.ts`. |
