---
id: 0170
titulo: Navegação entre etapas e "Salvar" incompleto da equipe
dominio: form
status: implementada
autor: João Gabriel
criada: 2026-12-07
atualizada: 2026-12-07
branch: claude/form-response-autosave-3814d0
pr:
peso: leve
---

# 0170 — Navegação entre etapas e "Salvar" incompleto da equipe

## 1. Contexto

Bug em produção (formulário "Entrada do Cliente — Implantação Órbita", modo de
etapas automático). O avanço automático rodava a cada render: o "Voltar" para uma
etapa já completa, ou sem obrigatórios, pulava de novo até o fim, e etapas só com
campos opcionais passavam sem o cliente vê-las. O cliente terminou com
obrigatórios em branco e não conseguia voltar a eles. Na tela do lead, a equipe
ficava presa na primeira etapa incompleta (sem botão "Próximo" no modo
automático) e o "Salvar" recusava resposta incompleta.

## 2. Objetivo

Quem preenche consegue voltar ao que falta; quem vê uma resposta pronta anda
livre entre as etapas; a equipe grava resposta incompleta sem disparar o
Direcionamento.

### Não-objetivos

- Mudar a regra de "etapa completa" (continua: obrigatórios preenchidos).
- Mudar o formulário público ou o link do lead para aceitar envio incompleto.

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | No modo automático a etapa avança só quando a pessoa termina de preencher um campo dela; nunca por re-render. |
| RF-2 | O botão "Próximo" aparece também no modo automático. |
| RF-3 | Preenchendo: "Voltar" leva à etapa anterior mais próxima com obrigatório em branco e rola até o campo; sem pendência, volta uma etapa. Etapa aberta pelo "Voltar" não avança sozinha. |
| RF-4 | Vendo resposta existente (equipe ou link do lead): navegação livre, "Voltar" volta uma etapa, "Próximo" não exige preenchimento, sem avanço automático. |
| RF-5 | "Enviar"/"Salvar" com campo inválido abre a etapa do campo e rola até ele. |
| RF-6 | "Salvar" da equipe grava com obrigatório em branco, com `isFinal: false` (lead não é movido, ficha não é finalizada). Completo, `isFinal: true` como antes. |
| RF-7 | CPF/CEP inválido bloqueia qualquer envio, inclusive o "Salvar" da equipe. |
| RF-8 | Retomada de rascunho no modo automático abre na primeira etapa com obrigatório em branco. |

## 4. Critérios de aceite

- [ ] **CA-1** — Modo automático, cliente na etapa 15: "Voltar" com etapa 4 incompleta abre a etapa 4 no campo vazio.
- [ ] **CA-2** — Sem pendência para trás, "Voltar" vai à etapa anterior e permanece nela.
- [ ] **CA-3** — Preencher o último obrigatório e tocar "Próximo" avança uma etapa só.
- [ ] **CA-4** — Equipe abre resposta incompleta pelo lead e navega pelas 15 etapas.
- [ ] **CA-5** — Equipe salva com obrigatório em branco: resposta gravada, lead na mesma etapa do funil.
- [ ] **CA-6** — Equipe salva com CPF inválido: bloqueado com o campo destacado.

## 5. Casos de borda

- Ficha já finalizada salva depois incompleta: continua finalizada (`syncFormRecord` não desfaz `finalizedAt`).
- Respostas antigas que chegaram ao fim incompletas pelo bug: abrem normalmente; o "Voltar" leva ao que falta.

## 9. Riscos e rollback

Mudança só de front, sem migration. Rollback = reverter o PR. Risco: no modo
automático, campo cujo bloco não chama `handleBlur` na edição não dispara o
avanço; o "Próximo" cobre esse caso.

## 10. Changelog da spec

- 2026-12-07 — criada junto com a correção.
