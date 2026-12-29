# Auditoria de Segurança — 2026-08-18

> **Documento interno.** Registro de vulnerabilidades encontradas na auditoria de `f67796d2` e
> checklist de correção. Faz parte da Fase 0 de [`arquitetura-evolucao-overview.md`](arquitetura-evolucao-overview.md).
>
> **Regra de manutenção:** ao corrigir um item, marque o status na tabela, registre o PR e **não
> apague o item** — o histórico é o que impede a regressão voltar despercebida. Todo item corrigido
> precisa de um teste de integração que falhe se a correção for revertida.

**Legenda de status:** ⬜ não iniciado · 🚧 em andamento · ✅ corrigido (com teste) · ⏭️ descartado (justificar)

---

## Resumo

| Severidade | Itens | Status |
| --- | ---: | --- |
| 🔴 Crítico — explorável anonimamente | 8 | ⬜ 7 · ✅ 1 |
| 🟠 Alto | 8 | ⬜ 6 · ✅ 2 |
| 🟡 Médio | 5 | ⬜ 5 |

**Ponto de partida:** as quatro primeiras (S1–S4) são **horas de trabalho cada** e os templates
corretos já existem no repo. Não dependem do resto do plano nem umas das outras.

**Contexto que agrava:** não existe `middleware.ts` na raiz — nenhuma proteção centralizada, nenhum
header de segurança, nenhum ponto para rate limit global. Cada uma das 925 procedures e 73 route
handlers é responsável por si.

**Ponto positivo verificado:** ✅ **nenhum segredo hardcoded** no código. Buscas por `sk_live|sk_test|pk_*`,
`Bearer <20+>`, `AIza…`, `ghp_…`, `xox[baprs]-`, hex de 40+ chars e `(secret|password|apikey|token) = "<16+>"`
retornaram apenas um placeholder literal (`"sk_test_placeholder"` em `src/lib/stripe.ts:24`, que é
outro problema — ver A4). O `.env` **nunca esteve** versionado no git.

---

## 🔴 Críticos

### S1 — Webhook Asaas credita Stars sem validar assinatura

| | |
| --- | --- |
| **Status** | ⬜ |
| **Arquivo** | `src/app/api/payments/asaas/webhook/route.ts` |
| **Impacto** | **Perda financeira direta.** Stars são moeda interna com custo real (LLM, OCR, Whisper, WhatsApp) |
| **Template de correção** | `src/app/api/stars/webhook/route.ts:131-150` |

O handler não lê nenhum header de assinatura. Cadeia confirmada por leitura:

```
POST anônimo → { event: "PAYMENT_CONFIRMED", payment: { externalReference: "<StarsPayment.id>" } }
  L50  prisma.starsPayment.findUnique({ where: { id: paymentId } })   ← id vem do body
  L74  update({ status: "paid" })
  L80  purchaseTopUp(organizationId, packageId)                       ← CREDITA STARS
  L84  processPaymentPartnerEffects()                                 ← gera comissão de parceiro
```

Única barreira: idempotência por `status === "paid"` (L61). **`payment.value` nunca é comparado a
`starsPayment.amountBrl`** — mesmo com assinatura válida, um valor divergente creditaria o pacote cheio.

**Correção:**

- [ ] Validar a assinatura do webhook Asaas, fail-closed (sem fallback silencioso — ver o comentário
      em `stars/webhook` explicando por que fallback é brecha)
- [ ] Conferir `payment.value` contra `starsPayment.amountBrl` antes de creditar
- [ ] Manter a idempotência existente
- [ ] Modo *log-only* por 24h antes de fail-closed, contando quantas assinaturas seriam rejeitadas
- [ ] Testes: assinatura válida processa · inválida rejeita sem efeito · ausente rejeita · replay é idempotente · valor divergente rejeita

---

### S2 — `DELETE /api/s3/delete` sem autenticação

| | |
| --- | --- |
| **Status** | ⬜ |
| **Arquivo** | `src/app/api/s3/delete/route.ts` (47 linhas) |
| **Impacto** | **Perda de dados irreversível.** Qualquer pessoa na internet apaga qualquer objeto do bucket de imagens |

```ts
export async function DELETE(request: Request) {
  const body = await request.json();
  const key = body.key;                      // sem auth, sem ownership, sem prefixo
  const command = new DeleteObjectCommand({
    Bucket: process.env.NEXT_PUBLIC_S3_BUCKET_NAME_IMAGES,
    Key: key });
  await S3.send(command);
}
```

**Correção:**

- [ ] ⚠️ **Primeiro:** verificar se a rota ainda é usada (item 8 dos abertos). Se não for, **remover**
- [ ] Se for: exigir sessão autenticada + validar que a `key` pertence à organização do usuário
      (prefixo por org ou lookup do registro dono do arquivo)
- [ ] Testes: sem sessão rejeita · sessão de outra org rejeita · dono apaga

---

### S3 — `POST /api/upload-local` anônimo aceitando SVG → stored XSS

| | |
| --- | --- |
| **Status** | ⬜ |
| **Arquivo** | `src/app/api/upload-local/route.ts` (40 linhas) |
| **Impacto** | **Comprometimento de conta.** SVG é HTML executável servido na **mesma origem** → roubo de sessão |
| **Template de correção** | `src/app/api/s3/upload-script-video/route.ts` |

Sem auth. Valida tipo (L18-21) e tamanho (10 MB, L23), mas a allowlist **inclui `image/svg+xml`** e
há bypass explícito por extensão (`|| file.name.endsWith(".svg")`). Servido de `/uploads/<uuid>.svg`.
Também escreve em `public/uploads/` em runtime — efêmero em container.

**Correção:**

- [ ] ⚠️ Verificar se a rota ainda é usada. Se não, **remover**
- [ ] Se for: exigir sessão + remover `image/svg+xml` da allowlist + remover o bypass por extensão
- [ ] Se SVG for requisito real: sanitizar com `isomorphic-dompurify` (já instalado) e servir de
      origem separada ou com `Content-Disposition: attachment`
- [ ] Testes: sem sessão rejeita · SVG rejeitado · extensão `.svg` com MIME falsificado rejeitado · acima do limite rejeitado

---

### S4 — Webhooks Meta e domain-providers sem validação de assinatura

| | |
| --- | --- |
| **Status** | ⬜ |
| **Arquivos** | `src/app/api/integrations/facebook/webhook/route.ts` (268 L) · `.../instagram/webhook/route.ts` (270 L) · `src/app/api/domain-providers/[provider]/webhook/route.ts` (69 L) |
| **Impacto** | Injeção de mensagens no pipeline de conversas; mutação de `NasaPageDomainPurchase` e disparo de Inngest por terceiro |
| **Template de correção** | `src/http/whats-oficial/verify-signature.ts` |

Facebook e Instagram validam `hub.verify_token` no **GET**, mas o **POST não valida
`x-hub-signature-256`**. `domain-providers` não valida nada.

**Correção:**

- [ ] HMAC `x-hub-signature-256` sobre o **raw body** nos POST de Facebook e Instagram, com
      `timingSafeEqual`, fail-closed
- [ ] Autenticação no webhook de `domain-providers` (assinatura do provider ou token dedicado)
- [ ] Modo *log-only* por 24h antes de fail-closed
- [ ] Testes: assinatura válida processa · inválida rejeita · ausente rejeita · corpo adulterado rejeita

---

### S5 — IDOR sistêmico: isolamento multi-tenant quebrado

| | |
| --- | --- |
| **Status** | ⬜ |
| **Escopo** | ~175–190 procedures em `src/app/router/` |
| **Impacto** | **Incidente LGPD.** Leitura e destruição de dados entre clientes |

`requireOrgMiddleware` resolve apenas a **organização ativa da sessão**. Não recebe nem valida
nenhum ID vindo do input. Correlacionar `input.xId` com `context.org.id` ficou 100% a cargo de cada
procedure — e a maioria não faz.

| Situação | Arquivos |
| --- | ---: |
| Usam `requiredAuthMiddleware` | 712 |
| Usam `requireOrgMiddleware` | 391 |
| **Autenticadas sem org** | **321** |
| **Sem org e sem menção a `organizationId`/`orgId`** | **~175–190** |
| Sem nenhum middleware | 231 (63 com `.handler(`) |

No schema, só **80 de 240 models (33%)** têm `organizationId`; não há RLS nem `$extends` global de
tenant. O isolamento é 100% aplicação, sem rede.

**Confirmados por leitura direta:**

| Arquivo | Efeito |
| --- | --- |
| `router/form/delete.ts` | **Apaga formulário de qualquer organização** por ID — ✅ corrigido em 2026-11-30 (lote abaixo) |
| `router/conversation/get.ts` | Lê conversa + lead completo (PII) de qualquer org. `context` é recebido e **nunca usado** |
| `router/status/create.ts` | **Escreve** status em qualquer tracking |
| `router/status/list-status-simple.ts` | Lê status de qualquer tracking |
| `router/column/get-many.ts` | Lê colunas de qualquer workspace — ✅ removido em 2026-12-07 (lote abaixo) |
| `router/leads/delete-file.ts` | **Destrutivo**, sem amarração ao tenant |

O time já suspeitava: existem `scripts/diag-cross-org.ts` e `scripts/seed-cross-org-test.ts` no repo.

**Lotes já corrigidos** (o item segue ⬜ até a varredura completa):

| Data | Arquivos | Efeito que existia | Branch |
| --- | --- | --- | --- |
| 2026-10-23 | `router/payment/entries.ts` → `createPaymentEntryRecord` | Receita aceitava `contactId`, `leadId` e `dunningRuleId` de outra org — a régua mandaria mensagem ao cliente alheio. Agora ignorados | `feature/payment-cobrancas-recorrentes-20261022` |
| 2026-10-26 | `router/integrations/create.ts`, `conect.ts`, `disconect.ts`, `delet.ts`, `list.ts` (helper `owned-instance.ts`) | Criar instância no tracking de outra org (bloqueava a vítima, `trackingId` é único); conectar, desconectar, apagar ou ler instância alheia por id. Agora `requireOrgMiddleware` + posse conferida → `NOT_FOUND`. Testado cross-org no banco local | `feature/payment-cobrancas-recorrentes-20261022` |
| 2026-11-13 | `router/workspace-workflow/get.ts`, `update.ts` (nome e nós), `update-is-active.ts`, `delete.ts`, `execute.ts` (helper `findWorkspaceWorkflowInOrg`) | Ler, editar, ligar/desligar, apagar ou executar automação do workspace de outra org por id. Agora `requireOrgMiddleware` + workflow buscado pelo `workspace.organizationId` → `NOT_FOUND` | `feature/workspace-fix-escopo-automacoes-20261113` |
| 2026-11-13 | `features/payment/server/entries/create-entry.ts` (`dropForeignReferences`), `router/payment/categories.ts` (`createPaymentCategory`) | Lançamento aceitava `categoryId`, `accountId` e `costCenterId` de outra org (tela e Astro); categoria nova aceitava `parentId` de outra org. Agora os ids do lançamento são ignorados com aviso no log e o `parentId` alheio → `NOT_FOUND` | `feature/payment-fix-log-e-escopo-20261113` |
| 2026-11-16 | `router/leads/get-many.ts` (`listLeadsByStatus`), `update-new-order.ts`, `update.ts`, `add-tags.ts`, `router/trackings/add-participant.ts` (helpers em `features/leads/lib/tracking-participant-guard.ts`) | Ler o kanban, arrastar, editar ou etiquetar lead de qualquer funil por id; mover lead para coluna/funil de outra org e ligar tag alheia; **se adicionar como participante ao funil de outra org** (o que furava toda checagem por participante). Agora só participante do funil do lead; coluna do mesmo funil, funil e tags da mesma org → `NOT_FOUND` | `feature/tracking-fix-escopo-leads-20261116` |
| 2026-11-30 | `router/form/get-many-responses.ts` (`listResponse`), `get.ts`, `publish.ts`, `delete.ts` | Listar todas as respostas de um formulário de outra org (CPF, telefone, e-mail, assinatura, arquivos), ler, publicar/despublicar (cobrando Stars da vítima) ou apagar formulário alheio por id. Agora exige org ativa e busca o form com `organizationId` → `NOT_FOUND`. Varredura do resto de `form/` e `form-records/`: as rotas de resposta (`get-response`, `update-response`, `update-response-label`, `cancel-response`, `create-response-for-lead`, `record-form-opening`, `check-existing-lead`) e `update.ts` já conferiam que o usuário é membro da org dona do form (e participante do funil onde a regra existe); `form-records/*` já usa `requireOrgMiddleware` + `organizationId`; `public/*`, `get-response-by-token` e `update-client-signatures` são públicas de propósito (token do lead); `status.ts` (`insightForm`) agrega por `userId`, sem id no input | `feature/form-fix-escopo-empresa-20261130` |
| 2026-12-04 | `router/status/create.ts`, `update.ts`, `update-new-order.ts`, `delete.ts`, `get-referenced-workflows.ts`; `router/trackings/update.ts`, `delete.ts`, `remove-participant.ts`; `router/leads/archive.ts`, `update-action.ts`; `router/tags/update.ts`, `delete.ts`, `purge.ts`; `router/tag-groups/update.ts`, `delete.ts`; `router/reasons/*` (helpers em `features/trackings/server/tracking-org-scope.ts`) | Criar, renomear, reordenar ou apagar coluna de funil alheio; renomear ou arquivar funil de outra org (o cargo era conferido na org ativa, não na dona do funil); remover participante de qualquer funil sem cargo nenhum; mandar lead alheio para a lixeira ou marcá-lo como ganho/perdido; editar, arquivar ou apagar de vez tag e grupo de tags de outra org (e mover tag para grupo alheio); ler e mexer nos motivos de ganho/perda de qualquer funil. Agora funil, coluna, tag, grupo e motivo precisam ser da org ativa; lead exige participar do funil dele (mesma regra do `leads.update`, que vale na visão de várias empresas do chat); criar/editar/reordenar/apagar coluna, editar funil e mexer nos motivos exige participar sem ser VIEWER (ou ser dono/admin/moderador da org) → `FORBIDDEN`; remover participante exige ser dono/admin do funil ou dono/admin/moderador da org, e o último dono não sai. Recurso de outra org → `NOT_FOUND`. Testado cross-org no banco local | `feature/tracking-fix-idor-rotas-20261204` |
| 2026-12-07 | `router/column/create.ts`, `update.ts`, `update-new-order.ts` (helper `resolveWorkspaceWriteAccess` em `features/workspace/server/lib/workspace-access.ts`); `delete.ts`, `get-many.ts`, `list-simple.ts` **removidos** | Criar, renomear ou reordenar coluna de qualquer workspace por id; **apagar coluna de qualquer empresa** (os cards dela ficavam com `columnId` nulo e sumiam do quadro); ler colunas alheias. Agora exige org ativa, coluna/workspace da org e não arquivado (`NOT_FOUND`) e membro do workspace com papel diferente de VIEWER (`FORBIDDEN`), a mesma regra do MCP; owner/admin/moderador da empresa passam mesmo sem ser membro, porque a tela abre qualquer workspace da empresa. A mesma trava (`features/workspace/server/lib/column-write-guard.ts`) entrou em `workspace.createColumn`, `updateColumn` e `deleteColumn`, que só conferiam a empresa. Na reordenação, coluna vizinha de outro quadro → `BAD_REQUEST`. As três rotas removidas não tinham uso: a tela apaga e lista pelo router do workspace (`workspace.deleteColumn`, que já recusa coluna com cards, e `workspace.getColumnsByWorkspace`) | `feature/workspace-idor-colunas-20261207` |
| 2026-12-22 | `router/trackings/add-participant.ts`, `get.ts`, `list-participants.ts` (helper `findReadableTracking` em `features/trackings/server/tracking-org-scope.ts`); ação `tracking.add_participant` do Astro | Membro comum se adicionava, ou adicionava qualquer colega, a qualquer funil da empresa, até como OWNER; ler nome do funil e e-mail dos participantes de outra org por id. Agora adicionar exige ser dono/admin do funil ou dono/admin/moderador da org → `FORBIDDEN`, e o papel OWNER não é mais aceito (mesma regra do MCP); ler exige ser membro da org dona do funil ou participante dele → `NOT_FOUND` | `feature/tracking-order-access-20261222` |
| 2026-12-24 | `router/leads/create-file.ts`, `delete-file.ts`, `list-files.ts` (helper `findLeadForParticipant` em `features/leads/server/lead-file-access.ts`) | Enviar arquivo para lead de outra org (disparando a automação dele), apagar arquivo alheio ou listar os arquivos de qualquer lead por id. Agora só participante do funil do lead, a mesma regra do `leads.update` (vale na visão de várias empresas do chat) → `NOT_FOUND`. Testado com participante, colega da empresa fora do funil e usuário de outra empresa no banco local | `feature/W-leads-arquivos-escopo-empresa-20261224` |

**Pendentes de `leads/`, `trackings/`, `status/` e `tags/`** (varredura de 2026-11-16, ainda ⬜). Recebem id e não conferem acesso:

- **Escrita/remoção**: `leads/add-historic-lead` (também aceita `author` livre), `add-lead-to-first`, `add-lead-to-last`, `create-lead` (devolve lead existente de outra org pelo telefone), `create-lead-with-tags`, `import-lead`, `remove-tags-from-lead`, `update-many-status`, `update-whatsapp-labels`; `trackings/update-idle-automation`.
- **Leitura**: `leads/export-leads` (até 5.000 leads com PII), `list-without-conversation`, `list-historic`, `list-all-attachments`; `status/get-many`, `list-status-simple`; `tags/get-tag-by-lead`, `get-referenced-workflows`, `list-tag-without-widget` (usa `organizationIds` do cliente); `trackings/get-card-appearance`, `get-kanban-appearance`, `get-card-config`, `get-idle-automation`.
- **Só o destino solto**: `leads/merge-leads` (`targetStatusId`), `create-action-by-lead` e `update-action-by-lead` (`responsibles`), `tags/create` (`trackingId`/`tagGroupId`), `leads/update` (`responsibleId`, `orgProjectId`).
- **Outros**: `trackings/list-all-trackings` devolve `apiKey` da instância ao navegador.

**Correção** (item longo da Fase 0 — 1 a 2 semanas):

- [ ] Script que classifica cada uma das ~190 em
      `{escopada-por-org | escopada-por-usuário | pública-intencional | VULNERÁVEL}`
      (partir de `scripts/diag-cross-org.ts`)
- [ ] Revisão humana da classificação — nem toda procedure sem org é falha (preferências de usuário
      são legitimamente escopadas por usuário)
- [ ] Guard de tenancy reutilizável: middleware que recebe o ID do input e valida a posse antes do handler
- [ ] Correção em lotes por domínio, começando pelas **destrutivas**
- [ ] Teste cross-org para **cada** procedure corrigida — "org A acessa recurso de org B → FORBIDDEN".
      Estes são os primeiros testes do projeto e definem o template
- [ ] Alvo de longo prazo: `TenantScope` obrigatório na construção do repositório (§5.3 do overview) —
      torna o esquecimento impossível por omissão, não só improvável

---

### S6 — Endpoints anônimos criam estrutura organizacional

| | |
| --- | --- |
| **Status** | ⬜ |
| **Arquivos** | `src/app/router/integrations/new-nasa-partial.ts:56` · `new-nasa-total.ts:72` (492 L) |
| **Impacto** | DoS de escrita; criação de orgs em massa; vinculação indevida de membro por e-mail |

Usam `base` puro, **sem auth**, input só `{ email }`. Chamam API externa e depois `$transaction`
criando **Organization + Member + Trackings + Status + Tags**. Sem rate limit.

**Correção:**

- [ ] Autenticação ou token de integração dedicado
- [ ] Rate limit persistente por IP e por e-mail
- [ ] Validação Zod do input
- [ ] Testes: sem credencial rejeita · acima do rate limit rejeita

---

### S7 — `POST /api/external/new-lead` público, sem validação, logando PII

| | |
| --- | --- |
| **Status** | ⬜ |
| **Arquivo** | `src/app/api/external/new-lead/route.ts` |
| **Impacto** | Injeção de leads em qualquer org; poluição de funil; **PII em log de produção** |

Sem auth, sem API key, sem assinatura, sem rate limit, sem Zod. Aceita `trackingId`/`statusId`
arbitrários do body e cria `Lead` em qualquer organização. **Linha 11: `console.log(json)`** despeja
nome, telefone e e-mail em stdout.

**Correção:**

- [ ] API key por organização (o `trackingId` deve ser derivado da chave, nunca aceito do body cru)
- [ ] Validação Zod do payload
- [ ] Rate limit
- [ ] **Remover `console.log(json)`**
- [ ] Testes: sem chave rejeita · chave de outra org não injeta no tracking alheio · payload inválido rejeita

---

### S8 — Debug de produção logando payload de cliente

| | |
| --- | --- |
| **Status** | ✅ Corrigido em 2026-09-29 (branch `feature/W-campanhas-disparo-self-service-20260927`, PR a abrir) |
| **Arquivo** | `src/app/api/rpc/[[...rest]]/route.ts:43-66` |
| **Impacto** | Dados de cliente **e segredos** em log; violação de privacidade |

Bloco comentado como `// TEMP debug: log raw body for /api/rpc/nerp/* mutations. Remove after fix.` —
**ativo**. Materializa o body inteiro de toda mutation `/api/rpc/nerp/*` e loga 500 chars sem redação.

**Confirmado em 2026-09-29:** ao salvar a integração do Catálogo online, o log gravou em texto puro a API key de produção do Asaas da loja, o token do webhook e uma senha preenchida pelo autofill do navegador. Qualquer ambiente com esse bloco ativo (inclusive produção) pode ter chaves de lojas no log — trate como vazamento: rotacionar as chaves Asaas salvas por lojas enquanto o bloco esteve ativo e expurgar os logs.

**Correção:**

- [x] Remover o bloco inteiro
- [ ] Trocar por logging estruturado com redação por allowlist quando houver `pino` (Fase 1)

---

## 🟠 Altos

### A1 — 228 `throw errors.X;` sem invocação

| | |
| --- | --- |
| **Status** | ⬜ |
| **Escopo** | 228 ocorrências em `src/app/router/` |

`errors.NOT_FOUND` é uma **função** (Proxy que devolve o construtor). `throw errors.NOT_FOUND;` lança
o objeto-função, que não é `instanceof ORPCError`. **90 casos** convertem 404/403/400/401 em
500 "Something went wrong". Concentração: `leads` 32, `insights` 19, `admin` 17.

- [ ] Codemod `throw errors.X;` → `throw errors.X({ message: "..." })`
- [ ] Regra de lint que impede a forma sem invocação voltar

---

### A2 — Nenhum `middleware.ts`; nenhum header de segurança

| | |
| --- | --- |
| **Status** | ⬜ |
| **Arquivos** | raiz (ausente) · `next.config.ts:47-67` |

`next.config.ts` define apenas `Permissions-Policy`. **Faltam:** `Content-Security-Policy`,
`Strict-Transport-Security`, `X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`.
Sem `middleware.ts`, um `page.tsx` que esqueça `getSession` fica público.

- [ ] Criar `src/middleware.ts` com os headers de segurança
- [ ] Usar como ponto de injeção do request-id (Fase 1)
- [ ] Revisar `images.remotePatterns` — wildcards abertos `*.r2.dev` e `*.t3.storage.dev` permitem
      proxy de bucket de terceiro pelo `/_next/image`

---

### A3 — Três uploads S3 sem auth nem validação de MIME

| | |
| --- | --- |
| **Status** | ⬜ |
| **Arquivos** | `s3/upload/route.ts` (96 L) · `s3/upload-direct/route.ts` (102 L) · `s3/upload-video/route.ts` (71 L) |

Validam tamanho (20 MB / 20 MB / 500 MB) mas **não validam `contentType`** e não exigem sessão. O de
vídeo confia no header `content-length`, controlado pelo cliente.

| Rota | Auth | Tipo | Tamanho |
| --- | :-: | :-: | :-: |
| `s3/upload-script-video` | ✅ | ✅ `video/mp4` | ✅ 16 MB |
| `s3/upload` | ❌ | ❌ | ✅ 20 MB |
| `s3/upload-direct` | ❌ | ❌ | ✅ 20 MB |
| `s3/upload-video` | ❌ | ❌ | 🟡 500 MB via header |
| `upload-local` | ❌ | 🟡 inclui SVG | ✅ 10 MB |
| `s3/delete` | ❌ | — | — |

- [ ] Replicar o padrão de `s3/upload-script-video` nas três: sessão + allowlist de MIME + limite real

---

### A4 — Sem validação de env; 65 de 107 vars ausentes

| | |
| --- | --- |
| **Status** | ⬜ |

Sem `.env.example` (embora `.gitignore:38` tenha a exceção `!.env.example` e dois docs mandem
copiá-lo). Falha silenciosa confirmada: `src/lib/stripe.ts:24` —
`new Stripe(process.env.STRIPE_SECRET_KEY ?? "sk_test_placeholder")` sobe normal e só quebra na
primeira cobrança real, **para o usuário**. `.env` tem `AI_SECRETS_KEY` e `RESEND_API_KEY` duplicados
(o último vence em silêncio).

Contra-exemplos corretos: `features/sync/lib/system-cred.ts:23-35` e `api/stars/webhook/route.ts:137-139`
fazem fail-fast — são 2 de 107.

- [ ] `.env.example` com as 107 vars, sem valores
- [ ] Validação Zod no boot, fail-fast
- [ ] Remover o fallback `?? "sk_test_placeholder"`
- [ ] Remover as chaves duplicadas do `.env`

---

### A5 — `dangerouslySetInnerHTML` com HTML do banco em páginas públicas

| | |
| --- | --- |
| **Status** | ⬜ |
| **Escopo** | 26 ocorrências; 7 de risco confirmado, 7 dependem de sanitização não verificada |

| Arquivo | Conteúdo |
| --- | --- |
| `features/forge/components/public/public-contract.tsx:439,501,603` | `letterheadHeader`, **`contract.content`**, `letterheadFooter` — página pública |
| `features/form/components/public/form-tracking-scripts.tsx:34` | Script analítico por org |
| `features/pages/components/public/page-analytics.tsx:69,99,116` | Script analítico por org |

O projeto **tem** `dompurify` e `isomorphic-dompurify` instalados — o uso é irregular.
`forge/proposal-templates.tsx` já sanitiza corretamente (5 usos via `sanitizeDescription`).

- [ ] Sanitizar os 7 confirmados com o DOMPurify já instalado
- [ ] Auditar os 7 que dependem de sanitização upstream (item 4 dos abertos)
- [ ] Para injeção de script analítico: allowlist de domínios em vez de HTML livre

---

### A6 — Rate limiting quase inexistente

| | |
| --- | --- |
| **Status** | ⬜ |

Um único caso, **in-memory e por instância** (não sobrevive a restart nem escala):
`api/public/booking-chat/route.ts:30-44` (`Map`, 20 req/min).
`api/in-chat/[slug]/identify/route.ts:25` documenta a lacuna: `"TODO: rate-limit por IP"`.
Todos os demais endpoints públicos — **incluindo os de IA, que custam dinheiro por chamada** — são
ilimitados. `base.ts:5` tem a mensagem `"You are being ratee limited"` (typo incluso) sem
implementação correspondente.

- [ ] Rate limit persistente (Redis ou tabela) nos endpoints públicos e de IA
- [ ] Corrigir a mensagem de `BAD_REQUEST` em `base.ts` — hoje diz rate limit para qualquer 400
- [ ] ⚠️ Verificar se há rate limit em proxy/edge antes de implementar (item aberto)

---


### A7 — Insights aceitava IDs de empresa sem conferir se o usuário é membro

| | |
| --- | --- |
| **Status** | ✅ corrigido em `feature/W-orbita-melhorias-ui-ux-20261001` |
| **Arquivos** | `src/app/router/insights/{get-apps-insights,funnel/get,status-conversion/get,lead-rescue/list,lead-origin/get,tracking-performance/get}.ts` |
| **Impacto** | **Vazamento entre empresas.** Qualquer usuário logado lia números de outra empresa passando o ID dela em `organizationIds` |
| **Correção** | `resolveInsightsOrganizationIds` (`src/app/router/insights/resolve-insights-organizations.ts`): só valem empresas de que o usuário é membro; sem seleção, todas as dele (mesmo critério do relatório do Tracking) |

### A8 — Menus de botões do atendimento lidos e alterados sem conferir a empresa

| | |
| --- | --- |
| **Status** | ✅ corrigido em `feature/workflows-simulador-visual-20261010` ([Act962/nasa.ex#454](https://github.com/Act962/nasa.ex/pull/454)) |
| **Arquivos** | `src/app/router/ia/{list,create,update,delete}-ai-button-preset.ts` |
| **Impacto** | **Alteração entre empresas.** Qualquer usuário logado listava, criava, editava, ligava ou apagava o menu salvo de qualquer funil pelo id; esse menu é o texto enviado aos clientes da empresa no WhatsApp |
| **Correção** | `canAccessTrackingMenus` / `canAccessMenu` (`src/app/router/ia/button-preset-access.ts`): só membro da empresa dona do funil. Quem não é membro recebe a mesma resposta de id inexistente; a listagem devolve vazio |

### A9 — MCP alterava dados contra as permissões no Tracking, Workspace e Jornada; relatório salvo lido sem login

| | |
| --- | --- |
| **Status** | ✅ corrigido em `feature/W-ponto-escala-de-trabalho-20261226` (spec 0201, Etapa 1), PR a abrir |
| **Arquivos** | `src/features/external-ai/server/mcp/mcp-guard.ts`, `tracking-mcp-tools.ts`, `workspace-mcp-tools.ts`, `src/app/router/insights/saved-reports/get-saved-report.ts` |
| **Impacto** | **Permissão contornada pela IA.** Pelo MCP, quem participava do funil ou do workspace criava, mudava e excluía mesmo com a ação desligada pelo Master. Separado: `getSavedReport` devolvia qualquer relatório do Insights pelo id, sem login nem empresa |
| **Correção** | Porteiro único do MCP: confere a exceção configurada no Tracking/Workspace/Jornada, aplica "Pelo MCP: só consultar" e registra toda alteração nas Atividades. `getSavedReport` exige login e filtra pela empresa ativa. Tracking, Chat, Formulários e Workspace: a tela também passou a conferir, por recurso (Etapa 2) |

## 🟡 Médios

| # | Item | Arquivo | Ação |
| --- | --- | --- | --- |
| M1 | `victimIdsArr` — concatenação de input do usuário em literal de array Postgres. **Atualmente não usada** nas queries (que são parametrizadas), mas é bomba-relógio | `router/tags/merge-duplicates.ts:92` | ⬜ Remover a variável |
| M2 | Webhook Uazapi autentica por `json.token` do body contra `WhatsAppInstance.apiKey` — sem HMAC, sem comparação em tempo constante. 762 linhas, 51 commits em 6 meses | `api/chat/webhook/route.ts:443,463,476` | ⬜ Migrar para HMAC ou, no mínimo, `timingSafeEqual` |
| M3 | `CRON_SECRET` comparado com `!==` (não timing-safe) e ausente do `.env` | `api/cron/delete-archived-trackings/route.ts:9` | ⬜ `timingSafeEqual` + adicionar ao `.env.example` |
| M4 | Rotas admin com `catch` genérico devolvendo `401` para qualquer erro — mascara 500 reais | `api/admin/popup-templates/route.ts:17` e irmãs | ⬜ Diferenciar erro de auth de erro interno |
| M6 | ASTRO: consultas em código do Financeiro (resumo, pago no mês, contas, vencimentos) e o ciclo guiado de lançamento checavam só a matriz de permissões, não o acesso próprio do Financeiro (`PaymentAccess`). Um membro sem acesso à tela recebia os totais pelo chat. Achado pela bateria do ASTRO (F2-12/F7-01), fora da auditoria original | `features/astro/queries/registry.ts`, `features/astro/actions/permission-gate.ts` | ✅ Corrigido na branch `feature/W-astro-commander-20260925` (PR pendente): mesma checagem da tela, antes de qualquer consulta ou pergunta |
| M5 | Estado WebAuthn em `Map` de módulo — com >1 instância, registro e finalização caem em processos diferentes | `router/payment/access.ts:52-55` | ⬜ Mover para Redis/tabela ⚠️ severidade depende da topologia |

---

## Itens verificados e considerados OK

Registrados para não serem re-auditados sem motivo:

| Item | Veredito |
| --- | --- |
| Segredos hardcoded | ✅ **Nenhum.** Único hit é o placeholder literal em `stripe.ts:24` |
| `.env` no git | ✅ Nunca esteve versionado; `.gitignore` correto |
| SQL raw (53 ocorrências) | ✅ Tagged templates parametrizados pelo Prisma. Os 2 `$executeRawUnsafe` (`tags/merge-duplicates.ts:93,102`) usam parâmetros posicionais — seguros. Ressalva em M1 |
| Webhook Stripe (cursos e Stars) | ✅ `constructWebhookEvent` com secret dedicado; o de Stars **sem fallback**, com justificativa comentada |
| Webhook WhatsApp Oficial (Meta) | ✅ HMAC sobre raw body, `timingSafeEqual`, fail-closed |
| Webhook Inngest | ✅ `serve()` do SDK com signing key própria |
| Sync NERP / Comments | ✅ HMAC `SYNC_SHARED_SECRET` + header `x-sync-api-key` |
| `api/pusher/auth` | ✅ Allowlist explícita de canais privados, documentada inline |
| `api/s3/upload-script-video` | ✅ Auth + MIME + tamanho — é o template |
| `api/health` | ✅ `SELECT 1` com timeout de 2s |
| `src/lib/auth.ts` (387 L) | ✅ better-auth com `useSecureCookies` por ambiente, `trustedOrigins`, `databaseHooks` best-effort |
| Middleware admin | ✅ Re-lê `isSystemAdmin` do banco com comentário "do not trust session cache" |
| Prisma em componentes React de feature | ✅ **Zero** — a fronteira client/server nos componentes está intacta |

---

## Changelog

| Data | O quê |
| --- | --- |
| 2026-08-18 | Registro inicial. 8 críticos, 6 altos, 5 médios, a partir da auditoria de `f67796d2`. Todos os itens 🔴 confirmados por leitura direta do código. Nenhuma correção aplicada. |
| 2026-09-29 | S8 corrigido: bloco de debug removido depois de gravar em log a API key do Asaas de uma loja durante teste de PIX real. Pendentes: logging com redação e rotação das chaves expostas. |
| 2026-09-26 | M6 adicionado e corrigido (vazamento do Financeiro pelo ASTRO para membro sem acesso), achado pela bateria de testes do ASTRO. |
| 2026-10-01 | A7 adicionado e corrigido (Insights lia dados de qualquer empresa pelo ID), achado ao auditar os filtros do Insights. |
| 2026-10-11 | A8 adicionado e corrigido (menus de botões do atendimento sem conferência de empresa), achado ao implementar a trava do modelo de atendimento (spec 0097). |
| 2026-12-07 | S5: lote das rotas de coluna do workspace (`router/column/`), achado no CRUD do Workspace pelo MCP (spec 0169). |
| 2026-12-27 | A9 adicionado e corrigido (MCP contra as permissões no Tracking/Workspace/Jornada e `getSavedReport` sem login), achado na spec 0201. |
