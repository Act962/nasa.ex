---
id: 0181
titulo: Sync ÓRBITA→NERP coloca na empresa o usuário que já existe no NERP com outro id
dominio: sync
status: implementada
autor: Weydson (com Claude)
criada: 2026-12-13
atualizada: 2026-12-13
branch: feature/W-sync-nerp-usuario-mesmo-email-20261213 (nasaex-wey) · feature/W-sync-usuario-mesmo-email-20261213 (nerp-2)
pr:
peso: leve
---

# 0181 — Sync ÓRBITA→NERP com usuário de mesmo e-mail e id diferente

## 1. Contexto

A sincronização de autenticação replica User → Account → Org → Member do ÓRBITA para o NERP, sempre por `id`
(`src/inngest/functions/sync/replicate-member-to-nerp.ts` → `POST /api/sync/nasa` do NERP).

Quem criou conta no NERP **antes** da sincronização existir tem lá um `id` diferente do ÓRBITA. Para esse
usuário o NERP recebe o User, vê o e-mail já cadastrado com outro id e **pula** (`email_collision`). Em seguida
a Account e o Member procuram o User pelo id do ÓRBITA, não acham e respondem 409 "tente de novo". O Inngest
tenta 5 vezes e desiste: a pessoa nunca entra na empresa do lado do NERP, e cada tentativa gasta execução.

Caso real (13/12/2026): João (`joaogabriel9633@gmail.com`, id ÓRBITA `UYvcc2…`, id NERP `a7Rbwn…`) adicionado à
RP COMERCIAL. A Suellen, criada pela própria sincronização, entrou; ele não.

## 2. Objetivo

Quando o e-mail já existe no NERP com outro id, o membro entra na empresa usando o usuário **local** do NERP,
e a conta (senha/login) do ÓRBITA não é copiada por cima.

### Não-objetivos

- Unificar os ids dos dois sistemas ou migrar usuários antigos.
- O caminho contrário (NERP → ÓRBITA, `src/features/sync/lib/inbound.ts`), que tem a mesma regra de pular por
  e-mail. Fica registrado como próximo passo.
- Remoção de membro (a sincronização só faz upsert).

## 3. Requisitos

### Funcionais

- **RF-1** O ÓRBITA envia `userEmail` junto do Member e da Account (campo opcional; quem não conhece ignora).
- **RF-2** No NERP, Member cujo `userId` não existe, mas cujo `userEmail` existe com outro id, é gravado com o
  `userId` local. A atualização seguinte do mesmo Member (mesmo `id`) continua apontando para o usuário local.
- **RF-3** No NERP, Account cujo `userId` não existe, mas cujo `userEmail` existe com outro id, responde 200
  `skipped: email_collision` e não grava nada (a senha do NERP continua a do NERP).
- **RF-4** Sem `userEmail` (envio antigo) ou sem usuário com aquele e-mail: comportamento de hoje (409, retry).

### Não-funcionais

- Sem tabela nova, sem função Inngest nova. Ordem de deploy indiferente (campo opcional dos dois lados).

## 4. Critérios de aceite

- **CA-1** Usuário com mesmo e-mail e id diferente adicionado a uma empresa no ÓRBITA aparece como membro dela
  no NERP, com o papel do ÓRBITA, ligado ao usuário local.
- **CA-2** A Account desse usuário não é gravada no NERP e a função do Inngest termina sem erro (sem as 5 tentativas).
- **CA-3** Usuário novo (sem conta no NERP) continua sendo criado com o id do ÓRBITA, como hoje.
- **CA-4** Se o usuário local já é membro da empresa no NERP, nada é duplicado (resposta `member_collision`, como hoje).

## 5. Casos de borda

| Situação no NERP | Antes | Depois |
| --- | --- | --- |
| Usuário não existe | cria com id do ÓRBITA | igual |
| Existe com o mesmo id | atualiza | igual |
| Existe com **outro id**, mesmo e-mail | pula user, 409 em account/member, desiste após 5 tentativas | member com id local; account pulada (200) |
| Outro id e já é membro da empresa | nunca chegava aqui | `member_collision`, nada muda |
| Envio antigo sem `userEmail` | 409 | 409 (igual) |
| E-mail diferente nos dois lados | não liga | não liga (não há como saber que é a mesma pessoa) |

## Segurança

- A ligação é só por **e-mail igual**, a mesma regra que o ÓRBITA já usa em `admin/createOrgUser` e nos convites.
- O efeito é **dar** a esse usuário acesso a uma empresa, nunca o contrário: a empresa não passa a ver nada das
  outras empresas dele no NERP.
- A Account do ÓRBITA **não** é copiada por cima do usuário local: ninguém ganha a senha do NERP de outra pessoa
  por ter cadastrado o mesmo e-mail no ÓRBITA.
- A rota continua exigindo a assinatura de sistema (`verifySyncRequest`).

## 9. Riscos e rollback

- Risco: alguém cadastrar no ÓRBITA o e-mail de outra pessoa sem confirmar, e um admin colocar esse e-mail numa
  empresa. A dona real do e-mail no NERP passaria a ver essa empresa. Mesmo risco já aceito no ÓRBITA; não expõe
  dado dela.
- Rollback: reverter o trecho do NERP (o campo extra do ÓRBITA é ignorado).
- Reprocessar quem ficou de fora: reenviar o evento `sync/member.upsert` com o `memberId` (ex.: João na RP COMERCIAL).

## 10. Changelog da spec

- 2026-12-13: criada e implementada nos dois repositórios.
