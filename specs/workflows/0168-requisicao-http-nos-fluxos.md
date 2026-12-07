---
id: 0168
titulo: Requisição HTTP no FlowAstro e passo HTTP mais seguro nas automações
dominio: workflows
status: implementada
autor: João Gabriel
criada: 2026-12-07
atualizada: 2026-12-07
branch: feature/flowastro-requisicao-http-20261207
pr:
peso: leve
---

# 0168 — Requisição HTTP no FlowAstro e nas automações

## 1. Contexto

Queremos usar sistemas de fora a partir do atendimento. Exemplo: um webhook do n8n recebe o resumo da conversa e faz o
que não vale a pena construir aqui, como postar em grupo pela API não oficial.

**O que já existe**

- O passo **Requisição HTTP** (`HTTP_REQUEST`) dos Gatilhos Automáticos. O motor do FlowAstro já roda esse passo, pelo
  executor clássico (`runClassicNodeInAgentMode`), mas o editor do FlowAstro não o oferece.
- O **resumo da conversa por IA** (`summarizeLeadConversation`, spec 0156). Custa 2★ e só é cobrado quando sai.
- As **variáveis do lead** (`buildLeadVariables`) e as do fluxo (`{{vars.x}}`, `createMessageFiller`).

**Problemas do passo de hoje**

- Não aceita cabeçalhos, então não dá para mandar token ao webhook.
- Qualquer falha derruba o caminho. O passo não tem saída de "falhou".
- No modo agente, a variável entra no JSON sem escape: uma aspa no nome do cliente quebra o corpo.
- A trava de endereço interno só confere o texto da URL. Um domínio que aponta para IP interno passa. A resposta fica no
  histórico, então dá para ler serviços de dentro do servidor (SSRF).
- O ky refaz GET sozinho, e o Inngest refaz o passo que lança erro. Assim, o mesmo pedido pode chegar duas vezes.
- Respostas de vários passos se sobrescrevem: todos gravam em `httpResponse`.

## 2. Requisitos

- **RF-1** O FlowAstro ganha o bloco "Requisição HTTP", na categoria "Integrações". Ele usa o mesmo `HTTP_REQUEST` e os
  mesmos dados das automações: um motor só.
- **RF-2** O passo aceita método, URL, até 10 cabeçalhos e corpo. Valem as variáveis do lead (`{{nome}}`, `{{phone}}`,
  `{{lead_id}}`...), as do fluxo (`{{vars.x}}`, `{{lead.name}}`) e `{{resumo_ia}}`.
- **RF-3** Como cada variável entra:
  - no corpo JSON, com escape de JSON;
  - na URL, codificada;
  - no cabeçalho, sem quebra de linha.
- **RF-4** Corpo JSON vai com `Content-Type: application/json`, a não ser que o usuário informe outro.
- **RF-5** A resposta fica em `{{vars.<nome>}}`, no formato `{ ok, status, data }`. O nome é escolhido no passo, e o
  padrão é `httpResponse`.
- **RF-6** No FlowAstro (e no modo agente das automações), o bloco tem duas saídas:
  - `main`, "Deu certo", para resposta 2xx;
  - `failed`, "Falhou", para erro, tempo esgotado ou status fora de 2xx.
  O fluxo segue pela saída de falha em vez de parar. Nas automações, a saída de falha não é desenhada: sem ligação, o
  caminho termina, como hoje.
- **RF-7** `{{resumo_ia}}` só é calculado quando aparece no passo. Custa 2★ e é cobrado só quando o resumo sai. Sem
  resumo, a variável fica vazia e o envio segue.

## 3. Requisitos não funcionais

- **RNF-1 (SSRF)** A URL pode ser http ou https, em qualquer porta, sem usuário e senha. Fica de fora:
  - nome local (`localhost`, `.local`, `.internal`...);
  - IP que não seja público;
  - nome cujos registros de DNS não sejam todos públicos.
  A conexão usa o IP já conferido (`pinnedLookup`). Redirecionamento não é seguido: 3xx volta como resposta.
- **RNF-2** Limites:
  - 10 s por pedido;
  - corpo enviado até 100 KB;
  - resposta guardada até 64 KB (o resto é cortado e marcado com `truncated`).
- **RNF-3** Nenhuma nova tentativa automática. O executor clássico lança `NonRetriableError`, então o n8n não recebe o
  mesmo POST duas vezes.
- **RNF-4** Sem tabela nova, sem função nova no Inngest e sem flag.

## 4. Decisões

- **D-1 Cabeçalho em texto no passo.** O token fica visível para quem edita o fluxo. Um cofre de segredos por empresa
  seria uma tabela nova e não se justifica agora. **Dívida assumida:** se aparecer chave sensível de terceiros, criar o
  cofre (cifrado, como `AiSettings.aiApiKey`) e trocar o valor do cabeçalho por uma referência.
- **D-2 http continua aceito.** O passo antigo aceitava, e n8n em porta própria é comum. A proteção está no IP conferido,
  não no esquema.
- **D-3 A saída de falha fica só no FlowAstro.** O motor clássico das automações não tem saídas por resultado. Desenhar
  essa saída lá exigiria mudar o motor clássico, o que fica fora desta spec.

## 5. Critérios de aceite

- **CA-1** Um POST com corpo JSON e `{{nome}}` igual a `Ana "Lu"` chega ao webhook com JSON válido.
- **CA-2** URL que resolve para 127.0.0.1, 10.x ou 169.254.169.254 é recusada antes de conectar, e o bloco sai por
  "Falhou".
- **CA-3** Resposta 500 do webhook leva o FlowAstro pela saída "Falhou", e `{{vars.<nome>}}.status` vale 500.
- **CA-4** O cabeçalho `Authorization` configurado chega ao webhook.
- **CA-5** Sem `{{resumo_ia}}` no passo, nenhum resumo é gerado nem cobrado.

## Changelog

- 2026-12-07: criada e implementada.
