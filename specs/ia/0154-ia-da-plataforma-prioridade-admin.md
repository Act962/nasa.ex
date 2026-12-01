---
id: 0154
titulo: Escolher pelo Admin qual IA a plataforma usa, com prioridade e circuit breaker
dominio: ia
status: implementada
autor: João Gabriel (com Claude)
criada: 2026-11-30
atualizada: 2026-11-30
branch: feature/ia-provedor-padrao-admin-20261130
pr:
peso: completa
---

# 0154 — IA da plataforma: prioridade, chaves e circuit breaker no Admin

## 1. Contexto

A auditoria de 2026-11-30 mostrou que as funções de IA não seguem uma regra única para a chave da plataforma:

- uma parte passa pelo roteador central (`features/ia/lib/router`) e respeita a ordem do catálogo;
- uma parte (`resolveAiFor`) usa provedor e modelo fixos no código e só troca pela chave da empresa;
- uma parte chama `openai(...)`, `google(...)` ou lê `process.env.OPENAI_API_KEY` direto (Gatilhos, atendimento do WhatsApp, trafeGO, chat de agendamento, formulários, extrações com Claude).

Resultado: trocar o provedor da plataforma exige deploy e mudança em ~30 arquivos, e quando a OpenAI cai ou fica sem crédito boa parte do sistema para junto. Hoje a plataforma tem chave de **OpenAI** e **Anthropic**.

## 2. Objetivo

O admin do sistema define, numa tela, as chaves da plataforma e a ordem de uso das IAs (arrastando); toda função de texto/visão usa a primeira IA disponível dessa ordem e troca sozinha para a próxima quando a anterior falha seguidamente.

### Não-objetivos

- Chamada de voz, voz do Astro, transcrição de áudio/vídeo e geração de imagem **continuam na OpenAI**: a Anthropic não oferece esses serviços. Eles só passam a ler a chave OpenAI do painel.
- Chave da empresa (Satélites, preferências de IA, chave própria do tracking) continua na frente da chave da plataforma — nada muda para quem traz a própria chave.
- Comando NASA (Explorer) e imagem do Planner usam só chave da empresa e ficam como estão.
- Não troca de provedor **no meio** de uma resposta transmitida (streaming).
- Não reescreve prompts; o ajuste fino por provedor é tarefa separada.
- Não grava o estado do circuit breaker no banco (D-4).
- Busca na web dos Gatilhos continua só em Google e OpenAI (a busca do Claude não entra na cascata); passa a ler as chaves do painel.
- Assistente de IA dos formulários (`features/form/lib/google-ai.ts`) fica como está: roda no navegador lendo variável do servidor e não funciona hoje. Correção é tarefa separada.

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | Painel "IA da plataforma" em Admin → Créditos de IA, só para admin do sistema (`requireAdminMiddleware`), porque guarda chaves. |
| RF-2 | Lista das IAs (OpenAI, Anthropic, Google) com arrastar para ordenar e liga/desliga por IA. A ordem salva é a prioridade de uso da chave da plataforma. |
| RF-3 | Cada IA tem campo de chave. Salvar grava cifrado; a tela mostra só os 4 últimos caracteres e a origem (painel, variável de ambiente ou nenhuma). Dá para remover a chave do painel e voltar à do ambiente. |
| RF-4 | Chave do painel vale antes da variável de ambiente; sem chave no painel vale a variável (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GOOGLE_GENERATIVE_AI_API_KEY`/`GEMINI_API_KEY`). |
| RF-5 | Roteador (`resolveModels`) ordena os candidatos da chave da plataforma pela ordem do painel e descarta IA desligada. |
| RF-6 | `resolveAiFor` passa a tratar provedor/modelo do código como **nível** (rápido, esperto, profundo): na chave da plataforma usa a primeira IA disponível da ordem; se ela for a mesma do código, mantém o modelo do código. |
| RF-7 | Funções que chamavam provedor direto passam a usar `resolveAiFor` (lista na seção 7). |
| RF-8 | Circuit breaker por IA e origem de chave: abre depois de 3 falhas de disponibilidade em 60 s; aberto, a IA é pulada; após o tempo de espera deixa passar uma tentativa; sucesso fecha, falha reabre com espera dobrada (60 s → 10 min no máximo). |
| RF-9 | Toda chamada feita com modelo do roteador alimenta o breaker sozinha (middleware), sem código em cada função. |
| RF-10 | Painel mostra o estado do breaker de cada IA (fechado, aberto até HH:MM, testando) e permite fechar na mão. |
| RF-11 | Serviços só-OpenAI (RF de não-objetivo) usam a chave OpenAI resolvida por RF-4. |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | Ler a configuração não pode custar uma consulta por chamada de IA: cache de 30 s no processo. |
| RNF-2 | Falha ao ler a configuração ou decifrar chave nunca derruba a IA: cai no comportamento antigo (variáveis de ambiente, ordem do catálogo). |
| RNF-3 | Sem configuração salva, o comportamento é idêntico ao de hoje (ordem OpenAI → Google → Anthropic, chaves do ambiente). |
| RNF-4 | A chave nunca volta inteira para o navegador nem aparece em log. |

## 4. Critérios de aceite

- [ ] **CA-1** — Sem nada salvo no painel, `resolveAiFor({provider:"openai", modelId:"gpt-4o-mini"})` devolve OpenAI `gpt-4o-mini` com chave do ambiente.
- [ ] **CA-2** — Ordem `[anthropic, openai]` salva: a mesma chamada devolve Anthropic no modelo do mesmo nível (`claude-haiku-4-5`).
- [ ] **CA-3** — Ordem `[anthropic, openai]` e o breaker da Anthropic aberto: devolve OpenAI `gpt-4o-mini`.
- [ ] **CA-4** — Três falhas de disponibilidade da Anthropic em 60 s abrem o breaker; a 4ª chamada já vai para a OpenAI.
- [ ] **CA-5** — Depois do tempo de espera, uma chamada testa a Anthropic; sucesso fecha o breaker.
- [ ] **CA-6** — Erro de conteúdo/validação (ex.: 400 por prompt inválido) não conta para o breaker.
- [ ] **CA-7** — Chave salva no painel é usada em vez da variável de ambiente; removida, volta a variável.
- [ ] **CA-8** — A API do painel nunca devolve a chave inteira (só os 4 últimos).
- [ ] **CA-9** — Empresa com chave própria ligada num recurso continua usando a própria chave, independentemente da ordem.
- [ ] **CA-10** — Desligar todas as IAs no painel é recusado (precisa ficar ao menos uma).

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | `AI_SECRETS_KEY` ausente | Painel recusa salvar chave e explica; ordem ainda pode ser salva; chaves do ambiente seguem valendo. |
| CB-2 | Chave do painel não decifra (trocaram `AI_SECRETS_KEY`) | Ignora a chave do painel com aviso no log e usa a do ambiente. |
| CB-3 | Todas as IAs com breaker aberto | Tenta mesmo assim na ordem do painel (melhor tentar do que não responder), como já é com crédito esgotado. |
| CB-4 | IA da ordem sem chave nenhuma | É pulada; a próxima assume. |
| CB-5 | Nenhuma IA com chave | Mesmo erro de hoje (`MissingPlatformAiKeyError` / `NoAiProviderError`). |
| CB-6 | Duas instâncias do container | Cada uma tem o próprio breaker e o próprio cache; a troca no painel chega à outra em até 30 s. |
| CB-7 | Restart | Breaker começa fechado; a primeira rajada de falhas reabre. |
| CB-8 | Recurso exige visão e a primeira IA não tem modelo com visão no nível | Pula para a próxima que tem. |
| CB-9 | Streaming que falha depois de começar | Conta como falha no breaker, mas a resposta em curso não troca de IA. |

## 6. Decisões de design

### D-1 — Colunas em `RouterPaymentSettings`, não tabela nova
Já é a linha única de configuração da plataforma para IA (preço e modelos do Astro, spec 0055). Ordem é `String[]`; chave cifrada é uma coluna `String?` por IA. Descartado: tabela `PlatformAiProvider` — três linhas fixas não têm ciclo de vida próprio; e `Json` para as chaves — o dado é lido e validado por IA.

### D-2 — Chave do painel na frente da variável de ambiente
Permite trocar chave sem deploy. A variável continua como reserva: um deploy sem nada salvo funciona como hoje (RNF-3). Cifrada com `AI_SECRETS_KEY` (`src/lib/crypto.ts`), dado autenticado `platform:<ia>`.

### D-3 — Provedor do código vira "nível"
Cada ponto de chamada já sabe o tamanho da tarefa pelo modelo que usava (`gpt-4.1-nano` = rápido, `gpt-4o-mini` = esperto, `gpt-4o` = profundo). Converter isso em nível e escolher a IA pela ordem do painel evita reescrever 30 chamadas e mantém o modelo de hoje quando a primeira IA da ordem é a mesma de sempre.

### D-4 — Breaker em memória do processo, por instância
É o padrão do circuit breaker: cada instância observa as próprias falhas e se protege na hora. Gravar no banco a cada falha poria uma escrita no caminho de toda chamada de IA justamente quando o sistema está degradado. Custo aceito: com duas instâncias, cada uma precisa ver as próprias 3 falhas (no máximo 6 chamadas falhas a mais). O painel diz que o estado é "desta instância". O controle de crédito esgotado (`provider-exhaustion.ts`) já segue o mesmo padrão.

### D-5 — Breaker alimentado por middleware do AI SDK
`buildLanguageModel` embrulha o modelo com `wrapLanguageModel`; sucesso e falha de `doGenerate`/`doStream` alimentam o breaker. Assim nenhuma função precisa lembrar de registrar falha. Descartado: registrar no `runWithFallback` — só uma minoria das chamadas passa por ele.

### D-6 — Sem feature flag
Sem configuração salva o comportamento é o de hoje (RNF-3); a troca só acontece quando o admin muda a ordem. Um flag manteria dois caminhos de chave sem ganho.

### D-7 — O que conta como falha
Conta: indisponibilidade, limite de taxa, cota/crédito, timeout, 5xx e chave inválida (401/403). Não conta: erro de validação, conteúdo recusado, 400 de parâmetro. Mesmo critério de `isAvailabilityError`, ampliado para 401/403/5xx.

## 7. Funções migradas (RF-7)

| Função | Antes | Depois |
| --- | --- | --- |
| Atendimento IA do WhatsApp sem chave própria (`tracking-chat-ai/lib/model.ts`) | `openai(...)` + env | roteador, nível esperto |
| Tags por transcrição, rascunho do atendimento, roteiro | `openai`/`google` direto | `resolveAiFor` |
| Nós de IA dos Gatilhos (`agent-executors/ai.ts`) | exige `OPENAI_API_KEY`, Gemini como reserva | `resolveAiFor` com a ordem do painel |
| trafeGO: assistente, textos, rascunho, recomendações, avaliação | `openai(...)` + env | `resolveAiFor` |
| Chat público de agendamento | `google(...)` | `resolveAiFor` |
| Extração de marca, guia, orçamento, logo, evento por imagem | Anthropic direto | `resolveAiFor` (visão quando há imagem) |
| Extração de documentos do financeiro | env próprio | chave da plataforma do painel, na ordem do Admin |
| Reserva dos nós de IA dos Gatilhos | sempre Gemini | próxima IA da ordem (`pickReserveModel`) |
| Modelo ÓRBITA do Astro | sempre `gpt-4o-mini` | equivalente da primeira IA da ordem (`resolveOrbitaPlatformModel`) |
| `src/lib/anthropic-key.ts` | helper só-Anthropic | apagado; substituído por `features/ia/server/resolve-task-model.ts` |
| Transcrição, voz, chamadas, TTS | `OPENAI_API_KEY` | chave OpenAI do painel (só OpenAI) |

## 8. Plano de teste

Não há runner de teste instalado (CLAUDE.md, regra 20). Os CAs 1–6 são verificados por `scripts/verify-ai-platform-priority.ts` (sem rede e sem banco: configuração simulada e chaves falsas):

    pnpm tsx --require ./scripts/_setup-server-only.cjs scripts/verify-ai-platform-priority.ts

CA-7 a CA-10 se verificam no painel em dev, depois de aplicar a migration `20261130120000_platform_ai_priority`.

## 9. Changelog

- 2026-11-30 — criada.
- 2026-11-30 — verificada em dev (banco local): CA-7, CA-8 e CA-10 no painel; breaker de ponta a ponta pelo assistente do trafeGO com chaves falsas (3 recusas da Anthropic abriram o breaker e a 4ª chamada foi para a OpenAI); "Voltar a usar agora" fecha o breaker. Arrastar verificado em um movimento (o painel do navegador estava oculto).
- 2026-11-30 — implementada. RF-1 passou a exigir admin do sistema (guarda chaves). Trafego: a chave da agência agora vem antes da chave da plataforma (antes a `ANTHROPIC_API_KEY` do servidor vencia a da agência). Sem ordem salva, `resolveAiFor` passa a tentar as outras IAs com chave quando a do código não tem chave (antes lançava erro).
