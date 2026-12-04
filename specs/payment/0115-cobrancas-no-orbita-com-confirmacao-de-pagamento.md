---
id: 0115
titulo: Cobranças dentro do ÓRBITA, com confirmação do pagamento por várias fontes
dominio: payment
status: em-revisao
autor: João Gabriel
criada: 2026-10-22
atualizada: 2026-10-22
branch: # definir no /start (ex.: feature/payment-cobrancas-20261022)
pr:
peso: completa
---

# 0115 — Cobranças dentro do ÓRBITA, com confirmação do pagamento por várias fontes

## 1. Contexto

Hoje cobramos nossos próprios clientes fora da plataforma: o PIX ou o boleto sai
do banco, o aviso é mandado à mão no WhatsApp e a baixa no financeiro é digitada
depois. Atrasos passam despercebidos e quem já pagou às vezes recebe cobrança. A
mesma dor aparece em outras empresas que vendem serviço recorrente pelo ÓRBITA.

A cobrança deve **morar no ÓRBITA**: criar, mandar, acompanhar e saber se foi
paga, tudo aqui. Um gateway (Asaas) entra só como **uma das formas de confirmar**
que o dinheiro chegou, não como lugar onde a cobrança é criada. Empresa sem
gateway nenhum usa o mesmo fluxo e confirma pelo extrato, pelo comprovante ou à
mão — e, em qualquer caso, os avisos param assim que a conta é dada como paga.

O que já existe e será reaproveitado:

| Já existe | Onde |
| --- | --- |
| Conta a receber com status, parcelas e vínculo com lead/funil | `PaymentEntry` |
| Lead ganho vira conta a receber | spec 0074 |
| Régua de cobrança por e-mail/WhatsApp, agendada por evento, que **já pula conta paga** antes de enviar | `dunning/schedule.ts`, `inngest/functions/payment/dunning-fire.ts` |
| Marcação diária de vencidos | `crons/mark-overdue-receivables.ts` |
| PIX "copia e cola" gerado **sem gateway**, com a chave da empresa | `form-records/lib/pix-br-code.ts` (fichas, spec 0075) |
| Conciliação: movimentos do banco (OFX, PDF, e-mail) casados com contas a receber, com sugestão e idempotência por `externalId` | `PaymentBankTransaction`, `statements/suggest-matches.ts`, `reconcile-transaction.ts` (specs 0013, 0016, 0018) |
| Leitura de comprovante por IA | `PaymentBankTransaction.reviewResult`; preset `comprovante-pagamento` |
| Asaas por empresa com chave cifrada e webhook com token | Catálogo online: `NerpCatalogIntegration`, `api/integrations/nerp/asaas-webhook/[orgId]` |
| Gatilho "Pagamento recebido" | evento `agent-workflow/payment-received` |
| WhatsApp da empresa com template da Meta fora da janela de 24h | `accounting/server/alerts/send-compliance-whatsapp.ts` |

O que falta:

1. A conta a receber não tem um link para o cliente pagar nem um PIX próprio.
2. Não existe um caminho único de "pagamento confirmado": a baixa manual, a conciliação e o webhook do Catálogo fazem cada um a sua.
3. O webhook do Asaas só entende pedido do Catálogo; um PIX recebido na conta Asaas não chega ao financeiro.
4. Nada gera a cobrança do mês seguinte (o campo "recorrente" é só um rótulo).
5. A régua não manda link nem PIX, ignora o telefone do lead, manda WhatsApp só por uazapi e não tem limite de frequência.
6. Não há gatilho "cobrança vencida".

**Verificado na documentação do Asaas** (2026-10-22): PIX recebido pela chave da
conta ou por QR Code estático gera automaticamente uma cobrança no Asaas e o
evento `PAYMENT_RECEIVED`. É isso que permite confirmar um PIX que o ÓRBITA
gerou, sem criar a cobrança lá antes. **Não verificado**: se o webhook devolve o
identificador (`txid`) que colocamos no PIX — ver P-1.

## 2. Objetivo

A empresa cria e acompanha cobranças no ÓRBITA, o cliente paga por um PIX gerado
aqui, e a conta a receber é dada como paga por qualquer fonte de confirmação
(Asaas, extrato, comprovante conferido ou manual), parando a régua na hora.

### Dois modos, o mesmo fluxo

A integração com o banco é **opcional**. A cobrança, a página, a régua, a janela
de avisos e os gatilhos são iguais nos dois modos; muda só **quem confirma** o
pagamento.

| | Sem integração (padrão) | Com integração bancária (opcional) |
| --- | --- | --- |
| Onde a cobrança é criada e acompanhada | ÓRBITA | ÓRBITA |
| Como o cliente paga | PIX gerado no ÓRBITA com a chave da empresa | O mesmo PIX, caindo na conta conectada |
| Quem confirma o pagamento | Pessoa: baixa manual, extrato importado ou comprovante conferido | O banco, sozinho, pelo webhook (RF-8) |
| Quando os avisos param | Na baixa, ou na hora em que chega um comprovante (pausa) | Segundos depois do pagamento |
| Pagamento que não casa com nenhuma conta | — | Fica "a identificar" para um clique |

Começa com o Asaas como primeiro banco conectável; outros entram como nova
origem de movimento (D-2), sem mudar o resto.

### Não-objetivos

- **Criar cobranças no gateway.** Nenhuma cobrança é criada pela API do Asaas no v1.
- **Boleto e cartão.** Só existem registrados num banco ou processador, ou seja, criando a cobrança lá. Fase 2, opcional por empresa (ver D-4).
- **Plataforma como banco** (subcontas, custódia).
- **Stripe**, **nota fiscal (NFS-e)** e **migrar o Forge**: specs próprias.
- **Tags mensais que zeram** e status como coluna do funil de vendas (ver D-7).
- **Taxa do gateway** como despesa automática.
- **Juros e multa** sobre PIX vencido.

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | **Conta de recebimento**: uma conta bancária do financeiro (`PaymentBankAccount`) pode ter chave PIX, nome e cidade do recebedor. A marcada como padrão de cobranças é a usada no PIX. Sem nenhuma, vale a chave PIX já salva no Forge (fallback, ver D-3). |
| RF-2 | **Conexão do Asaas como fonte de confirmação** (em Satélites): a empresa liga uma conta bancária do financeiro à conta Asaas dela informando chave de API e ambiente. A chave é validada, guardada cifrada, e o webhook é registrado. Nenhuma cobrança é criada pela API. |
| RF-3 | A conexão do Asaas do Catálogo online passa a viver na conta bancária: a migration copia as chaves já salvas, e o Catálogo continua funcionando sem ação da empresa. |
| RF-4 | **Cobrança**: toda conta a receber pendente ou vencida tem um link público (`/cobranca/<token>`) com empresa, descrição, valor, vencimento, situação e o PIX (QR Code e copia e cola) com valor e identificador únicos da conta. Paga, a página mostra "Pago em …". |
| RF-5 | **Confirmação única**: toda fonte chama a mesma função (`confirmReceivablePayment`), que baixa a conta (pago ou parcial), grava de onde veio a confirmação (`MANUAL`, `STATEMENT`, `GATEWAY`, `RECEIPT_REVIEWED`), encerra a régua e dispara `agent-workflow/payment-received` com o `leadId`. |
| RF-6 | **Fonte manual**: "Marcar como pago" (já existe) passa pela função única; comprovante opcional. |
| RF-7 | **Fonte extrato**: ao conciliar um movimento (OFX, PDF, e-mail) com uma conta a receber, a baixa passa pela função única. |
| RF-8 | **Fonte Asaas**: cada `PAYMENT_RECEIVED` da conta Asaas vira um movimento de conciliação (origem `GATEWAY_WEBHOOK`, `externalId` = id do pagamento no Asaas). Casamento automático, nesta ordem: (1) identificador da conta, se o Asaas o devolver; (2) uma única conta em aberto da empresa com o mesmo valor e o mesmo CPF/CNPJ do pagador; (3) senão, o movimento fica na conciliação como "a identificar", com as sugestões de hoje, para um clique. |
| RF-9 | **Fonte comprovante**: comprovante recebido pelo WhatsApp e lido pelo Astro **pausa a régua** e cria uma pendência "comprovante a conferir" na conta a receber. Uma pessoa confirma (vira baixa `RECEIPT_REVIEWED`) ou recusa (régua retoma). Comprovante nunca dá baixa sozinho (ver D-5). |
| RF-10 | **Recorrência**: a empresa define valor, dia de vencimento, régua e lead/contato. A plataforma cria a conta a receber de cada mês com antecedência configurável (padrão 10 dias) e agenda a régua. Pode pausar, mudar o valor (vale para as próximas) e encerrar. |
| RF-11 | **Régua**: variáveis `{{link_pagamento}}` (página da RF-4), `{{pix_copia_e_cola}}` e `{{outras_pendencias}}`. Textos padrão usam o link. No WhatsApp em texto livre, `{{pix_copia_e_cola}}` sai **sozinho numa mensagem logo depois do aviso** (copiar uma mensagem copia ela inteira); no modelo da Meta e no e-mail continua no lugar. |
| RF-12 | **Destinatário**: contato do financeiro; sem e-mail ou telefone, os do lead. Sem nenhum para o canal do passo, falha "sem contato" e entra em pendências (RF-16). |
| RF-13 | **WhatsApp** sai pelo número da empresa: em número oficial, com o template aprovado configurado no passo (parâmetros: nome, valor, vencimento, link); em não oficial, o texto do passo. |
| RF-14 | **Pausa manual** da régua de uma conta a receber, com retomada. |
| RF-15 | **Gatilho "Cobrança vencida"** nos Gatilhos Automáticos e modelos prontos "Confirmação de pagamento" e "Marcar inadimplente". |
| RF-16 | **Visão "Cobranças"** no financeiro: em aberto, vencidas, comprovantes a conferir, pagamentos do Asaas a identificar, clientes sem contato, e quanto foi recuperado no mês depois de algum aviso. |
| RF-17 | **Card do lead**: campo "Cobrança" com próximo vencimento e situação (em dia / vence hoje / atrasado há N dias / comprovante em conferência). Entra em `CARD_FIELDS` (regra 16). |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | Nenhum cron novo, exceto a varredura diária da régua (D-9). Régua e recorrência são eventos agendados; o Asaas chega por webhook. Estimativa: 500 cobranças/mês × 8 passos + 500 gerações ≈ 4.500 execuções/mês (~150/dia); 10x ≈ 1.500/dia. |
| RNF-2 | No máximo um aviso de régua por destinatário por dia, somando todas as cobranças dele. Exceção: "Enviar cobrança agora" (envio manual) ignora este limite e a pausa, mas respeita o RNF-3; depois dele, a régua não manda outro aviso da mesma conta no dia. |
| RNF-3 | Avisos só de segunda a sexta entre 8h e 20h e no sábado até 12h (Brasília); nunca em domingo nem feriado nacional (fixos, Carnaval, Sexta-feira Santa e Corpus Christi). O que cair fora sai às 9h do próximo dia que pode. |
| RNF-4 | O editor da régua impede mais de 10 passos e intervalos menores que 2 dias depois do vencimento. |
| RNF-5 | Webhook idempotente pelo id do pagamento no Asaas; responde 200 para eventos que não são nossos. |
| RNF-6 | Toda query nova filtra por `organizationId`. O webhook confere o token da conta bancária da URL e só toca dados dessa empresa. A página pública só aceita o token (aleatório, ≥ 128 bits) e não expõe CPF, e-mail nem telefone. |
| RNF-7 | O campo do card é calculado para todos os leads da página do board numa consulta só. |
| RNF-8 | Sem rede dentro de `$transaction` (regra 18): baixa grava no banco; evento e mensagens saem depois do commit. |

## 4. Critérios de aceite

- [ ] **CA-1** — Dada uma conta bancária com chave PIX marcada como padrão, quando a página `/cobranca/<token>` de uma conta a receber abre, então mostra valor, vencimento e um PIX válido com o valor da conta.
- [ ] **CA-2** — Dada uma conta a receber paga, quando a página abre, então mostra "Pago em …" e nenhum PIX.
- [ ] **CA-3** — Dado um Asaas sandbox, quando a empresa conecta a chave numa conta bancária, então a conexão mostra os 4 últimos dígitos, o webhook existe no Asaas e nenhuma cobrança foi criada lá.
- [ ] **CA-4** — Dada uma empresa com Asaas no Catálogo, quando a migration roda, então o PIX do Catálogo continua sendo gerado e baixado.
- [ ] **CA-5** — Dado um PIX do ÓRBITA pago na chave da conta Asaas, com o CPF do contato e o valor exato de uma única conta em aberto, quando o webhook chega, então a conta fica paga com origem `GATEWAY` e o evento de pagamento recebido é disparado.
- [ ] **CA-6** — Dado um PIX recebido no Asaas que casa com duas contas (mesmo valor e pagador), então nenhuma é baixada e o movimento aparece como "a identificar" com as duas sugestões.
- [ ] **CA-7** — Dado o mesmo webhook entregue duas vezes, então a segunda não cria movimento nem baixa de novo.
- [ ] **CA-8** — Dado um webhook com token errado, então 401 e nada muda.
- [ ] **CA-9** — Dado um extrato OFX importado com o recebimento, quando o movimento é conciliado com a conta, então ela fica paga com origem `STATEMENT` e a régua para.
- [ ] **CA-10** — Dada uma empresa sem Asaas, quando alguém clica "Marcar como pago", então a conta fica paga com origem `MANUAL` e nenhum aviso agendado sai depois.
- [ ] **CA-11** — Dado um comprovante lido pelo Astro, então a régua pausa, a conta mostra "comprovante a conferir" e continua em aberto até alguém confirmar.
- [ ] **CA-12** — Dado um comprovante recusado, então a régua retoma nos passos seguintes.
- [ ] **CA-13** — Dado um passo com `{{link_pagamento}}`, então a mensagem leva o link da página da cobrança.
- [ ] **CA-14** — Dado contato sem telefone e lead com telefone, então o WhatsApp vai para o telefone do lead.
- [ ] **CA-15** — Dado número oficial com template no passo, fora da janela de 24h, então sai o template com nome, valor, vencimento e link.
- [ ] **CA-16** — Dado um cliente com duas cobranças com passo no mesmo dia, então ele recebe um aviso só.
- [ ] **CA-17** — Dado um passo agendado para 22h, então ele sai às 9h do dia seguinte.
- [ ] **CA-18** — Dada uma recorrência com vencimento dia 10 e antecedência de 10 dias, então no dia 1º existe a conta a receber do dia 10 com a régua agendada; pausada, nada é gerado.
- [ ] **CA-19** — Dada uma conta que vence hoje sem pagamento, quando o robô diário a marca como vencida, então o gatilho "Cobrança vencida" dispara para o lead.
- [ ] **CA-20** — Dado um lead com cobrança em aberto, então o card mostra vencimento e situação; desligando "Cobrança" no "Personalizar board", some.
- [ ] **CA-21** — Dado um id de outra empresa, enviado a qualquer procedure nova, ao webhook ou à página pública, então nada é lido nem alterado.

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | Cliente paga e o webhook atrasa; um passo cai no intervalo | O guard do envio já checa o status. Sem gateway não há como saber antes; é o motivo do teto de 1 aviso/dia e do texto "se já pagou, desconsidere". |
| CB-2 | Cliente paga de outra conta (cônjuge, empresa) — CPF diferente | Não casa sozinho; fica "a identificar" com sugestão por valor. |
| CB-3 | Cliente paga valor diferente (arredondou, juntou dois meses) | Não casa sozinho; "a identificar". Na conciliação manual, um movimento pode baixar uma conta como parcial (já suportado). |
| CB-4 | PIX recebido no Asaas que não é de cobrança (venda avulsa, Catálogo) | Pedido do Catálogo segue o fluxo do Catálogo (pelo `externalReference`); o resto vira movimento "a identificar" e pode ser ignorado com motivo (já suportado). |
| CB-5 | Estorno no Asaas (`PAYMENT_REFUNDED`) de algo já baixado | A conta volta para pendente/vencida com nota; a equipe é avisada; a régua não recomeça sozinha. |
| CB-6 | Comprovante falso ou de outro valor | Nunca baixa sozinho (RF-9). Na conferência, o resultado da leitura do Astro (pagador × valor × data) aparece ao lado. |
| CB-7 | Comprovante chega e ninguém confere | A pendência aparece em "Cobranças" e no card; depois de 3 dias sem conferência, a equipe é avisada (sino). A régua continua pausada. |
| CB-8 | Baixa manual de conta que também recebe o PIX depois | O webhook não acha conta em aberto; o movimento fica "a identificar" — sinal de pagamento em dobro para a equipe devolver. |
| CB-9 | Valor ou vencimento editados | O PIX da página é sempre gerado na hora com o valor atual; a régua é reagendada (já suportado). |
| CB-10 | Conta sem contato nem lead | Página funciona; régua não tem destinatário e aparece em pendências. |
| CB-11 | Empresa sem chave PIX em lugar nenhum | Página mostra os dados da cobrança e "fale com a empresa para pagar"; `{{pix_copia_e_cola}}` sai vazio; a tela de Cobranças avisa que falta a chave. |
| CB-12 | Empresa troca a conta Asaas | Webhook novo registrado; o antigo deixa de ser aceito. Pagamentos que caírem na conta antiga chegam só pelo extrato. |
| CB-13 | Número da empresa desconectado no passo | Falha "sem WhatsApp conectado", sem insistir além do retry padrão. |
| CB-14 | Número oficial sem template no passo | Tenta texto; se a Meta recusar, falha com motivo. A tela da régua alerta antes. |
| CB-15 | Recorrência com dia 31 em mês curto | Último dia do mês. |
| CB-16 | Recorrência criada com primeiro vencimento já passado | Só gera a partir do próximo vencimento futuro. |
| CB-17 | Evento de geração entregue duas vezes | Uma conta só por (recorrência, vencimento): restrição única. |
| CB-18 | Lead apagado com recorrência ativa | Recorrência encerrada; contas existentes ficam. |
| CB-19 | Mês novo com o anterior em aberto | Duas contas; um aviso por dia (RNF-2); `{{outras_pendencias}}` cita o total em aberto. |
| CB-20 | Token da página adivinhado ou vazado | Token aleatório, sem dado pessoal na página; só mostra o que já está na mensagem enviada ao cliente. |

## 6. Decisões de design

### D-1 — Cobrança é a conta a receber; nada de tabela "Cobrança"

- **Escolha**: colunas novas em `PaymentEntry`: `chargeToken` (único), `pixTxid` (único por empresa), `paidVia` (enum `PaymentConfirmationSource`), `receiptReviewPendingAt`, `dunningPausedAt`, `recurrenceId`.
- **Alternativa descartada**: tabela `Charge` 1:N. Duas fontes de verdade para o mesmo dinheiro, e a contabilidade (derivada do `PaymentEntry`, regra 23) teria de olhar as duas.

### D-2 — Pagamento recebido entra pela conciliação que já existe

- **Escolha**: o webhook do Asaas cria um `PaymentBankTransaction` (origem nova `GATEWAY_WEBHOOK`) e usa o casamento da conciliação, agora com casamento automático quando há um candidato único (RF-8). A baixa final passa por `confirmReceivablePayment`.
- **Alternativas descartadas**: (a) tabela nova de "pagamentos recebidos" — é exatamente o que `PaymentBankTransaction` já é, com idempotência, pagador, documento e tela de "a identificar"; (b) baixar direto no webhook sem registrar o movimento — perderia o PIX que não casou com nada.
- **Consequência**: Asaas, OFX, PDF e e-mail viram a mesma coisa para o financeiro: movimentos do banco. Um banco novo no futuro é só mais uma origem.

### D-3 — Chave PIX e conexão do Asaas moram na conta bancária

- **Escolha**: colunas em `PaymentBankAccount`: `pixKey`, `pixReceiverName`, `pixReceiverCity`, `isDefaultForCharges`, `provider` (enum: `NONE`, `ASAAS`), `providerApiKey` (cifrada), `providerApiKeyLast4`, `providerEnv`, `providerWebhookId`, `providerWebhookToken`. Webhook por conta: `api/payment/bank-webhook/[accountId]`; a rota antiga do Catálogo usa o mesmo handler.
- **Alternativas descartadas**: (a) tabela nova de conexão — a conta Asaas **é** uma conta bancária (tem saldo e extrato), e o movimento recebido precisa de `accountId` de qualquer jeito; (b) continuar em `NerpCatalogIntegration` (dono errado) ou no `Json` do Forge (dado validado em `Json`, regra S3).
- **Consequência**: a migration cria, para cada empresa com Asaas no Catálogo, uma conta bancária "Asaas" com as chaves copiadas (já cifradas). O Catálogo lê da conta; as colunas antigas saem depois do deploy (S9). As fichas continuam lendo a chave PIX do Forge e servem de fallback para a cobrança; juntar as duas é dívida registrada (§9).

### D-4 — Só PIX no v1; boleto e cartão ficam para a fase 2

- **Escolha**: o v1 gera apenas PIX, aqui dentro.
- **Por quê**: PIX é o único meio que pode ser gerado sem banco intermediário (o copia e cola é montado com a chave da empresa). Boleto precisa ser registrado num banco; cartão precisa de um processador. Os dois obrigam a criar a cobrança no gateway, que é o oposto do que se quer.
- **Fase 2**: empresa que quiser boleto ou cartão liga isso na conexão do Asaas; a cobrança continua aparecendo e sendo acompanhada no ÓRBITA, e só o boleto/cartão é emitido lá.

### D-5 — Comprovante pausa, não baixa

- **Escolha**: comprovante lido pela IA pausa a régua e pede conferência humana.
- **Por quê**: comprovante falso é golpe comum, e a IA confirma que o papel diz o valor certo, não que o dinheiro chegou. Baixa automática só vem de fonte bancária (Asaas ou extrato).
- **Consequência**: o cliente que mandou comprovante para de receber aviso na hora, que é o que mais importa para ele.

### D-6 — Recorrência como molde próprio, gerada por evento agendado

- **Escolha**: model `PaymentRecurrence` (`organizationId`, contato/lead, descrição, valor, dia de vencimento, régua, antecedência, status ACTIVE/PAUSED/ENDED, `endsAt`, próximo vencimento). Cada geração cria a conta a receber, agenda a régua e agenda a próxima geração (`payment/recurrence.generate`). Único (`recurrenceId`, `dueDate`) em `PaymentEntry`.
- **Alternativas descartadas**: (a) clonar a última conta usando `isRecurring/recurrenceType` — não há onde guardar "pausada" ou "valor novo a partir de"; (b) cron diário procurando o que gerar — o padrão mais caro (S11); (c) assinatura no gateway — contraria a decisão de manter a cobrança aqui; (d) `ForgeContract` como molde — contrato é documento, nem toda empresa usa o Forge.
- **Consequência**: `isRecurring/recurrenceType` ficam sem uso; remover depois (S9).

### D-7 — Status mora na conta a receber; tags e funil são efeitos opcionais

- **Escolha**: a situação vem de `FinancialEntryStatus` + pausa/conferência. Tags e mudança de etapa saem de fluxos ligados a "Pagamento recebido" e "Cobrança vencida".
- **Alternativa descartada**: tags mensais que zeram e colunas Aberto/Atrasado/Pago no funil. Um cliente com setembro atrasado e outubro pago não cabe numa tag; o reset mensal exige cron e apaga histórico; "Cobrança 1, 2, 3" já é registrado por `PaymentDunningExecution`.

### D-8 — O número das cobranças é o de um tracking escolhido nas configurações

Cada número de WhatsApp pertence a um tracking (`WhatsAppInstance.trackingId` é único), então escolher o tracking é escolher o número — e a resposta do cliente cai no chat daquele tracking, com as automações e o atendimento que ele já tem. A escolha mora em `PaymentGovernanceConfig.messagingTrackingId` (a configuração do financeiro, uma por empresa; `onDelete: SetNull`), sem tabela nova. A régua, os lembretes do financeiro, os avisos fiscais da aba Contábil e o aviso do Astro ao agendar lembrete usam esse número. Sem escolha, vale o comportamento antigo (número conectado mais antigo, QR code antes do oficial). Com escolha e o número desconectado, o envio **falha** com `sender_tracking_not_connected` em vez de trocar para outro número: o cliente não recebe cobrança de um número que não conhece.

### D-9 — Régua disparada por uma varredura diária, não por evento marcado com antecedência

- **Problema (produção, ÓRBITA HUB, 27/11 a 03/12/2026)**: cada aviso era um evento do Inngest marcado com `ts` no futuro quando a cobrança recebia a régua, às vezes semanas ou meses antes. Os avisos de 30/11, 02/12 e 03/12 nunca rodaram: nenhum registro em `PaymentDunningExecution` e nenhuma execução de `payment-dunning-fire` no painel. Evento com `ts` futuro conta como espera dentro da execução e o plano limita essa espera (30 dias no gratuito); o envio do evento também podia falhar em silêncio (`.catch` no agendamento). Quando um evento se perde, nada tenta de novo.
- **Escolha**: a função `payment-dunning-daily-sweep` (cron, seg. a sáb. às 9h de Brasília, o horário em que os avisos sempre saíram) calcula, pelo vencimento **atual**, qual aviso de cada cobrança aberta já devia ter saído e ainda não tem registro, e põe na fila o `payment/dunning.fire` (`server/dunning/sweep.ts`). Só o aviso mais recente de cada cobrança e só se estiver atrasado até 3 dias: quem ficou dias sem aviso recebe um, não a fila inteira. Regras do atraso: aviso de antes ou do dia do vencimento só sai no próprio dia (não chega "vence hoje" no dia seguinte); o atraso conta do fim da pausa (aviso que caiu na pausa sai quando ela acaba); aviso com data anterior à criação da cobrança não sai (conta lançada já vencida não dispara cobrança sozinha); aviso que **falhou** é tentado de novo na varredura seguinte ou pelo botão. O botão **"Rodar a régua agora"** (aba Cobranças) faz a mesma varredura só da empresa, para quando algo travar. `scheduleDunningForEntry` e os seis lugares que o chamavam foram apagados; vencimento alterado e cobrança reaberta não precisam mais reagendar.
- **Duplicidade**: o disparo cria o registro PENDING do aviso com `create` (único `entry_id, step_id, manual_key`); o segundo disparo do mesmo aviso (evento antigo que ainda exista, botão depois da varredura, repetição do Inngest) para em `in-flight`. PENDING parado há mais de um dia é retomado (as retentativas do Inngest acabam antes); FAILED é retomado na hora.
- **Custo (S11)**: 1 execução por dia útil a mais (~26/mês); os disparos por aviso são os mesmos de antes. Separada do `payment-goal-daily-check` (8h) porque o aviso sai às 9h e uma falha de uma não deve atrasar a outra.
- **Alternativas descartadas**: (a) manter os eventos antecipados e só somar a varredura como rede de segurança — dois caminhos para o mesmo aviso; (b) `step.sleepUntil` por cobrança — mesmo limite de espera do plano; (c) só o botão manual — depende de alguém perceber que parou.

### D-10 — Aviso enviado aparece na conversa do cliente

- **Problema**: o aviso saía direto pelo provedor e não era gravado em lugar nenhum do chat. A Uazapi não devolve ao webhook o que foi enviado pela API (`excludeMessages: wasSentByApi`), então a equipe não via no chat se o cliente tinha recebido a cobrança.
- **Escolha**: depois do envio, o aviso (e a mensagem só com o código PIX) é gravado como mensagem enviada na conversa do cliente, no tracking do número das cobranças, com remetente "Régua de cobrança" e `metadata.source = "dunning"`. Reaproveita o mesmo código das Campanhas (spec 0052), agora em `tracking-chat/lib/record-outbound-chat-message.ts`: acha o lead pelo telefone (com e sem 9º dígito e com e sem 55) e abre a conversa se não existir. Aviso pelo modelo da Meta aparece como "Modelo X enviado" com cada parâmetro identificado pela variável da régua (ex.: "valor: R$ 150,00"); o aviso e o código PIX ficam na conversa do número que de fato enviou.
- **Diferenças das Campanhas, de propósito**: a régua se repete todo mês. (1) **Não cria lead**: cliente sem lead no tracking das cobranças fica sem o espelho (senão centenas de cobranças viram cards na primeira etapa do funil); se ele responder, o webhook cria o lead como sempre. (2) **Não reabre conversa finalizada**: a mensagem é gravada, mas a conversa não volta para a lista de atendimento nem para "Aguard." a cada aviso.
- **Melhor esforço**: falha ao gravar no chat só vai para o log; o aviso já saiu e o registro da régua continua SENT. Gravação idempotente pelo id da mensagem no provedor.
- **Fora do escopo**: "entregue/lido" para número não oficial (evento `messages_update` da Uazapi) fica para depois.

### Perguntas em aberto

- **P-1** — O webhook do Asaas devolve o `txid` que colocamos no PIX estático? Testar no sandbox **antes** do código. Se sim, o casamento automático fica quase total; se não, depende de valor + CPF (RF-8, passo 2) e mais pagamentos caem em "a identificar".
- **P-2** — Gerar a página e o PIX para toda conta a receber, ou só quando a empresa clicar "Cobrar"? Proposta: toda conta a receber tem link; a régua só roda se tiver régua atribuída (como hoje).
- **P-3** — Taxa do Asaas como despesa ao baixar? Proposta: não no v1.
- **P-4** — Conta de vinculado com cobrança própria (spec 0076): `PaymentEntry` não guarda o vinculado, então o pagador cairia no titular. Conferir se o fechamento preenche o contato com os dados do vinculado.

## 7. Impacto

- [x] Schema / migration — colunas em `PaymentEntry`, `PaymentBankAccount` e `PaymentDunningStep` (`whatsappTemplateName`); model `PaymentRecurrence`; enums `PaymentConfirmationSource`, `PaymentBankProvider`, `PaymentRecurrenceStatus`; valor `GATEWAY_WEBHOOK` em `PaymentBankTxSource`; valor `PAYMENT_OVERDUE` em `NodeType`; cópia das chaves do Catálogo.
- [x] Procedures oRPC — conexão do Asaas na conta bancária, recorrências, pausa/retomada da régua, conferência de comprovante, resumo de cobrança no board; rota pública da página de cobrança.
- [ ] Realtime
- [x] Automações (Inngest) — **função nova**: `payment-recurrence-generate` (por evento, ~1 por recorrência/mês). Alteradas: `payment-dunning-fire`, `mark-overdue-receivables` (dispara o gatilho em lote). Cron novo: `payment-dunning-daily-sweep` (D-9, 1 por dia útil).
- [ ] Env vars novas — nenhuma.
- [ ] Breaking change — não.
- [x] Documentação — `docs/nerp-catalog-orbita.md`, `CARD_FIELDS` (regra 16), guias do Astro para "Conectar Asaas" e "Conferir comprovante" (regra 21).

## 8. Plano de testes

Sem runner de teste no projeto ainda (regra 20): roteiro manual em sandbox do Asaas por CA; viram testes com o id no nome quando o runner existir.

| Critério | Tipo | Como verificar |
| --- | --- | --- |
| P-1 | manual (sandbox), **antes do código** | Pagar um PIX estático com `txid` na conta sandbox e ler o payload do webhook |
| CA-1, CA-2 | manual | Abrir a página; pagar o PIX num app de banco de teste ou validar o copia e cola num leitor |
| CA-3, CA-4 | manual (sandbox) | Conectar; migration numa cópia do banco com Catálogo configurado |
| CA-5 a CA-8 | manual / automatizado (futuro) | Pagar no sandbox; reenviar payload com curl; token errado |
| CA-9, CA-10 | manual | Importar OFX; marcar como pago; conferir execuções puladas |
| CA-11, CA-12 | manual | Enviar comprovante no WhatsApp de teste |
| CA-13 a CA-17 | manual | Régua com passos curtos; conferir `PaymentDunningExecution` |
| CA-18, CA-19 | manual | Recorrência com antecedência curta; rodar o cron de vencidos em dev |
| CA-20, CA-21 | manual / automatizado (futuro) | Board; ids de outra org nas procedures, webhook e página |

## 9. Riscos e rollback

- **Credencial do Catálogo, que já move dinheiro.** A migration só copia; a leitura nova cai nas colunas antigas se a conta bancária não existir, até a migration de limpeza. Rollback: reverter o deploy.
- **Pagamento que não casa sozinho** (CPF diferente, valor diferente, P-1 negativo). Cai em "a identificar" — trabalho manual, nunca baixa errada.
- **Aviso para quem já pagou** em empresa sem Asaas (o extrato chega com atraso). Mitigação: teto diário, horário comercial, texto "se já pagou, desconsidere", pausa ao receber comprovante.
- **Bloqueio do número de WhatsApp** por denúncia. Mitigação: limites e template de utilidade.
- **Duas chaves PIX configuradas** (conta bancária e Forge). Dívida assumida: fallback no v1; juntar numa etapa seguinte.
- **Receita bruta sem taxa do gateway.** Dívida conhecida (P-3).
- **Migration reversível**: só adiciona colunas, tabela e valores de enum; a cópia das chaves é `INSERT`.

## 10. Changelog da spec

| Data | Autor | Mudança |
| --- | --- | --- |
| 2026-10-22 | João Gabriel | Criada |
| 2026-10-22 | João Gabriel | Cobrança passa a morar no ÓRBITA: o Asaas vira só fonte de confirmação, PIX gerado aqui, baixa por extrato/comprovante/manual, boleto e cartão para a fase 2. |
| 2026-10-22 | João Gabriel | **Etapa 1 implementada, sem migration** (branch `feature/payment-cobrancas-recorrentes-20261022`): RF-4 (página `/cobranca/<token>` com PIX), RF-11, RF-12, RNF-2 e RNF-3, e "Link de pagamento" no menu da conta a receber. Divergências desta etapa: (a) o token é **assinado** (HMAC, `lib/charge-link.ts`) em vez da coluna `chargeToken` de D-1 — sem coluna, sem migration; (b) o `txid` do PIX é o próprio id do lançamento, dispensando `pixTxid`; (c) a chave PIX vem só de `ForgeSettings.paymentGatewayConfigs.PIX` (a mesma das Propostas e Fichas), a da conta bancária (RF-1, D-3) entra com a conexão dos bancos; (d) cobrança com número fixo de meses (ex.: 10× R$ 600 dia 22) usa o **parcelamento que já existe**; `PaymentRecurrence` (D-6) fica só para mensalidade sem fim. Pendentes: RF-1 a RF-3, RF-5 a RF-10, RF-13 (template da Meta por passo), RF-14 a RF-17. |
| 2026-10-22 | João Gabriel | **D-8**: escolha do tracking (número) que envia as cobranças nas Configurações do Financeiro. Migration `20261022150000_payment_messaging_tracking` (coluna `messaging_tracking_id` em `payment_governance_config`). Procedures `payment.messaging.getSender`/`setSender` (permissão `settings`). |
| 2026-10-23 | João Gabriel | **RF-16, parte 1 (sem migration)**: aba "Cobranças" no Financeiro (`components/charges/charges-tab.tsx`, procedure `payment.charges.list`, serviço `server/charges/list-charges.ts`). Lista as contas a receber **com cliente** (contato ou lead), com status do pagamento (a vencer, atrasada, paga, cancelada, parcial) e do envio (canais da régua + último aviso enviado ou falho, com o motivo). Atrasada é calculada na consulta (aberta e vencida), sem esperar o cron diário. Filtro "Atrasadas" ignora o início do período (vencidas de meses anteriores continuam a cobrar). Ações: link de pagamento, registrar pagamento (diálogo extraído para `entries/pay-entry-dialog.tsx`) e histórico de avisos. Nova Receita ganhou o bloco opcional "Cobrança automática" (cliente + régua, com resumo de canais e dias, aviso de cliente ausente ou sem telefone); a régua com estrela vem pré-selecionada — antes a estrela não tinha efeito. Pendentes do RF-16: comprovantes a conferir, pagamentos do Asaas a identificar e "recuperado no mês". |
| 2026-10-23 | João Gabriel | **Cliente e confirmação de entrega.** (a) Campo "Cliente" da Nova Receita busca contatos do financeiro **e leads** (`payment.customers.search`; leads só dos trackings em que o usuário participa); lead fica ligado direto, sem cópia, e o `trackingId` vem dele; "+ Novo cliente" cria contato com o telefone padronizado. (b) Validação do WhatsApp **só de formato** (`describeWhatsappPhoneProblem`), como aviso, sem bloquear — decisão do dev: não há forma oficial de confirmar o número antes do envio. (c) Migration `20261023160000_payment_dunning_delivery_status`: `delivered_at` e `read_at` em `payment_dunning_executions` + índice em `message_id`, alimentados pelo webhook oficial da Meta; falha posterior da Meta vira `FAILED` com o código. Motivos legíveis no histórico e na aba Cobranças. (d) `createPaymentEntryRecord` passa a ignorar `contactId`, `leadId` e `dunningRuleId` de outra organização. Não validado: envio e webhook reais da Meta (testado com a função chamada direto). |
| 2026-10-23 | João Gabriel | Réguas (avisos, canais e texto das mensagens) e a escolha do número saíram das Configurações do Financeiro para o botão **"Réguas e mensagens"** da aba Cobranças (painel lateral). Textos da régua em português ("avisos" no lugar de "steps"). |
| 2026-10-23 | João Gabriel | **Card do aviso refeito e cobrança ética.** "Quando enviar" com prazos prontos (7/5/3/1 dias antes, no dia, 1/3/5/7/15/30 depois) + "Personalizado" (dias + antes/depois), sem número negativo na tela. Modelos de mensagem por fase em tom respeitoso ("Usar modelo"), variáveis clicáveis, prévia com dados de exemplo e alerta quando o texto tem termos que soam como ameaça ou constrangimento (CDC art. 42) — alerta, não bloqueio. Régua nova nasce desligada com 3 avisos prontos (-3, 0, +3 por WhatsApp). Quadro "Cobrança ética" lista as travas que já existem (8h–20h, 1 aviso/dia por cliente, para ao pagar/cancelar). Aviso no mesmo dia de outro é sinalizado. Sem mudança de schema (`daysOffset` continua o mesmo). Código: `lib/dunning-presets.ts`, `components/dunning/dunning-step-editor.tsx`. |
| 2026-10-23 | João Gabriel | **RF-13 (modelo por aviso), ritmo de envio e status manual.** Migration `20261023200000_payment_dunning_templates_and_pause`: `whatsapp_template_name`, `whatsapp_template_language`, `whatsapp_template_params text[]` em `payment_dunning_steps` e `dunning_paused_until` em `payment_entries`. Envio (`server/messaging/send-dunning-whatsapp.ts`): Uazapi → texto; oficial com janela de 24h aberta → texto; fechada → modelo Utilitário do aviso (parâmetros = variáveis da régua interpoladas, vazio vira "-"); sem modelo → falha `meta_outside_window_without_template`. O modelo é escolhido no próprio aviso (lista ao vivo da WABA, só Utilitários enviáveis sem variável no cabeçalho) — decisão do dev: sem marcação "Cobrança" em Campanhas. `payment-dunning-fire` ganhou `throttle` de 20/min por empresa (evita rajada das 9h e banimento de número não oficial); sem função nova. Status manual na aba Cobranças: "Marcar como paga" com data, forma e observação (vai para `notes`; o campo de conta bancária passou a ser gravado), "Pausar avisos" até 90 dias (aviso que cai na pausa é reagendado para o fim dela, 9h), "Cancelar" e "Reabrir" (reagenda os avisos futuros). Não validado: envio real de modelo com janela fechada. |
| 2026-10-26 | João Gabriel | **RNF-4 implementado.** Regra única `describeRuleLimitProblem` (`lib/dunning-presets.ts`), usada no editor e no servidor: no máximo 10 avisos por régua e, a partir do vencimento (dia 0 incluso), pelo menos 2 dias entre avisos. O servidor recusa em `rules.create`, `steps.create` e `steps.update` (só quando o prazo muda — réguas antigas fora da regra continuam funcionando, só não aceitam aviso novo nem prazo novo que a quebre). No card, prazos que quebrariam a regra aparecem travados; "Adicionar aviso" sugere só prazo válido e trava em 10. Testado: aviso colado, prazo movido para perto de outro, régua com 11 avisos e régua com 0 e +1 recusados; prazo válido aceito. Também validado com o número de teste da Meta: modelo `hello_world` enviado com a janela fechada e entrega confirmada pelo webhook. |
| 2026-10-26 | João Gabriel | **Aba Cobranças agrupa parcelas.** Parcelas da mesma série (`installmentGroupId`) viram uma linha: em destaque a próxima parcela em aberto (com "todos os status") ou a primeira que bate com o filtro; resumo "N parcelas · X pagas · Y em aberto" abre a área recolhida com as demais (inclusive fora do período), cada uma com o próprio menu. A paginação conta cobranças, não parcelas (agrupamento lê até 5.000 receitas do filtro antes de paginar). Validado: receita 5x pela tela gerou 5 parcelas com 3 avisos cada; pagar a 1/5 passa o destaque para a 2/5. |
| 2026-11-01 | Weydson | **Código PIX em mensagem separada (RF-11).** No WhatsApp em texto livre (Uazapi, ou oficial com a janela aberta), o aviso sai sem o código e o `{{pix_copia_e_cola}}` vai sozinho logo em seguida, no passo `send-pix-code` da `payment-dunning-fire` (sem função nova). Motivo: no teste real da ÓRBITA HUB, segurar a mensagem para copiar levava o texto inteiro e o banco recusava. Falha só da segunda mensagem não desfaz o aviso: fica em `errorMessage` (`pix-code-not-sent: …`). Mensagem que é só o código sai como está. A prévia do editor mostra as duas mensagens. Código: `lib/dunning-presets.ts` (`splitPixCodeMessage`), `inngest/functions/payment/dunning-fire.ts`, `server/messaging/send-dunning-whatsapp.ts`. |
| 2026-11-01 | Weydson | **RNF-3: sábado só de manhã, sem domingo e sem feriado.** Pedido da ÓRBITA HUB ao ligar a régua dos clientes. `moveIntoBusinessHours` (`server/dunning/schedule.ts`) passou a pular domingo, feriado nacional e sábado depois das 12h (próximo dia permitido, 9h); vale para todas as empresas, porque é a regra mais respeitosa. Feriados vêm de `isNationalHoliday` (`features/public-calendar/utils/holidays.ts`, mesma lista do Calendário; feriado estadual e municipal não entra). O `payment-dunning-fire` confere a janela na hora de enviar e reagenda (`outside-send-window`), o que cobre os avisos agendados antes da regra sem reatribuir réguas; sem função nova. O quadro "Cobrança ética" foi atualizado. |
| 2026-11-04 | João Gabriel | **"Enviar cobrança agora" (envio manual).** No menu da cobrança (abas Cobranças e Receita), a pessoa escolhe um aviso de qualquer régua ativa e ele sai na hora pelo mesmo disparo (`payment/dunning.fire`), sem função nova no Inngest. Exige permissão de editar lançamentos, telefone/e-mail do cliente para o canal e o horário do RNF-3; ignora a pausa e o limite do RNF-2. Migration `20261104120000_payment_dunning_manual_send`: `manual_key` e `manual_by_user_id` em `payment_dunning_executions`, com o único passando a `(entry_id, step_id, manual_key)` — cada envio manual tem o próprio registro e o aviso da régua segue um por conta e etapa. Depois de um envio manual, a régua não manda outro aviso da mesma conta no dia (`manual-sent-today`). |
| 2026-12-03 | João Gabriel | **D-9: varredura diária da régua.** Em produção os avisos marcados com semanas de antecedência deixaram de rodar a partir de 27/11, sem registro nenhum. Cron `payment-dunning-daily-sweep` (seg. a sáb., 9h) decide os avisos do dia pelo vencimento atual (só o mais recente de cada cobrança, até 3 dias de atraso) e botão "Rodar a régua agora" na aba Cobranças (`payment.dunning.sweep.runNow`, permissão de editar lançamentos, só no horário do RNF-3). `scheduleDunningForEntry` apagado; `payment-dunning-fire` passa a criar o registro PENDING com `create` (um disparo por aviso, `in-flight` para o segundo). `entries.assignRule` devolve `upcomingNotices` em vez de `scheduled`. Sem migration. **Depois do deploy: Resync do Inngest.** |
| 2026-12-04 | João Gabriel | **D-10: aviso enviado aparece no chat.** Aviso e código PIX gravados na conversa do cliente no tracking das cobranças (remetente "Régua de cobrança"); só em lead que já existe e sem reabrir conversa finalizada. Espelho das Campanhas extraído para `tracking-chat/lib/record-outbound-chat-message.ts` e usado pelos dois. Sem migration e sem função nova no Inngest. |
