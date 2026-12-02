---
id: 0157
titulo: Master e Admin editam o telefone dos membros da empresa
dominio: permissions
status: implementada
autor: João Gabriel
criada: 2026-12-02
atualizada: 2026-12-02
branch: feature/org-telefone-membros-20261202
pr:
peso: leve
---

# 0157 — Master e Admin editam o telefone dos membros da empresa

## 1. Contexto

O FlowAstro reconhece um membro da equipe pelo telefone do cadastro dele (público "Membros", spec 0154) e manda os avisos
para a equipe por WhatsApp nesse número (spec 0156). Na FCS Climatizadores, membros como o Francisco não têm telefone
no cadastro: não são reconhecidos e não recebem aviso. Muitos não sabem ou não têm tempo de abrir o próprio perfil, e
hoje só a própria pessoa consegue colocar o número.

## 2. Objetivo

Quem é Master (`owner`) ou Admin (`admin`) da empresa coloca ou corrige o telefone (WhatsApp) de qualquer membro dela,
direto em Configurações → Membros.

### Não-objetivos

- Telefone por empresa (cada empresa com um número diferente para a mesma pessoa).
- Avisar o membro de que o número dele foi trocado.
- Trocar o número usado pelo ASTRO no WhatsApp (`UserWhatsappBinding`, que tem verificação por código à parte).

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | A aba Membros mostra uma coluna "WhatsApp" para Master/Admin, com botão de editar em cada membro. |
| RF-2 | A edição usa o mesmo campo do perfil (país + número) e grava no mesmo formato (`+55 86999999999`). |
| RF-3 | Número brasileiro com formato errado é recusado com a mesma frase do resto do sistema (`describeWhatsappPhoneProblem`). |
| RF-4 | Apagar o número deixa o cadastro sem telefone. |
| RF-5 | A tela diz que o telefone é da pessoa e vale para todas as empresas dela. |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | O telefone dos colegas só sai do servidor para Master/Admin da empresa (`listMembersDetailed`). |
| RNF-2 | A procedure só altera membro da empresa ativa de quem chama; outro `memberId` devolve 404. |
| RNF-3 | Cada troca fica no log de atividade (`org.member_phone.updated`): quem trocou, de quem, e os 4 últimos dígitos antes e depois. |

## 4. Critérios de aceite

- [x] **CA-1** — Dado um Master, quando salva `+55 86999538570` no membro sem telefone, então `User.phone` passa a ter esse valor e a lista mostra o número.
- [x] **CA-2** — Dado um membro comum (`member`/`moderador`), quando chama `orgs.updateMemberPhone`, então recebe 403 e nada muda.
- [x] **CA-3** — Dado um Master da empresa A, quando passa o `memberId` de um membro da empresa B, então recebe 404.
- [x] **CA-4** — Dado `+55 86899538570` (celular sem o 9), então a procedure recusa com a mensagem do `describeWhatsappPhoneProblem`.
- [x] **CA-5** — Dado um membro comum, a lista de membros não traz o telefone dos colegas.
- [x] **CA-6** — Dado um membro que é Master de outra empresa, quando um Master/Admin desta empresa tenta trocar o telefone dele, então recebe 403 com a orientação de pedir para a pessoa trocar no próprio perfil.
- [x] **CA-7** — Dado `+55 86899538570` no próprio perfil, então `user.updateProfile` recusa com a mesma frase, e a tela mostra o motivo em vez de salvar.

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | Membro está em outras empresas | O número muda para todas (é do usuário). A tela avisa antes de salvar. |
| CB-2 | Admin edita o telefone do Master | Permitido: Admin e Master gerenciam a equipe juntos; o telefone não dá acesso a nada (login é por e-mail). |
| CB-3 | Telefone salvo sem `+` ("5586999538570") | O campo separa o código do país com `splitPhoneCountry` e abre "(86) 99953-8570". Até 11 dígitos é número nacional (Brasil). |
| CB-5 | Alvo é Master de outra empresa | Recusado (403): o número também vale lá, e ninguém de fora deve trocá-lo. Editar o próprio telefone continua permitido. |
| CB-6 | Troca o país com número já digitado | O campo remascara o número para o país novo. |
| CB-4 | Número de outro país | Aceito no formato `+DDI número`; a checagem de formato brasileiro só roda para `+55`. |

## 6. Decisões de design

### D-1 — O telefone continua sendo do usuário, não da empresa

`User.phone` já é o que o FlowAstro, os avisos e o perfil usam. Criar telefone por empresa (coluna em `Member`) exigiria
mudar todos esses leitores e decidir qual vale quando os dois existem, para resolver um caso que ninguém pediu. O custo
aceito: um Master ou Admin de uma empresa muda o número que outra empresa da mesma pessoa vê. Por isso a tela avisa
(RF-5), cada troca fica no log (RNF-3) e quem é Master de outra empresa não pode ter o número trocado por aqui (CB-5),
porque os avisos da empresa dele passariam a ir para um número escolhido por outra empresa. Se isso virar problema real (pessoa em várias empresas com números diferentes), o caminho é `Member.phone`
sobrepondo `User.phone` só na leitura do FlowAstro.

### D-2 — Mesmo formato do perfil

Grava `+DDI número`, como `user.updateProfile`, para o perfil abrir o número certo depois. A comparação do FlowAstro já
normaliza com `normalizeWhatsappPhoneBr`, então o formato salvo não muda o reconhecimento.

### D-3 — Campo de telefone aceita celular com 9 dígitos

Ao testar, o campo do perfil (`ProfilePhoneInput`, reaproveitado aqui) cortava o número em 10 dígitos com `phoneMask`:
"(86) 99953-8570" virava "(86) 9995-3857", outro número. Passou a usar `maskLocalPhone` (canônico em
`src/utils/format-phone.ts`), o que corrige também o perfil. No banco local, todos os telefones `+55` de usuário têm
12 dígitos: em produção, quem salvou celular pelo perfil provavelmente está com o número errado e precisa redigitar.

## 9. Changelog

- 2026-12-02 — criada e implementada; incluída a D-3 (máscara do campo de telefone).
- 2026-12-02 — revisão: bloqueio para Master de outra empresa (CB-5), log da troca (RNF-3), leitura do número salvo
  sem `+` (CB-3), remáscara ao trocar país (CB-6) e mesma checagem no perfil (CA-7).
