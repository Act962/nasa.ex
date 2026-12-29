---
id: 0197
titulo: Ponto — relatório de riscos trabalhistas (férias vencidas, folgas não dadas e jornada extrapolada)
dominio: time-clock
status: aprovada
autor: Weydson
criada: 2026-12-26
atualizada: 2026-12-26
branch: feature/W-ponto-escala-de-trabalho-20261226
pr:
peso: completa
---

# 0197 — Ponto: relatório de riscos trabalhistas

## 1. Contexto

O gestor de uma empresa com muitos colaboradores não tem como saber, olhando marcação por marcação, onde está acumulando passivo trabalhista. Os três pontos que mais viram processo ou multa são:

- **Férias vencidas**: passou o prazo para dar as férias e a empresa paga em dobro (CLT art. 137).
- **Folga não dada**: semana sem descanso de 24 h (art. 67), domingo trabalhado por semanas seguidas (Lei 10.101/2000 art. 6º, comércio), feriado trabalhado sem compensação (Lei 605/49 art. 9º).
- **Jornada extrapolada**: mais de 2 h extras no dia (art. 59), intervalo de almoço curto (art. 71), menos de 11 h de descanso entre um dia e outro (art. 66).

O que já existe:

- **Marcações** (`TimeClockPunch`, spec 0164) e o cálculo do dia (`computePeriod`): horas trabalhadas, pares de entrada e saída, jornada esperada.
- **Escala** (`TimeClockShift`, spec 0196): turno ou folga de cada dia, com avisos da CLT sobre o **planejado**.
- **Relatório do mês** e **ficha do colaborador** (spec 0196, RF-12).

O que falta: os avisos de hoje olham a escala **planejada**. Ninguém olha o que **aconteceu** nas batidas, que é o que pesa num processo. E o sistema não guarda **data de admissão** nem **férias**, então férias não têm como ser calculadas.

## 2. Objetivo

Um quadro **"Riscos trabalhistas"** no Relatório do Ponto, com os números da empresa (ex.: "3 com férias vencidas · 5 semanas sem folga · 12 dias acima de 10 h"), e a lista de pessoas e dias atrás de cada número. Para isso, o gestor passa a registrar a data de admissão e as férias de cada colaborador.

### Não-objetivos

- Não é parecer jurídico nem cálculo de rescisão. Convenção coletiva, acordo de banco de horas e escala 12x36 mudam as regras; a tela diz isso (como a 0196, D-4).
- Não calcula valor de férias, 1/3 nem dobra em reais: aponta o risco e o prazo.
- Não reduz os 30 dias de férias por faltas (art. 130). Fica como pergunta em aberto (P-2).
- Não valida o fracionamento das férias (art. 134: até 3 períodos, um de 14 dias ou mais). Fica para uma segunda etapa.
- Não manda aviso automático (sino, e-mail, WhatsApp). Só o quadro no Relatório. Aviso automático exige evento e entra em spec própria, se for pedido.
- Não exporta o relatório de riscos em CSV ou PDF nesta etapa.

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | **Data de admissão** no cadastro do Ponto do colaborador (gaveta "Configurar" da aba Equipe), opcional. Só quem pode Editar o Ponto vê e altera. |
| RF-2 | **"Férias em dia até"**, opcional, na mesma gaveta: os períodos aquisitivos que terminaram até essa data contam como já quitados. Serve para a empresa que começa a usar o sistema com histórico de férias dado fora dele. |
| RF-3 | **Férias na escala**: o dia da escala ganha o tipo **Férias**, ao lado de Trabalho e Folga, com cor própria. Na gaveta do dia dá para escolher Férias. |
| RF-4 | **Marcar férias**: na aba Escala, o gestor escolhe o colaborador, o primeiro dia e a quantidade de dias corridos; o sistema grava esses dias como Férias (substitui o que estava neles) e mostra o saldo que sobra. |
| RF-5 | **Cálculo de férias** (a partir da data de admissão): a cada 12 meses completos nasce um período de 30 dias; ele precisa ser dado nos 12 meses seguintes (período concessivo). Os dias marcados como Férias abatem do período mais antigo em aberto. Situações: **vencidas** (o concessivo acabou e sobrou saldo), **vencem em até 60 dias**, **em dia** e **sem data de admissão**. |
| RF-6 | **Jornada extrapolada** (pelas batidas do mês do Relatório): dia com mais de 2 h além da jornada esperada; dia com mais de 10 h trabalhadas; semana com mais de 44 h trabalhadas; intervalo menor que 1 h em dia com mais de 6 h trabalhadas (15 min entre 4 e 6 h); menos de 11 h entre a última saída de um dia e a primeira entrada do seguinte. |
| RF-7 | **Folgas não dadas** (pelas batidas do mês, olhando também os 21 dias antes do mês para a sequência e os domingos seguidos): 7 dias seguidos com batida; domingo trabalhado pela 3ª semana seguida (mesmo limite da 0196); feriado nacional trabalhado; dia de Folga ou Férias da escala com batida. |
| RF-8 | **Quadro no topo do Relatório**: três blocos (Férias, Folgas, Jornada), cada um com o número de pessoas afetadas e o total de ocorrências. Tocar num bloco abre a lista por pessoa, com foto, nome, cargo e os dias (ou o período de férias e o prazo). Tocar numa pessoa abre as marcações daquele mês. Respeita o filtro de mês do Relatório; férias são sempre "hoje". |
| RF-9 | **Ficha do colaborador** (0196, RF-12) mostra também o saldo de férias e o próximo prazo. |
| RF-10 | Nota fixa no quadro: "Alerta para conferência, não parecer jurídico. Convenção coletiva, banco de horas e escala 12x36 podem mudar estes limites." |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | Só `canEdit` (o "Master" da 0196, D-6) lê o quadro e altera admissão e férias. Toda consulta filtra por `organizationId` da sessão; `memberId` de outra empresa responde como não encontrado. |
| RNF-2 | Os riscos são **calculados na hora**, nada é gravado além dos dados do RF-1 a RF-4. Função pura em `lib/labor-risks.ts`, testável sozinha. |
| RNF-3 | Empresa com 100 colaboradores: o quadro do mês sai com 4 consultas (perfis, marcações do mês com 21 dias antes e 1 depois, escala do mesmo intervalo, total de dias de Férias por pessoa desde a admissão), sem N+1, em menos de 2 s. |
| RNF-4 | **Sem função ou cron novo no Inngest.** |
| RNF-5 | O "dia" é o do fuso do perfil do colaborador, como nas marcações. |
| RNF-6 | Funciona no celular a partir de 360 px (`docs/apps-mobile-playbook.md`). |

## 4. Critérios de aceite

- [ ] **CA-1** — Dado um colaborador admitido em 10/03/2025 sem nenhum dia de Férias, quando o gestor abre o quadro em 26/12/2026, então ele aparece **em dia**, com 30 dias a tirar até 09/03/2027 (o 1º período aquisitivo vai de 10/03/2025 a 09/03/2026, e o prazo para dar termina 12 meses depois). A partir de 08/01/2027 ele passa para **vencem em até 60 dias**.
- [ ] **CA-2** — Dado um colaborador admitido em 01/02/2024 sem Férias, então ele aparece com férias **vencidas** (o concessivo do 1º período terminou em 31/01/2026) e com o 2º período (01/02/2025 a 31/01/2026) a vencer em 31/01/2027.
- [ ] **CA-3** — Dado o mesmo colaborador do CA-2 com 30 dias de Férias marcados em julho de 2025, então o 1º período fica quitado e ele sai de "vencidas".
- [ ] **CA-4** — Dado "Férias em dia até" 31/01/2026 para o colaborador do CA-2, então os dois primeiros períodos contam como quitados e ele aparece em dia.
- [ ] **CA-5** — Dado um colaborador sem data de admissão, então ele aparece em "sem data de admissão" e não conta como vencido.
- [ ] **CA-6** — Dado um dia com jornada esperada de 8 h e batidas somando 10h30, então o dia entra em "mais de 2 h extras" e em "mais de 10 h".
- [ ] **CA-7** — Dado um dia com batidas 08:00–12:30 e 13:00–17:30 (9 h trabalhadas, intervalo de 30 min), então entra em "intervalo curto".
- [ ] **CA-8** — Dado uma saída às 23:00 e a entrada do dia seguinte às 08:00, então entra em "menos de 11 h de descanso".
- [ ] **CA-9** — Dado batidas em 7 dias seguidos, então a pessoa entra em "semana sem folga" uma vez por sequência, no 7º dia.
- [ ] **CA-10** — Dado batidas em 3 domingos seguidos, então o 3º domingo entra em "domingo sem folga".
- [ ] **CA-11** — Dado batidas em 25/12, então o dia entra em "feriado trabalhado".
- [ ] **CA-12** — Dado um dia de Folga ou Férias na escala com batida, então o dia entra em "trabalhou na folga" ou "trabalhou nas férias".
- [ ] **CA-13** — Dado "Marcar férias" com início em 05/01/2027 e 20 dias, então os dias de 05/01 a 24/01 viram Férias na escala, o saldo cai 20 dias e os avisos de escala da 0196 tratam esses dias como descanso.
- [ ] **CA-14** — Dado um usuário sem permissão de Editar o Ponto, quando chama o quadro ou grava admissão/férias passando um id, então recebe "sem permissão".

> O CA-1 traz a conta passo a passo de propósito: confundir o fim do período aquisitivo com o fim do prazo para dar as férias é o erro mais provável.

## 5. Casos de borda

| ID | Caso | Comportamento |
| --- | --- | --- |
| CB-1 | Admissão no futuro | Não gera período; "em dia". |
| CB-2 | Admissão em 29/02 | Aniversário em ano não bissexto cai em 28/02. |
| CB-3 | Mais de 30 dias de Férias num período | O excedente abate do período seguinte (férias antecipadas). |
| CB-4 | Marcar férias por cima de dias que já têm Trabalho/Folga | Substitui; a gaveta avisa antes que os dias são substituídos e, ao gravar, diz quantos foram trocados. |
| CB-5 | Dia com batida sem saída (incompleto) | Não entra em extrapolado nem em intervalo; já aparece como incompleto no Relatório. |
| CB-6 | Turno que passa da meia-noite | Conta no dia da entrada, como no `computePeriod`. |
| CB-7 | Colaborador desligado do ponto no meio do mês | Entra só com os dias até o desligamento. |
| CB-8 | Sem jornada esperada no dia (folga da jornada fixa) | "Mais de 2 h extras" usa jornada 0: qualquer trabalho acima de 2 h no dia de folga entra. |
| CB-9 | Feriado com escala de Trabalho | Continua entrando em "feriado trabalhado": a escala não prova compensação. |
| CB-10 | "Gerar mês 5x2" com "Substituir" num mês com férias | Os dias de Férias ficam; o padrão só preenche o resto. |

## 6. Decisões de design

### D-1 — Duas colunas no perfil do Ponto, não tabela nova

`admissionDate` e `vacationsSettledThrough` (`DATE`, opcionais) em `TimeClockProfile`. Já existe um perfil por colaborador com escopo de empresa e índice; a admissão é um dado do vínculo dele com o ponto. `Member` não foi escolhido porque é o vínculo genérico com a empresa (vale para quem não usa o ponto) e é sincronizado com o NERP.

### D-2 — Férias como tipo do dia da escala, não tabela de férias

`TimeClockShiftKind` ganha `VACATION`. As férias já são "dias em que a pessoa não trabalha", o calendário e a gaveta do dia já existem, e o cálculo do saldo é uma contagem por pessoa. Custo: 30 linhas por período de férias (100 colaboradores = 3.000 linhas por ano), dentro do volume da 0196. Alternativa rejeitada: tabela `TimeClockVacation` (início, fim), que duplicaria a escala e exigiria conferir sobreposição com os dias.

### D-3 — Riscos calculados na hora, sem tabela de alertas

Nada de "ocorrência" gravada: o quadro é sempre o retrato das batidas e da escala de agora. Corrigir uma batida tira o alerta sozinho. Sem retenção para cuidar e sem job.

### D-4 — Limites fixos da CLT, iguais aos da 0196

Os números (2 h extras, 10 h, 44 h, 1 h e 15 min, 11 h, 7 dias, 2 domingos) ficam em `LAW_LIMITS` (`lib/schedule.ts`), o mesmo lugar dos avisos da escala. Não vira configuração por empresa nesta etapa (P-3).

### D-5 — Férias olham "hoje"; jornada e folgas olham o mês do Relatório

Férias vencidas é uma situação atual, não do mês. Jornada e folgas são do período fechado que o gestor está conferindo, como o resto do Relatório.

### O que reaproveita

- `computePeriod` (dias, pares, jornada esperada) para RF-6.
- `TimeClockShift` e a gaveta do dia (0196) para RF-3 e RF-4.
- `LAW_LIMITS`, `mondayOfDateKey`, `isNationalHoliday` e a regra de domingos da 0196 para RF-6 e RF-7.
- `timeClockManagerProcedure` e `findMemberInOrganization` para RNF-1.
- Ficha do colaborador e `MemberPunchesSheet` para RF-8 e RF-9.

## 7. Segurança e privacidade

- Data de admissão e férias são dados de RH: só `canEdit` vê e altera (RNF-1). O colaborador **não** vê as férias dos colegas.
- Nenhum dado sai da empresa: sem exportação, sem envio para terceiros, sem log com dados pessoais.
- Procedures novas recebem `memberId` e sempre conferem a empresa da sessão (CA-14).

## 8. Impacto

- [x] Schema / migration — 2 colunas opcionais em `time_clock_profiles` e o valor `VACATION` no enum `TimeClockShiftKind`. Só acrescenta. Ritual da Regra 11.
- [x] Procedures oRPC — `laborRisks` (mês, `canEdit`), `markVacation` (`canEdit`); `saveShift` aceita `VACATION`; o perfil passa a gravar as duas datas. Hooks em `hooks/use-time-clock-*.ts` (Regra 9).
- [ ] Realtime — não.
- [ ] Automações (Inngest) — nenhuma (RNF-4).
- [ ] Env vars novas — nenhuma.
- [ ] Breaking change — nenhum: sem data de admissão, férias aparecem como "sem data"; o resto só lê.
- [x] Documentação — âncora e guia do Astro para "Riscos trabalhistas" e "Marcar férias" (Regra 21); changelog do `docs/apps-mobile-playbook.md`.

## 9. Plano de testes

| Critério | Tipo | Como verificar |
| --- | --- | --- |
| CA-1 a CA-12, CB-1 a CB-3, CB-6, CB-8, CB-9 | automatizado | Casos nomeados pelo CA na função pura `labor-risks.ts`, no `scripts/time-clock-qa-check.ts`. |
| CA-13, CB-4 | manual | Marcar férias no dev e conferir escala, saldo e avisos. |
| CA-14, RNF-1 | manual (curl) | Sessão sem `canEdit` e id de outra empresa. |
| RNF-3 | manual | Banco de dev com 25+ colaboradores e um mês de batidas. |
| RNF-6 | manual | Celular de 360 px. |

## 10. Riscos e rollback

- **Falsa segurança**: "sem alerta = tudo certo". Mitigação: a nota do RF-10.
- **Histórico de férias fora do sistema**: sem o RF-2, toda empresa nova veria férias vencidas falsas no primeiro dia. O RF-2 resolve, mas depende do gestor preencher; a lista de "vencidas" mostra o atalho para preencher "Férias em dia até".
- **Batidas erradas** geram alertas errados. É o comportamento certo: o alerta leva o gestor a corrigir a batida.
- **Rollback**: o quadro some tirando-o do Relatório; as colunas e o valor do enum ficam sem uso e saem em migration separada (S9). Remover valor de enum no Postgres exige recriar o tipo: só fazer se a funcionalidade sair de vez.

## 11. Perguntas em aberto

- **P-1** — O colaborador deve ver o **próprio** saldo de férias em "Minhas marcações"? Proposta: sim, só o dele, numa segunda etapa.
- **P-2** — Reduzir os 30 dias por faltas injustificadas (art. 130: 24, 18 ou 12 dias)? Exigiria marcar falta justificada ou não. Proposta: não nesta etapa.
- **P-3** — Empresas com convenção diferente (ex.: 12x36) precisam desligar alertas específicos? Proposta: esperar o primeiro caso real antes de criar configuração.

## 12. Changelog da spec

| Data | Autor | Mudança |
| --- | --- | --- |
| 2026-12-26 | Weydson (com Claude) | Criação: quadro de riscos trabalhistas (férias, folgas e jornada pelas batidas), data de admissão, "férias em dia até" e férias na escala. |
| 2026-12-26 | Weydson (com Claude) | Aprovada e implementada. Olhar 21 dias antes do mês (não 6), para os 3 domingos seguidos caberem; CB-4 avisa antes e conta os dias trocados depois de gravar. Trabalhar em folga ou férias com mais de 2 h também entra em "mais de 2 h extras" (a jornada do dia é 0). |
| 2026-12-29 | Revisão da PR 620 | O aviso de domingo saía uma semana atrasado (no 4º). A lei pede folga num domingo a cada 3 semanas, então o 3º seguido já avisa. |
