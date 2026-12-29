---
id: 0196
titulo: Ponto — aba Escala de trabalho (5x2) e ficha do colaborador
dominio: time-clock
status: aprovada
autor: Weydson
criada: 2026-12-26
atualizada: 2026-12-26
branch: feature/W-ponto-escala-de-trabalho-20261226
pr:
peso: completa
---

# 0196 — Ponto: aba Escala de trabalho (5x2) e ficha do colaborador

## 1. Contexto

O Ponto (spec [0164](0164-app-ponto-com-adicional-por-colaborador.md)) guarda, para cada colaborador, uma **jornada fixa por dia da semana** (minutos de segunda a domingo em `TimeClockProfile`). Ela serve para separar hora normal de hora extra no relatório.

Isso não resolve escala de verdade. Numa escala 5x2 do comércio, as folgas mudam de semana para semana ("nesta semana o João folga terça e domingo; na outra, sábado e domingo"), e o gestor precisa definir horário de entrada, saída e intervalo de cada dia. Hoje isso é feito fora do Órbita (papel, planilha, grupo de WhatsApp), e o relatório do Ponto não sabe que terça foi folga: marca hora a menos ou hora extra errada.

A 0164 deixou isso fora de propósito ("Escala/turno com rodízio" nos não-objetivos). Esta spec é essa próxima etapa.

**Enquadramento legal.** Continua sendo controle interno (0164, §1). A escala é uma ajuda de planejamento: a tela avisa quando um dia ou uma semana passa dos limites da CLT, mas **não bloqueia**, porque a convenção coletiva de cada categoria pode mudar esses limites (CLT art. 611-A).

## 2. Objetivo

O gestor monta, num calendário do mês, a escala de cada colaborador (dias de trabalho, horários, intervalo e folgas), gera o mês inteiro a partir de um padrão 5x2 em um clique, vê na hora os avisos de lei, e o relatório do Ponto passa a usar a escala do dia como jornada esperada. Na ficha de cada colaborador, o gestor vê os últimos meses de jornada, folgas e horas extras sem abrir mês por mês.

### Não-objetivos

- Bloquear a escala por regra da lei. São só avisos (D-4).
- Regras da convenção coletiva de cada categoria. Os limites são os da CLT.
- Outras escalas prontas (6x1, 12x36, 4x3). O gerador começa no 5x2; o dia a dia já permite qualquer horário. Outras entram se um cliente pedir (S5).
- Troca de turno pedida pelo colaborador ou aprovação de troca.
- Aviso por push ou WhatsApp quando a escala muda (etapa 2, e passa pela S11 se precisar de Inngest).
- Banco de horas, compensação e DSR em dinheiro (continua fora, como na 0164).
- Cadastro de feriado estadual ou municipal (continua só o nacional, D-6 da 0164).

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | Nova aba **Escala** no Ponto, visível só para quem tem `canEdit` no app (o mesmo "Master" que já vê Equipe e Relatório). Fica no `TabsList` e no `ManagerDock` de `time-clock-page.tsx`. |
| RF-2 | A aba mostra o **calendário do mês**, no visual do calendário da Agenda (`agenda-month-calendar.tsx`), com troca de mês e filtro por colaborador (um, vários ou todos os ativos no ponto). |
| RF-3 | Cada dia mostra, por colaborador, o turno (`08:00–17:48 · intervalo 1h`) ou **Folga**. Feriado nacional aparece marcado no dia. No celular, a visão é uma lista dos dias do mês, não a grade. |
| RF-4 | Tocar num dia abre a edição daquele colaborador naquele dia: **Trabalho** (entrada, saída, intervalo em minutos) ou **Folga**, e **Limpar** (o dia volta a usar a jornada fixa). |
| RF-5 | **Gerar mês 5x2**: o gestor escolhe um ou mais colaboradores, o mês, a entrada, a saída, o intervalo e os **2 dias de folga** da semana (padrão sábado e domingo). Opções de jornada prontas: **8h48 de segunda a sexta (44 h/semana)** e **8h (40 h/semana)**; horário livre também vale. O sistema preenche os dias do mês. |
| RF-6 | O gerador **não sobrescreve** dias já preenchidos, a menos que o gestor marque "Substituir dias já preenchidos". Feriado nacional vira **Folga** por padrão, com opção de tratá-lo como dia normal. |
| RF-7 | **Avisos da lei** (D-4), calculados por colaborador, exibidos no dia e num resumo do mês: (a) mais de 8 h no dia quando a semana passa de 44 h, ou mais de 10 h mesmo com compensação (o 5x2 de 8h48 é compensação semanal do sábado, CLT art. 59 §2); (b) mais de 44 h na semana (segunda a domingo); (c) intervalo menor que 1 h em jornada acima de 6 h, ou menor que 15 min em jornada de 4 a 6 h; (d) menos de 11 h entre a saída de um dia e a entrada do seguinte; (e) semana sem folga de 24 h seguidas; (f) 3º domingo seguido de trabalho, sem folga num domingo em 3 semanas (regra do comércio, Lei 10.101/2000, art. 6º, parágrafo único). |
| RF-8 | Os avisos dizem a regra em linguagem simples e a referência ("CLT art. 66: descanso mínimo de 11 h entre dois dias"). A aba tem uma nota fixa: "Os avisos seguem a CLT. A convenção coletiva da sua categoria pode permitir outros limites." |
| RF-9 | **Relatório**: quando um dia tem escala, a jornada esperada daquele dia é a da escala (saída − entrada − intervalo; Folga = 0). Sem escala, continua a jornada fixa do perfil. |
| RF-10 | **Colaborador vê a própria escala** na aba **Minhas**: os próximos 14 dias, com turno ou folga. Nunca vê a dos colegas. |
| RF-11 | Cada dia guarda quem criou e quem alterou por último, e quando. |
| RF-12 | **Ficha do colaborador** (só `canEdit`), aberta pela aba Equipe: os últimos 6 meses, um por linha, com jornada esperada, horas trabalhadas, horas normais, horas extras, valor das extras, dias trabalhados, folgas da escala e dias escalados sem marcação (faltas). Tocar num mês abre as marcações daquele mês. É calculada na hora a partir das marcações e da escala: nada novo é gravado. |
| RF-13 | **Visão Semana** (padrão quando há 2 ou mais pessoas no ponto; a de Mês continua num seletor): uma linha por colaborador com foto (ou iniciais), nome, cargo e horas da semana; tocar na pessoa abre a ficha. A cor da célula mostra o turno pelo horário de entrada (antes das 11h abertura, até 12h59 intermediário, depois fechamento), sem campo novo. A última linha conta quem está na loja de manhã (entra antes das 13h) e à noite (sai às 19h ou depois) e fica em amarelo quando só 1 pessoa cobre o período numa equipe de 3 ou mais (zero conta como período fechado, como o domingo de shopping que abre às 14h). |
| RF-14 | **Equipe grande** (mais de 8 pessoas visíveis): busca por nome e filtro por cargo no topo da Escala; a Semana agrupa as linhas por cargo (com a contagem de cada grupo); o Mês mostra em cada dia só o resumo ("18 trabalhando · 7 de folga · avisos") e tocar no dia abre a lista daquele dia agrupada por cargo; no "Gerar mês 5x2" botões por cargo marcam ou desmarcam o grupo inteiro. Sem campo novo: o cargo é o que já está no cadastro do colaborador. |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | Toda leitura e escrita filtra por `organizationId` da sessão e confere que o `memberId` pertence à empresa (reaproveitar `findMemberInOrganization`). Colaborador sem `canEdit` só lê os próprios dias, mesmo passando outro id. |
| RNF-2 | Calendário do mês para 30 colaboradores = 1 consulta de escala + 1 de perfis, sem N+1. Gerar o mês para 30 colaboradores = 1 `createMany` (com `skipDuplicates`) ou um lote de `upsert` numa transação só com escritas (Regra 18). |
| RNF-3 | **Sem função ou cron novo no Inngest.** Gerar o mês roda direto na procedure (até ~930 linhas, < 2 s). |
| RNF-4 | Os avisos vêm de uma função pura (`lib/schedule-law-check.ts`), usada pela tela e testável sozinha. |
| RNF-5 | Funciona no celular, a partir de 360 px de largura, seguindo `docs/apps-mobile-playbook.md`. |
| RNF-6 | O "dia" é o do fuso do perfil do colaborador (`TimeClockProfile.timezone`), como nas marcações. |

## 4. Critérios de aceite

- [ ] **CA-1** — Dado um gestor com `canEdit`, quando abre o Ponto, então vê a aba **Escala** com o calendário do mês atual; dado um colaborador sem `canEdit`, a aba não aparece e a procedure da escala da equipe devolve erro de permissão.
- [ ] **CA-2** — Dado o colaborador sem dias preenchidos em janeiro, quando o gestor gera o mês 5x2 com 08:00–17:48, intervalo 60 min e folga sábado e domingo, então os dias úteis ficam como Trabalho 8h48 e os fins de semana como Folga, e o resumo da semana mostra 44 h sem aviso.
- [ ] **CA-3** — Dado um feriado nacional numa quarta, quando o mês é gerado com a opção padrão, então a quarta fica como Folga.
- [ ] **CA-4** — Dado um dia já ajustado à mão, quando o gestor gera o mês de novo sem marcar "Substituir", então esse dia não muda.
- [ ] **CA-5** — Dado um dia com 08:00–19:00 e intervalo 30 min (10h30), então aparecem os avisos de limite do dia e de intervalo menor que 1 h; dado 9 h num dia de uma semana que fecha em até 44 h, só o aviso de intervalo aparece (compensação).
- [ ] **CA-6** — Dado saída às 22:00 numa segunda e entrada às 07:00 na terça, então aparece o aviso de descanso menor que 11 h na terça.
- [ ] **CA-7** — Dada uma semana com os 7 dias como Trabalho, então aparece o aviso "semana sem folga".
- [ ] **CA-8** — Dadas 3 semanas seguidas com domingo como Trabalho, então aparece o aviso de domingo na 3ª semana.
- [ ] **CA-9** — Dada a terça marcada como Folga para um colaborador com jornada fixa de 8 h na terça, quando ele bate ponto 08:00–12:00 nessa terça, então o relatório mostra 4 h extras naquele dia (jornada esperada 0).
- [ ] **CA-10** — Dado um dia sem escala, então o relatório usa a jornada fixa do perfil, exatamente como antes desta spec.
- [ ] **CA-11** — Dado um colaborador sem `canEdit`, quando chama a procedure da escala passando o id de outro colaborador ou de outra empresa, então recebe erro e nada é devolvido; em **Minhas** ele vê só os próprios 14 dias.
- [ ] **CA-12** — Dado um colaborador com marcações e escala nos últimos meses, quando o gestor abre a ficha dele, então cada mês mostra os mesmos totais de horas e extras do Relatório daquele mês, e as folgas e faltas batem com o calendário da Escala.
- [ ] **CA-13** — Dado uma equipe de 5 pessoas com turnos de abertura, intermediário e fechamento, quando o gestor abre a Escala, então vê a semana com uma linha por pessoa (foto e nome), cada célula na cor do turno, e a contagem de manhã e noite por dia.
- [ ] **CA-14** — Dado 25 pessoas no ponto, quando o gestor abre a Escala, então a Semana aparece agrupada por cargo, o Mês mostra o resumo de cada dia e abre a lista do dia ao tocar, a busca por nome filtra as duas visões e o botão de um cargo no "Gerar mês 5x2" marca só aquele grupo.

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | Empresa que nunca usou a escala | Calendário vazio com o botão "Gerar mês 5x2"; relatório igual ao de hoje (CA-10). Nenhum 500. |
| CB-2 | Turno que atravessa a meia-noite (22:00–06:00) | Permitido; a jornada é contada para o dia da entrada (mesma regra do CB-5 da 0164) e o aviso de 11 h usa a saída real no dia seguinte. |
| CB-3 | Saída igual à entrada, ou intervalo maior que o turno | Recusado ao salvar, com mensagem clara. |
| CB-4 | Dois gestores editam o mesmo dia ao mesmo tempo | Vale a última gravação (chave única colaborador + dia); a tela recarrega o dia salvo. Sem registro duplicado. |
| CB-5 | Gerar o mês duas vezes seguidas (duplo clique) | Chave única + `skipDuplicates`: o segundo clique não cria nada novo. |
| CB-6 | Colaborador fora do ponto (`isActive = false`) ou sem perfil | Não aparece no filtro nem no gerador; dias antigos dele continuam guardados. |
| CB-7 | Colaborador removido da empresa | Os dias de escala saem junto (cascata), como o perfil e as regras (D-8 da 0164). As marcações continuam e o relatório antigo volta a usar a jornada padrão do ex-colaborador. |
| CB-8 | Escala alterada num dia que já passou | Permitido para `canEdit`; muda o relatório daquele dia. Fica gravado quem alterou e quando (RF-11). |
| CB-9 | Semana que cruza dois meses | O aviso de 44 h e o de folga semanal olham a semana inteira (segunda a domingo), mesmo que metade esteja no mês anterior. A consulta busca a semana completa nas pontas do mês. |
| CB-10 | Mês com colaborador que entrou no meio | O gerador só preenche a partir do dia de hoje se o gestor escolher "a partir de hoje"; senão, o mês todo. |
| CB-11 | Jornada de 4 h sem intervalo | Sem aviso de intervalo (só acima de 4 h a CLT exige). |

## 6. Decisões de design

### D-1 — Uma tabela nova: um dia de escala por colaborador

- **Escolha**: `TimeClockShift` com `organizationId`, `memberId`, `workDate` (`@db.Date`), `kind` (enum `TimeClockShiftKind`: `WORK` | `OFF`), `startMinute`, `endMinute` e `breakMinutes` (`Int`, minutos do dia; nulos em `OFF`), `createdById`, `updatedById`, `createdAt`, `updatedAt`. Chave única `(memberId, workDate)`; índice `(organizationId, workDate)`. `onDelete: Cascade` no membro e na empresa.
- **Procurado no schema**: `TimeClockProfile` (jornada fixa semanal, 7 colunas), `TimeClockRule` (adicional), `TimeClockPunch` (marcação). Fora do Ponto: `Appointment`/agenda (horário com cliente, não jornada), `WorkflowScheduleClaim` (trava de fluxo). Nenhum guarda jornada por data.
- **Por que não coluna no perfil**: a escala tem um valor por **data**, não por dia da semana. Acrescentar horários às 7 colunas do perfil só cobriria escala igual toda semana, e o rodízio de folgas do 5x2 é justamente o que pediram.
- **Sem `Json`**: horário e intervalo são filtrados, somados e validados, então são colunas tipadas.
- **Volume**: 30 colaboradores × 365 dias ≈ 11 mil linhas/ano por empresa. Retenção: mesma das marcações (5 anos, sem apagar sozinho na etapa 1); sai em cascata com o colaborador.

### D-2 — O padrão 5x2 não é guardado

- **Escolha**: o "Gerar mês" recebe o padrão (horários, intervalo, folgas) e grava os dias. O padrão em si não vira tabela nem `Json`; o formulário já vem preenchido com a jornada fixa do perfil.
- **Descartado**: tabela de "modelos de escala". Seria a segunda tabela para algo que o gestor usa uma vez por mês. Se dois clientes pedirem modelos salvos, entra depois (S5).

### D-3 — A escala só substitui a jornada esperada do dia

- **Escolha**: `computePeriod` recebe um mapa opcional `dataDoDia → minutos esperados`. Quando o dia está no mapa, ele vence `weeklyMinutes[weekday]`; quando não está, nada muda. A hora-base das regras em % da diária (RF-11 da 0164) continua sendo a jornada fixa do perfil, para o valor da hora não mudar de um dia para o outro por causa da escala.
- **Consequência**: quem não usa a escala tem o relatório idêntico ao de hoje (CA-10).

### D-4 — Lei como aviso, não como bloqueio

- **Escolha**: os limites da CLT viram avisos na tela; salvar sempre funciona.
- **Por quê**: convenção e acordo coletivo podem reduzir o intervalo para 30 min (CLT art. 611-A, III), permitir 12x36 e outras escalas. Bloquear impediria escalas legais.
- **Limites usados**: 8 h/dia e 44 h/semana (CF art. 7º, XIII; CLT art. 58), até 10 h/dia com compensação semanal (CLT art. 59 §2); intervalo de 1 h acima de 6 h e 15 min de 4 a 6 h (CLT art. 71); 11 h entre jornadas (CLT art. 66); folga de 24 h seguidas na semana (CLT art. 67; Lei 605/1949); domingo de folga ao menos a cada 3 semanas no comércio (Lei 10.101/2000, art. 6º, parágrafo único).

### D-5 — O aviso de domingo vale para todos, com o texto "no comércio"

- **Escolha**: sem configuração nova na empresa. O aviso (f) aparece para todas, com o texto dizendo que é regra do comércio.
- **Descartado**: campo "empresa do comércio" na organização — configuração nova para um aviso que já se explica sozinho. Ver Pergunta em aberto 1.

### D-6 — Permissão: o "Master" é quem pode Editar o Ponto

- **Escolha**: reaproveitar `timeClockManagerProcedure` (`canEdit` do app Ponto na matriz de Permissões). Nenhuma permissão nova.

### O que reaproveita

| Peça | De onde |
| --- | --- |
| Permissão e procedures base | `src/app/router/time-clock/procedure.ts` |
| Colaborador da empresa | `findMemberInOrganization` (`server/time-clock-data.ts`) |
| Jornada fixa e fuso | `TimeClockProfile` |
| Cálculo do relatório | `lib/compute-period.ts` (ganha o mapa opcional da D-3) |
| Feriados nacionais | `public-calendar/utils/holidays.ts` |
| Visual do calendário | `agenda/components/agenda-month-calendar.tsx` e `agenda-mobile-calendar.tsx` |
| Horário em minutos | `parseClockToMinutes` / `formatMinutesAsClock` já usados no `member-config-sheet.tsx` |

## 7. Impacto

- [x] Schema / migration — 1 model e 1 enum novos, só acrescenta. Ritual da Regra 11 depois de aplicar.
- [x] Procedures oRPC — em `src/app/router/time-clock/schedule.ts`: `listSchedule` (mês, equipe, `canEdit`), `saveShift`, `clearShift`, `generateMonth` (`canEdit`), `listMySchedule` (próprio, 14 dias) e `memberHistory` (ficha, 6 meses, `canEdit`). Hooks em `src/features/time-clock/hooks/use-time-clock-schedule.ts` (Regra 9).
- [ ] Realtime — não.
- [ ] Automações (Inngest) — nenhuma (RNF-3).
- [ ] Env vars novas — nenhuma. A aba aparece para quem já pode Editar o Ponto.
- [ ] Breaking change — nenhum (CA-10).
- [x] Documentação — âncoras e guia do Astro para "Gerar mês 5x2" e "Editar dia da escala" (Regra 21, `astro-guides/lib/guides/ponto.ts`); changelog do `docs/apps-mobile-playbook.md`.

## 8. Plano de testes

| Critério | Tipo | Como verificar |
| --- | --- | --- |
| CA-5, CA-6, CA-7, CA-8, CB-2, CB-9, CB-11 | automatizado | Casos nomeados pelo CA na função pura `schedule-law-check.ts`, rodados por script em `scripts/` (como o `time-clock-qa-check.ts` da 0164). |
| CA-9, CA-10, CA-12 | automatizado | `computePeriod` com e sem o mapa da escala, no mesmo script. |
| CA-2, CA-3, CA-4, CB-5 | manual | Gerar o mês no dev, gerar de novo, conferir no calendário. |
| CA-1, CA-11, RNF-1 | manual (curl) | Procedures com sessão sem `canEdit` e com id de outra empresa. |
| RNF-5 | manual | Celular de 360 px. |

## 9. Riscos e rollback

- **Lei**: o gestor pode achar que "sem aviso = está tudo certo juridicamente". Mitigação: a nota fixa do RF-8 e o texto do Space Help.
- **Relatório muda para quem usa a escala**: é o objetivo, mas pagar extra errado é risco financeiro direto. Mitigação: CA-9/CA-10 e o relatório mostra, no dia, se a jornada veio da escala ou da jornada fixa.
- **Dado de terceiros**: colaborador vê só a própria escala (RNF-1, CA-11).
- **Rollback**: a aba some tirando-a da tela; o relatório volta a ignorar a escala removendo o mapa da D-3. A migration só acrescenta; se a funcionalidade sair, a tabela é removida em migration separada (S9).

## 10. Perguntas em aberto

1. ~~Aviso de domingo só para o comércio?~~ Decidido: vale para todas, com o texto explicando (D-5).
2. O gerador oferece só "8h48 seg–sex" e "8 h seg–sex". Precisa de outra jornada pronta, como 7h20 com sábado meio período?
3. O colaborador deve receber aviso quando a escala dele mudar? (Fica fora desta etapa; com Inngest, passa pela S11.)

## 11. Changelog da spec

| Data | Autor | Mudança |
| --- | --- | --- |
| 2026-12-26 | Weydson (com Claude) | Criada. |
| 2026-12-26 | Weydson (com Claude) | Aprovada. Entrou a ficha do colaborador (RF-12, CA-12) e o aviso de domingo ficou para todas as empresas. |
| 2026-12-26 | Weydson (com Claude) | Implementada na mesma branch. Ajustes: a aba Escala fica só na barra de abas (o menu de baixo do celular tem 4 lugares fixos); no celular a escala é uma lista de dias do mês, não por semana; casos de conferência em `scripts/time-clock-qa-check.ts`; `shiftMonthKey` e `formatMonthLabel` subiram para `lib/zoned-time.ts` (já existiam copiados em dois componentes). |
| 2026-12-26 | Weydson (com Claude) | Aviso de limite do dia corrigido na conferência: o 5x2 de 8h48 é compensação semanal (CLT art. 59 §2) e não avisa; o limite do dia vira 10 h quando a semana fecha em até 44 h. CA-5 ajustado. |
| 2026-12-26 | Weydson (com Claude) | RF-13 e CA-13: visão Semana com foto, cor do turno e contagem de quem está na loja (exemplo de loja de shopping com 5 pessoas). |
| 2026-12-26 | Weydson (com Claude) | RF-14 e CA-14: Escala para equipe grande (busca, filtro e grupos por cargo, mês em resumo, gerar por cargo). |
| 2026-12-29 | Revisão da PR 620 | O aviso de domingo saía uma semana atrasado (no 4º). A lei pede folga num domingo a cada 3 semanas, então o 3º seguido já avisa. |
