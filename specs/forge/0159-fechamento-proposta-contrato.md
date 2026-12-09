---
id: 0159
titulo: Fechar a proposta sozinha — contrato pelo modelo, recusa, tags no funil e grupo do cliente (interno)
dominio: forge
status: implementada
autor: João Gabriel (com Claude)
criada: 2026-12-03
atualizada: 2026-12-03
branch: claude/system-processes-onboard-6f55ad
pr:
peso: completa
---

# 0159 — Fechar a proposta sozinha: contrato pelo modelo, recusa e tags no funil

## 1. Contexto

A ÓRBITA HUB está montando o próprio processo comercial e de implantação dentro da plataforma: o lead chega pelo WhatsApp oficial (fluxo do FlowAstro no número TUDO EM ÓRBITA), agenda com o consultor, recebe uma proposta personalizada do Forge, assina o contrato e entra no onboarding. O WhatsApp, a agenda, o formulário e o quadro de implantação foram configurados sem código em 2026-12-03. O que ainda falta é código no Forge e no envio de template, e vale para todo cliente da plataforma que usa o Forge.

O que acontece hoje, com evidência:

1. **O contrato que o cliente assina não é o contrato da empresa.** No link público, "Aceitar e assinar" (`src/app/router/forge/accept-proposal.ts:98-142`) cria o contrato com o texto da **descrição da proposta**, não com o modelo de contrato. Em seguida leva o cliente para assinar (`accept-button.tsx:84`). A vigência sai sempre com 12 meses, seja qual for o combinado.
2. **O funil não fica sabendo do aceite, da recusa nem da assinatura.** O aceite e a assinatura só acordam fluxos que já estão esperando (`accept-proposal.ts:182-194`, `sign-contract/route.ts:84-101`). Não aplicam tag e não disparam "Lead com Tag". Como a equipe trabalha o processo inteiro por tag, a corrente quebra aqui.
3. **O cliente não tem como recusar.** A página pública não tem botão de recusa. O evento `proposal-rejected` existe só como tipo (`src/inngest/utils.ts:297`).
4. **O follow-up fora das 24h não sai.** Os 4 templates de follow-up da ÓRBITA HUB estão **aprovados na Meta**, mas a plataforma bloqueia todo template com botões (`src/app/router/integrations/list-whatsapp-templates.ts:56`).
5. **A data do contrato muda toda vez que ele é aberto.** O texto é montado na hora da visualização com a data de hoje (`contrato/[token]/page.tsx`). Um contrato assinado em 03/12 e aberto em 10/12 mostra 10/12.
6. **O grupo do WhatsApp com o cliente é criado à mão.** Depois da assinatura, alguém da equipe cria o grupo, adiciona o cliente e a equipe e manda o link. É um processo **só da ÓRBITA HUB**, não do produto. A Uazapi (API não oficial que a plataforma já usa) cria grupo (`POST /group/create`) e devolve o link de convite (`GET /group/invitelink/{groupJID}`). O número oficial não cria grupo.
7. **O passo "Requisição HTTP" dos Gatilhos existe, mas não serve para isso hoje.** Ele está escondido no menu (`node-options.ts:457`, comentado) e manda o corpo como texto fixo, sem preencher dados do lead (`http-request/executor.ts`).

## 2. Objetivo

Quando o cliente aceita, recusa ou assina pelo link do Forge, ele assina o contrato do modelo da empresa, com a duração combinada, e o lead recebe a tag configurada, sem ninguém tocar no sistema.

Na ÓRBITA HUB, a tag de contrato assinado dispara um fluxo que chama um endereço interno, e o grupo do WhatsApp com o cliente e a equipe é criado sozinho.

### Não-objetivos

- **Status novos na proposta** (`ACEITA`, `RECUSADA`). A tag é o sinal para a equipe (D-3).
- **Mexer no nó `SEND_CONTRACT` dos Gatilhos.** Com o contrato saindo pelo modelo no aceite, a automação de proposta não precisa mais mandar contrato. Ela só cobra o lead.
- **Resumo diário da agenda para o WhatsApp de um membro.** Fica para outra spec (Inngest, S11).
- **Vender por grupo de apps / liberar app por contrato.** Os preços ainda estão em rascunho.
- **Preencher o formulário de onboarding com dados do contrato.**
- **Corrigir a escrita concorrente de `signers`** na assinatura (CB-7), que já existe hoje.

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | A proposta ganha dois campos opcionais no editor: **modelo de contrato** e **duração em meses**. As configurações do Forge ganham o **modelo de contrato padrão**, usado quando a proposta não escolhe um. |
| RF-2 | No aceite, se existe modelo (o da proposta ou o padrão), o contrato nasce com o texto do modelo. Sem modelo, fica como hoje (descrição da proposta). |
| RF-3 | No aceite, a vigência é a data de início mais a duração em meses. Sem duração, 12 meses, como hoje. |
| RF-4 | Duas variáveis novas no texto do contrato: `{{proposta_itens}}` (itens da proposta com quantidade e valor) e `{{duracao_meses}}`. |
| RF-5 | No aceite, o endereço do lead vai para os dados do cliente no contrato, para `{{cliente_endereco}}` não sair vazio. |
| RF-6 | O contrato mostra a data em que foi criado, não a data em que é aberto. |
| RF-7 | A página pública da proposta ganha o botão **Recusar**, com motivo opcional. A recusa grava o motivo no histórico do lead e envia `proposal-rejected`. O status da proposta não muda, então o cliente ainda pode aceitar depois se mudar de ideia. |
| RF-8 | As configurações do Forge ganham três tags opcionais: **ao aceitar**, **ao recusar** e **ao assinar**. Quando o evento acontece numa proposta ligada a um lead, a tag é aplicada pelo caminho padrão (`addLeadTagsRecord`), e os fluxos "Lead com Tag" disparam. |
| RF-9 | Template com botões de **resposta rápida**, **telefone** ou **link fixo** passa a ser enviável. No envio, cada botão de resposta rápida vai com o próprio texto como valor de retorno, no formato do exemplo da Meta. Link com variável e "copiar código" continuam bloqueados. |
| RF-10 | O passo **Requisição HTTP** volta ao menu dos Gatilhos e passa a preencher as variáveis do lead no corpo (as mesmas do Enviar Mensagem, mais `{{lead_id}}`). |
| RF-11 | **Só ÓRBITA HUB.** Endereço interno `POST /api/internal/client-group/{segredo}`, que recebe `{ "leadId": "...", "groupName": "..." }` (`groupName` opcional) e: (1) confere o segredo; (2) carrega o lead **só da empresa do número configurado**; (3) cria o grupo pela Uazapi com o `groupName` enviado (até 100 caracteres) ou, sem ele, `<nome do lead> \| ÓRBITA HUB`, tendo como participantes o telefone do lead e os telefones da equipe; (4) pega o link de convite; (5) se o lead não entrou (privacidade do WhatsApp), manda o link para ele pelo mesmo número; (6) grava no histórico do lead "Grupo criado" com o link. |
| RF-12 | O endereço interno é idempotente: se o histórico do lead já tem "Grupo criado", devolve o mesmo link e não cria outro grupo. |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | Regra 18: tag, evento do Inngest e Pusher acontecem **depois** de gravar, sem transação aberta. Se falharem, o aceite não é desfeito. |
| RNF-2 | Modelo e tag só são lidos se forem da mesma empresa da proposta. |
| RNF-3 | Nenhuma função nem cron novo no Inngest. |
| RNF-4 | Empresa que não configurar nada continua exatamente como hoje. |
| RNF-5 | O código do grupo fica numa pasta própria (`src/features/orbita-internal/`), com nome que diz que é interno, para ser fácil de achar e de apagar (S5). Nada dele aparece na tela de clientes. |
| RNF-6 | Sem o segredo configurado, o endereço interno responde 404 para tudo (desligado por padrão). |

## 4. Critérios de aceite

- [ ] **CA-1** — Dada uma proposta com modelo e duração de 6 meses, quando o cliente aceita, então o contrato tem o texto do modelo e término 6 meses depois do início.
- [ ] **CA-2** — Dada uma proposta sem modelo numa empresa com modelo padrão, quando o cliente aceita, então o contrato usa o modelo padrão.
- [ ] **CA-3** — Numa empresa sem nada configurado, o aceite sai igual a hoje.
- [ ] **CA-4** — O contrato exibe os itens da proposta em `{{proposta_itens}}` e os meses em `{{duracao_meses}}`.
- [ ] **CA-5** — Um contrato criado em 03/12 e aberto em 10/12 mostra 03 de dezembro.
- [ ] **CA-6** — Com "tag ao aceitar" configurada, quando o cliente aceita, então o lead recebe a tag e o fluxo "Lead com Tag" dessa tag começa.
- [ ] **CA-7** — Com "tag ao assinar", o lead só recebe a tag quando **todos** os signatários tiverem assinado.
- [ ] **CA-8** — Quando o cliente toca em "Recusar", então o lead recebe a "tag ao recusar", o motivo aparece no histórico do lead e o fluxo que esperava `proposal-rejected` acorda.
- [ ] **CA-9** — O template `orbita_followup_retomada` (2 botões de resposta rápida) aparece como enviável e chega ao WhatsApp quando enviado por um fluxo.
- [ ] **CA-10** — Um template com link variável (`https://x.com/{{1}}`) continua bloqueado.
- [ ] **CA-11** — Um passo Requisição HTTP com o corpo `{"leadId":"{{lead_id}}"}` envia o id real do lead.
- [ ] **CA-12** — Dado um lead da ÓRBITA HUB com contrato assinado, quando o fluxo chama o endereço interno, então o grupo é criado com o lead e a equipe, e o link fica no histórico do lead.
- [ ] **CA-13** — Chamar o endereço duas vezes para o mesmo lead não cria um segundo grupo.
- [ ] **CA-14** — Um segredo errado, ou um lead de outra empresa, recebe 404 e nada é criado.

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | Proposta sem lead | Aceite, recusa e assinatura funcionam, sem tag e sem evento (como hoje). |
| CB-2 | A tag configurada foi apagada | Pula a tag, registra no log e não falha o aceite. |
| CB-3 | O modelo escolhido foi apagado | O campo fica vazio (`SetNull`). O aceite usa o modelo padrão e, sem padrão, segue como hoje. |
| CB-4 | Clique duplo em "Aceitar" | Devolve o mesmo contrato, pela idempotência que já existe. A tag não duplica. |
| CB-5 | Cliente recusa depois de aceitar | Recusa bloqueada com a mensagem "Proposta já aceita". |
| CB-6 | Cliente recusa e depois aceita | O aceite funciona normalmente e o lead recebe a "tag ao aceitar". Tirar a tag de recusa fica com a equipe. |
| CB-7 | Dois signatários assinam ao mesmo tempo | Já acontece hoje (pode perder uma assinatura). Não muda aqui e entra como dívida no PR. |
| CB-8 | O cliente toca no botão do template de follow-up | A resposta chega como mensagem normal do cliente. Na implementação, confirmar que o fluxo segue. |
| CB-9 | A empresa ainda não abriu as configurações do Forge | Sem tags e sem modelo padrão: comportamento de hoje. |
| CB-10 | O lead não tem telefone | O grupo não é criado e a resposta é erro, para o passo aparecer com falha no histórico do fluxo. |
| CB-11 | O número que cria grupos está desconectado | A Uazapi devolve erro e o passo falha. A equipe vê a falha no histórico do fluxo e cria o grupo à mão. |
| CB-12 | O passo HTTP é repetido pelo Inngest depois de uma falha de rede | Coberto pelo RF-12: o segundo pedido devolve o mesmo grupo. |
| CB-13 | Dois pedidos para o mesmo lead ao mesmo tempo | Pode criar dois grupos (a verificação do histórico não trava). É raro, porque a tag só é aplicada uma vez, e entra como dívida no PR. |

## 6. Decisões de design

### D-1 — Configuração em colunas, sem tabela nova

- **Escolha**: 4 colunas opcionais em `ForgeSettings` (modelo padrão e as 3 tags) e 2 em `ForgeProposal` (modelo e duração). Todas com `onDelete: SetNull`.
- **Descartado**: tabela de "regras do Forge" (abstração sem segundo uso) e campo `Json` (dado com chave estrangeira, que a S3 proíbe).

### D-2 — Tag em vez de gatilho novo

- **Escolha**: o Forge aplica uma tag, e a tag dispara os fluxos que já existem.
- **Descartado**: gatilhos novos nos Gatilhos Automáticos. Seria o dobro de código para fazer o que a tag já faz, e a tag ainda aparece no card do lead.

### D-3 — Sem status novos na proposta

- **Escolha**: aceite e recusa não criam status. O funil enxerga pela tag, e o Forge já mostra o contrato pendente ou assinado.
- **Descartado**: status `ACEITA`/`RECUSADA`. Obrigaria revisar cerca de 28 arquivos que filtram por status, por um ganho que a tag já entrega. Se um dia o relatório do Forge precisar separar "recusada", reavaliar.

### D-4 — Botão de resposta rápida enviado com o próprio texto

- **Escolha**: no envio, mandar cada botão de resposta rápida com o texto do botão como valor de retorno. É o formato do exemplo oficial da Meta, e o envio já sabe montar isso (`send-template.ts:44-55`).
- **Descartado**: enviar sem informar os botões. A documentação não garante que a Meta aceita.

### D-5 — Grupo por endereço interno + Requisição HTTP, não por passo novo do produto

- **Escolha**: o grupo é um processo só da ÓRBITA HUB, então fica fora do produto: um endereço interno com segredo, chamado pelo passo Requisição HTTP que já existe. Nenhum cliente vê "criar grupo".
- **Descartado**: um passo "Criar grupo do WhatsApp" nos Gatilhos (vira produto para todos e precisa de tela, suporte e escolha de número) e chamar a Uazapi direto do passo HTTP (o token da Uazapi ficaria salvo em texto no fluxo, e o passo não manda cabeçalho).

### D-6 — Requisição HTTP visível para todos

- **Escolha**: devolver o passo ao menu para todas as empresas. Ele já bloqueia endereço interno da rede (`isPubliclyFetchable`), e "chamar um sistema externo" é útil para qualquer cliente.
- **Descartado**: mostrar só para a ÓRBITA HUB (seria um `if` por empresa, que a S3 proíbe).

### D-7 — Segredo no endereço, não em cabeçalho

- **Escolha**: o segredo vai no caminho do endereço, como já é feito no aviso de pagamento dos bancos (`api/payment/bank-webhook/[connectionId]/[token]`). O passo HTTP não manda cabeçalho, e acrescentar cabeçalho seria mais tela para um único uso.

## 7. Impacto

- [x] Schema / migration: 6 colunas opcionais, só adiciona.
- [x] Procedures oRPC: nova `rejectProposal` pública (por token); aceite muda por dentro, sem mudar a entrada; configurações e editor da proposta ganham campos.
- [ ] Realtime
- [ ] Automações (Inngest): nada novo. Passa a sair `proposal-rejected`, que já tem quem escute.
- [x] Env vars novas (só ÓRBITA HUB; ausentes = endereço desligado):
  - `CLIENT_GROUP_SECRET`: segredo do endereço interno (32+ caracteres aleatórios).
  - `CLIENT_GROUP_TRACKING_ID`: número **não oficial** que cria os grupos. Ele também define a empresa: só leads dela são aceitos. **Número em aberto:** a ÓRBITA HUB ainda vai escolher qual (não bloqueia a implementação, porque é só configuração).
  - `CLIENT_GROUP_TEAM_PHONES`: telefones da equipe que entram em todo grupo, separados por vírgula.
- [ ] Breaking change: não.
- [x] Documentação: `docs/whatsapp-oficial-overview.md` (regra 14, por RF-9) e as 3 env vars na seção de variáveis do `CLAUDE.md`.

## 8. Plano de testes

| Critério | Tipo | Como verificar |
| --- | --- | --- |
| CA-1..CA-3 | manual | aceitar 3 propostas na ÓRBITA HUB (com modelo, só com padrão, sem nada) |
| CA-4, CA-5 | manual | abrir o contrato gerado e conferir itens, meses e data |
| CA-6..CA-8 | manual | fluxo "Lead com Tag" de teste na ÓRBITA HUB |
| CA-9, CA-10 | manual | lista de templates do número TUDO EM ÓRBITA e envio para um número de teste |
| CA-11 | manual | fluxo de teste com Requisição HTTP para um endereço que mostra o corpo recebido |
| CA-12..CA-14 | manual | lead de teste na ÓRBITA HUB com um telefone da equipe no lugar do cliente; chamar duas vezes; chamar com segredo errado |

A regra 20 do CLAUDE.md diz que não há runner de testes instalado. Por isso o plano é manual, e isso entra em "Dívida assumida" no PR.

## 9. Riscos e rollback

- **Migration**: só acrescenta colunas nulas, com rollback simples.
- **Tag que já tem fluxos ligados**: se a empresa escolher uma tag que já dispara fluxos, eles passam a rodar no aceite. É o comportamento esperado, mas a tela de configuração avisa.
- **Template com botão**: se a Meta recusar algum envio, o erro é tratado como hoje e o fluxo segue para "sem resposta". O rollback é voltar a regra de bloqueio.
- **Número não oficial criando grupos**: a Uazapi não é da Meta, e criar muitos grupos com gente que não tem o número salvo pode levar a bloqueio do número. No volume da ÓRBITA HUB (poucos clientes por semana) o risco é baixo. Use um número de operação, não o oficial. O rollback é apagar a env `CLIENT_GROUP_SECRET`.

## 10. Changelog da spec

| Data | Autor | Mudança |
| --- | --- | --- |
| 2026-12-03 | João Gabriel (com Claude) | Criada a partir do mapeamento do processo de onboarding da ÓRBITA HUB |
| 2026-12-03 | João Gabriel (com Claude) | Simplificada: sem status novos na proposta; `SEND_CONTRACT` fora; botões enviados no formato do exemplo da Meta |
| 2026-12-03 | João Gabriel (com Claude) | Acrescentado o grupo do WhatsApp do cliente, só da ÓRBITA HUB (RF-10..RF-12, D-5..D-7) |
| 2026-12-03 | João Gabriel (com Claude) | Implementação. Ajustes: (1) RF-9 vale só nos fluxos: o template ganha `flowSendable`, e as outras telas que enviam template seguem sem botões, para não mexer em 12 caminhos de envio; os botões são lidos na Meta na hora do envio, para valer também em fluxos já salvos. (2) `{{duracao_meses}}` é calculado pelo início e término do contrato, então vale para qualquer contrato, sem ler a proposta. (3) A tag não é reaplicada se o lead já a tem (evita disparar os fluxos duas vezes). (4) O botão da recusa aparece como "Não tenho interesse". |
| 2026-12-09 | João Gabriel (com Claude) | RF-11: o endereço aceita `groupName` opcional, para a automação do n8n (webhook `contract.signed`) escolher o nome do grupo; sem ele, o nome continua o de antes. |
