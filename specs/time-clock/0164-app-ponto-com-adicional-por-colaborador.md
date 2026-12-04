---
id: 0164
titulo: App Ponto — marcação pelo celular e adicional por colaborador
dominio: time-clock
status: aprovada
autor: Weydson
criada: 2026-12-03
atualizada: 2026-12-03
branch: feature/W-ponto-marcacao-adicional-20261203
pr:
peso: completa
---

# 0164 — App Ponto: marcação pelo celular e adicional por colaborador

## 1. Contexto

O cliente EM ENG (engenharia industrial, menos de 20 colaboradores, equipe em campo) controla o ponto pelo WhatsApp: cada um manda "cheguei"/"saí" no grupo e, no fim do mês, alguém monta o relatório à mão para pagar horas extras. O pagamento extra **não é igual para todos**: no mesmo sábado, o técnico de segurança recebe um valor (ex.: 50% da diária) e o coordenador outro (ex.: R$ 200 fixos).

A dor é comum a toda empresa de serviço com equipe externa, então entra como app do produto, não como customização do cliente.

Hoje o Órbita não tem nada de ponto, jornada ou diária. O "Space Point" é a pontuação de gamificação, não tem relação.

**Enquadramento legal.** Empresa com até 20 empregados não é obrigada a controlar jornada (CLT art. 74 §2º). O app é **controle interno**, não REP-P da Portaria 671 (sem registro no INPI, sem AFD, sem comprovante assinado). A tela e a documentação dizem isso. Empresa acima de 20 que precise de ponto oficial fica fora (ver Não-objetivos).

## 2. Objetivo

O colaborador marca o ponto com um toque no celular, e o gestor tira no fim do mês, por colaborador, as horas normais, as horas extras e o valor a pagar, calculado pelas regras de cada pessoa.

### Não-objetivos

- Ponto eletrônico oficial (REP-P / Portaria 671, AFD, AEJ, comprovante assinado).
- Folha de pagamento, encargos, banco de horas, compensação, adicional noturno legal automático, DSR.
- Escala/turno com rodízio. A jornada é fixa por dia da semana.
- Selfie ou reconhecimento facial na marcação (possível etapa 2).
- Marcação offline (sem internet não marca; ver CB-3).
- **Lançar o total no financeiro** (conta a pagar no Payment): etapa 2. Exige um vínculo idempotente entre fechamento e `PaymentEntry` que não existe hoje. Na etapa 1 o relatório exporta planilha/PDF.
- Feriado estadual e municipal cadastrável (etapa 1 usa só o nacional; ver D-6).

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | App **Ponto** na barra de apps, com a chave `ponto` na matriz de Permissões (`app-permission-catalog.ts`). `canView` = marcar o próprio ponto e ver as próprias marcações; `canEdit` = ver de todos, corrigir marcação, configurar colaborador e regras, ver relatório e valores. |
| RF-2 | Tela de marcação (celular primeiro): mapa com a posição, data e hora, nome, empresa e botão **Marcar ponto**. Um toque grava a marcação. |
| RF-3 | A hora da marcação é a **do servidor** no momento do recebimento. A hora do celular é ignorada. |
| RF-4 | A marcação grava latitude, longitude e precisão (m) quando o navegador permitir. Sem permissão de localização, a marcação é gravada sem posição e fica marcada como "sem localização". |
| RF-5 | Lista "Minhas marcações" por dia (últimos 7 dias, 30 dias, mês), como no exemplo: horários em pares entrada/saída, dia incompleto destacado. |
| RF-6 | Entrada e saída são **inferidas pela ordem do dia**: 1ª entrada, 2ª saída, 3ª entrada… Não há escolha de tipo pelo colaborador. |
| RF-7 | Configuração por colaborador (só quem tem `canEdit`): participa do ponto (sim/não), **valor da diária** (R$) e **jornada normal em minutos para cada dia da semana** (ex.: seg–sex 8h, sáb 0, dom 0). |
| RF-8 | Regras de adicional **por colaborador**, cada uma com: nome, **dia** (segunda…domingo ou feriado), **faixa de horário** opcional (ex.: 18:00–23:59; vazia = o dia inteiro), **unidade** (por hora ou por dia) e **valor** (% da diária ou valor fixo em R$). |
| RF-9 | **Aplicar a um cargo**: ao salvar uma regra, o gestor pode copiá-la para todos os colaboradores com o mesmo `Member.cargo`. É cópia, não herança (D-4). |
| RF-10 | Cálculo do dia: minutos trabalhados = soma dos pares entrada/saída. Minutos **além da jornada do dia** são extras. Cada minuto extra recebe a regra mais específica que casar (ordem em D-5). Minuto extra sem regra entra como "extra sem valor" e o relatório avisa. |
| RF-11 | Valor da regra: por hora + % → `% × (diária ÷ jornada do dia em horas)`; se a jornada do dia for 0, usa a maior jornada da semana do colaborador como base da hora. Por hora + fixo → `R$ × horas extras na faixa`. Por dia + % → `% × diária`, uma vez no dia se houver extra na faixa. Por dia + fixo → `R$` uma vez no dia. |
| RF-12 | Relatório do mês (`canEdit`): por colaborador, dias trabalhados, horas normais, horas extras por regra, valor por regra, total, dias incompletos e marcações sem localização. Exporta planilha (CSV) e PDF. |
| RF-13 | Correção (`canEdit`): incluir marcação esquecida ou anular marcação errada, sempre com motivo. A marcação original **nunca é apagada nem alterada**: a anulada fica riscada com quem anulou, quando e o motivo; a incluída aparece como "incluída pelo gestor". |
| RF-14 | Lembrete opcional por Web Push no horário de entrada (etapa 1 pode sair sem; não usa cron — ver RNF-4). |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | Marcar ponto responde em < 1 s no p95. |
| RNF-2 | Toda query filtra por `organizationId` da sessão; o colaborador só lê as próprias marcações, mesmo passando outro id. |
| RNF-3 | Valores (diária, regras, relatório) só chegam ao navegador de quem tem `canEdit`. A procedure de "minhas marcações" não devolve valores. |
| RNF-4 | **Sem função ou cron novo no Inngest.** O relatório é calculado na hora de abrir. Se o lembrete (RF-14) entrar, reaproveita um cron existente ou fica para depois — passa pela checagem da S11 antes. |
| RNF-5 | Relatório de 1 mês para 20 colaboradores = 1 consulta de marcações + 1 de perfis/regras, sem N+1. |
| RNF-6 | Funciona como PWA no celular (mesma instalação do Órbita), largura 360 px. |
| RNF-7 | Fuso da empresa (`America/Sao_Paulo` por padrão, configurável no perfil do ponto) define o "dia" da marcação. |

## 4. Critérios de aceite

- [ ] **CA-1** — Dado um colaborador ativo no ponto, quando toca **Marcar ponto**, então a marcação é gravada com a hora do servidor e a posição, e aparece na lista do dia.
- [ ] **CA-2** — Dado o relógio do celular adiantado 2 h, quando o colaborador marca, então a hora gravada é a do servidor.
- [ ] **CA-3** — Dado um usuário sem `canEdit`, quando chama a procedure de marcações de outro colaborador (ou de outra org) passando o id, então recebe erro de permissão e nada é devolvido.
- [ ] **CA-4** — Dado o técnico com regra "sábado, por hora, 50% da diária", diária R$ 240 e jornada seg–sex 8 h, sáb 0, quando trabalha sábado das 08:00 às 12:00, então o relatório mostra 4 h extras e R$ 60,00 (50% × 240 ÷ 8 × 4).
- [ ] **CA-5** — Dado o coordenador com regra "sábado, por dia, R$ 200 fixos", quando trabalha o mesmo sábado, então o relatório mostra R$ 200,00, independente das horas.
- [ ] **CA-6** — Dado um dia útil com jornada de 8 h e regra "segunda a sexta 18:00–23:59, por hora, R$ 30", quando trabalha 08:00–12:00 e 13:00–20:00 (11 h), então 3 h são extras e só as 2 h depois das 18:00 recebem R$ 30/h; 1 h aparece como "extra sem valor".
- [ ] **CA-7** — Dado um feriado nacional em dia útil e uma regra de feriado, quando o colaborador trabalha, então vale a regra de feriado, não a do dia da semana.
- [ ] **CA-8** — Dado um dia com 3 marcações, então o dia aparece como **incompleto** no relatório e a última entrada sem saída não soma horas.
- [ ] **CA-9** — Dada uma marcação anulada pelo gestor com motivo, então ela continua visível, riscada, com autor, data e motivo, e não soma horas.
- [ ] **CA-10** — Dada uma regra salva com "aplicar ao cargo Técnico de Segurança", então todos os membros com esse cargo e ativos no ponto recebem uma cópia; alterar depois a regra de um não altera a dos outros.
- [ ] **CA-11** — Dado um colaborador removido da empresa, então as marcações dele continuam no relatório dos meses em que trabalhou, com o nome gravado.

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | Duplo toque / duas requisições em 1 s | Segunda marcação do mesmo colaborador em menos de 60 s é recusada com "Ponto já marcado agora" (checagem no servidor, não só botão desabilitado). |
| CB-2 | Colaborador sem configuração de ponto (empresas antigas, membro novo) | Não vê o botão; vê "Peça ao gestor para liberar seu ponto". Nenhum 500. |
| CB-3 | Sem internet | Botão mostra erro e não grava. Sem fila offline (não-objetivo). |
| CB-4 | Localização negada ou imprecisa (> 500 m) | Grava assim mesmo, marcada "sem localização"/"imprecisa"; o relatório conta quantas. |
| CB-5 | Turno que atravessa a meia-noite (entrada 22:00, saída 02:00) | Par fecha no dia seguinte; as horas são atribuídas ao **dia da entrada**. Regra de faixa vale para os minutos dentro da faixa no calendário real. |
| CB-6 | Jornada do dia = 0 (sábado) | Todo minuto trabalhado é extra; hora-base para % = maior jornada da semana (RF-11). Se a semana inteira for 0, regra por hora com % não calcula e o relatório avisa. |
| CB-7 | Duas regras casam com o mesmo minuto no mesmo nível de especificidade | Vale a de **maior valor** para o colaborador e o relatório mostra qual foi aplicada. |
| CB-8 | Diária alterada no meio do mês | O cálculo usa a diária vigente na data da marcação (histórico guardado — ver D-3). |
| CB-9 | Marcação incluída pelo gestor em data futura | Recusada. |
| CB-10 | Membro trocado de cargo | Regras já copiadas continuam com ele; nada muda sozinho. |
| CB-11 | Colaborador em duas empresas no Órbita | Marca na empresa ativa da sessão; cada empresa tem seu perfil e suas marcações. |
| CB-12 | Mês sem nenhuma marcação | Relatório mostra o colaborador com zero, sem erro. |

## 6. Decisões de design

### D-1 — Três tabelas novas

- **Escolha**: `TimeClockProfile` (participa, diária, jornada por dia da semana em 7 colunas `Int`, fuso), `TimeClockRule` (regras de adicional) e `TimeClockPunch` (marcações). Todas com `organizationId` e índices `(organizationId, memberId)` / `(organizationId, memberId, punchedAt)`.
- **Por que não coluna em model existente**: `Member` é tabela do better-auth e dado salarial não deve ficar onde qualquer listagem de membros lê. Marcação tem cardinalidade N e vida própria. Regra tem cardinalidade N por colaborador.
- **Procurado e não encontrado**: nenhum model de jornada, turno, salário ou presença de trabalho (`UserPresence` é presença online no app; `OrgRole`/`JobTitleCatalog` é organograma).
- **Sem `Json`**: jornada em 7 colunas tipadas; regra com enums (`dayKind`, `unit`, `valueKind`) e valores em centavos/bps.
- **Volume**: ~4 marcações/dia/colaborador → 20 colaboradores ≈ 25 mil linhas/ano. Retenção: 5 anos (prazo trabalhista); sem apagamento automático na etapa 1.

### D-2 — Hora do servidor, posição do navegador

- **Escolha**: `punchedAt = now()` no servidor; posição vem do navegador e é informativa.
- **Descartado**: confiar na hora do celular (manipulável); bloquear marcação fora de um raio (equipe em campo muda de local todo dia — vira configuração futura se pedirem).

### D-3 — Diária com histórico

- **Escolha**: `TimeClockProfile` guarda a diária atual, e a diária vigente é gravada **em cada marcação** (`dailyRateCentsSnapshot`). O cálculo do dia usa o valor da primeira marcação do dia.
- **Descartado**: tabela de histórico de diária — seria a 4ª tabela para um dado que a marcação já carrega.
- **Consequência**: mudar a diária vale para marcações a partir dali; meses fechados não mudam.

### D-4 — "Aplicar ao cargo" copia, não herda

- **Escolha**: regra pertence sempre a um colaborador; o cargo é atalho de cópia.
- **Descartado**: regra por cargo com sobrescrita por pessoa — dois níveis de resolução, mais casos de borda (troca de cargo, cargo digitado diferente: `Member.cargo` é texto livre) para um ganho de digitação que a cópia já resolve.

### D-5 — Ordem de especificidade das regras

1. Feriado nacional com faixa → 2. feriado sem faixa → 3. dia da semana com faixa → 4. dia da semana sem faixa. Empate: CB-7.

### D-6 — Feriado

- **Escolha**: reaproveitar `isNationalHoliday` de `src/features/public-calendar/utils/holidays.ts` (já usado pela régua de cobrança).
- **Consequência**: feriado estadual/municipal não é reconhecido na etapa 1; o gestor pode criar regra pelo dia da semana ou incluir manualmente. Cadastro de feriado local fica para quando um segundo cliente pedir.

### D-7 — Correção sem apagar

- **Escolha**: anular = `voidedAt`, `voidedById`, `voidReason`; incluir = nova marcação com `source = MANUAL`, `createdById` e motivo. Nada de UPDATE em `punchedAt`.
- **Por quê**: é a prova de boa-fé do controle interno numa eventual discussão trabalhista.

### D-8 — Colaborador removido

- **Escolha**: `memberId` com `onDelete: SetNull` e `userId` + `memberName` gravados na marcação. Perfil e regras saem em cascata (não fazem sentido sem o membro).

### O que reaproveita

| Peça | De onde |
| --- | --- |
| Colaborador e cargo | `Member` + `Member.cargo` |
| Permissão do app | matriz de Permissões (`app-permission-catalog.ts`) |
| Feriados nacionais | `public-calendar/utils/holidays.ts` |
| Mapa | `leaflet`/`react-leaflet` (já no projeto) |
| Celular | PWA do Órbita; Web Push para o lembrete |
| Datas | `dayjs` (já no projeto) |

## 7. Impacto

- [x] Schema / migration — 3 models e enums novos, só acrescenta.
- [x] Procedures oRPC — `src/app/router/time-clock/` (marcar, minhas marcações, marcações da equipe, corrigir, perfil, regras, relatório). Hooks em `src/features/time-clock/hooks/`.
- [ ] Realtime
- [ ] Automações (Inngest) — nenhuma (RNF-4).
- [ ] Env vars novas — nenhuma. O app aparece para quem tiver a permissão.
- [ ] Breaking change — nenhum.
- [x] Documentação — âncora e guia do Astro (CLAUDE.md regra 21) para "Marcar ponto" e "Configurar regras".

## 8. Plano de testes

| Critério | Tipo | Como verificar |
| --- | --- | --- |
| CA-4, CA-5, CA-6, CA-7, CA-8, CB-5, CB-6, CB-7 | automatizado | Função pura de cálculo do dia (`lib/compute-day.ts`) com casos nomeados pelo CA. |
| CA-1, CA-2, CB-1 | manual | Celular no PWA local; relógio do aparelho alterado; duplo toque. |
| CA-3, RNF-3 | manual (curl) | Procedure com id de outro colaborador e de outra org, sessão sem `canEdit`. |
| CA-9, CA-10, CA-11 | manual | Corrigir, aplicar ao cargo, remover membro e abrir o relatório. |

## 9. Riscos e rollback

- **Lei**: usado por empresa acima de 20 empregados como ponto oficial, não tem validade de REP-P. Mitigação: aviso na tela de configuração e no Space Help.
- **Fraude de localização**: GPS falso no celular. Mitigação parcial: precisão gravada e destacada; selfie fica para etapa 2.
- **Cálculo errado de pagamento**: risco financeiro direto para o cliente. Mitigação: função pura com os CAs; relatório mostra a regra aplicada em cada valor para o gestor conferir antes de pagar.
- **Dado sensível** (salário, localização): só `canEdit` vê valores e posição de terceiros; colaborador vê a própria.
- **Rollback**: app some tirando da barra/permissão; migration só acrescenta e pode ficar. Remoção das tabelas em migration separada se a funcionalidade sair (S9).

## 10. Perguntas em aberto

1. Hora extra "por hora em % da diária" no sábado usa como base a maior jornada da semana (RF-11). Confirmar com o EM ENG se é assim que eles calculam.
2. Precisam de intervalo mínimo de almoço obrigatório (alerta quando faltar)?

## 11. Changelog da spec

| Data | Autor | Mudança |
| --- | --- | --- |
| 2026-12-03 | Weydson (com Claude) | Criada a partir da necessidade do cliente EM ENG. |
| 2026-12-03 | Weydson (com Claude) | Aprovada e implementada na mesma branch. Ajustes: "Ver" do Ponto também libera marcar (a marcação usa a checagem própria do app, não `appRouterPermission`); PDF do relatório sai pela impressão do navegador (sem lib nova); colaborador que saiu aparece com jornada padrão seg–sex 8 h e sem regras (o perfil sai em cascata); RF-14 (lembrete por push) não entrou nesta entrega. Conferência dos CAs de cálculo em `scripts/time-clock-qa-check.ts`. |
| 2026-12-04 | Weydson (com Claude) | Renumerada de 0159 para 0164: a main já tinha a 0159 (fechamento de proposta do Comercial). |
