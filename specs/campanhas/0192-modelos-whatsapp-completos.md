---
id: 0192
titulo: Criar, corrigir e excluir modelos do WhatsApp sem ir à Meta
dominio: campanhas
status: aprovada
autor: Claude (pedido do João Gabriel)
criada: 2026-12-23
atualizada: 2026-12-23
branch: feature/flowastro-modelos-whatsapp-completo-20261223
pr:
peso: leve
---

# 0192 — Modelos do WhatsApp completos

## 1. Contexto

A tela de modelos (FlowAstro › Campanhas › Modelos) só cria. Ela confere parte das regras da Meta e mostra o
resto como erro genérico depois do envio (ex.: emoji no cabeçalho). Não há negrito, itálico nem emoji, e para
corrigir, ver o motivo de uma recusa ou excluir, o cliente precisa abrir o Gerenciador do WhatsApp.

## 2. Objetivo

O cliente cria, corrige, duplica e exclui modelos de Marketing e Utilidade sem sair do ÓRBITA, e vê o erro no
campo antes de enviar.

### Não-objetivos

- Carrossel, catálogo, pedido de pagamento, autenticação, pedido de ligação e botão de Flow (mudam também o envio).
- Guardar modelos no nosso banco: a fonte continua sendo a Meta.
- Editar ou excluir modelos pelo MCP.

## 3. Requisitos

| ID | Requisito |
| --- | --- |
| RF-1 | Uma lista única de regras (`template-rules.ts`) vale para a tela, para o servidor e para o MCP. Cada problema aponta o campo. |
| RF-2 | **Erro** (bloqueia) só para regra documentada pela Meta ou recusa já vista em uso. O que a Meta não documenta com número é **aviso** e não bloqueia. |
| RF-3 | Corpo com negrito, itálico, tachado, código, emoji e variável na posição do cursor; variáveis destacadas; prévia formatada. |
| RF-4 | A lista tem busca, filtros, motivo da recusa em português e qualidade. |
| RF-5 | Editar modelo `APPROVED`, `REJECTED` ou `PAUSED`. Nome e idioma não mudam; a categoria de um aprovado também não. |
| RF-6 | Duplicar abre um modelo novo já preenchido. |
| RF-7 | Excluir remove só aquele idioma, com confirmação que avisa do bloqueio do nome por 30 dias. |
| RF-8 | Recusa da Meta aparece com o texto dela, não como erro genérico. |
| RNF-1 | O servidor só edita ou exclui modelo encontrado na WABA do número da própria empresa; id solto do cliente não basta. |
| RNF-2 | Abrir, editar e excluir exigem Ver, Editar e Excluir de Campanhas na matriz de Permissões. No padrão, só o Master exclui; o membro comum não edita. |

## 4. Critérios de aceite

- [ ] **CA-1** — Emoji, `*` `_` `~` `` ` `` ou quebra de linha no cabeçalho mostram erro no campo e impedem o envio.
- [ ] **CA-2** — Corpo que começa ou termina com variável mostra erro; `{{1}}{{3}}` mostra erro e oferece "Renumerar", mantendo os exemplos.
- [ ] **CA-3** — Rodapé com variável e respostas rápidas intercaladas com outros botões mostram erro.
- [ ] **CA-4** — Muitas variáveis para pouco texto mostra aviso e deixa enviar.
- [ ] **CA-5** — Selecionar um trecho e usar Ctrl+B envolve com `*`; repetir desfaz.
- [ ] **CA-6** — Editar um modelo com parte que a tela não conhece (carrossel, Flow, variável nomeada) é recusado, porque a Meta apaga todo componente não reenviado.
- [ ] **CA-7** — Editar modelo com mídia no cabeçalho exige enviar a amostra de novo (a Meta devolve um link, não o código de envio).
- [ ] **CA-8** — Id de modelo de outra empresa responde "Modelo não encontrado".

## 5. Casos de borda

| ID | Caso | Comportamento |
| --- | --- | --- |
| CB-1 | Modelo aprovado editado | Volta para análise. A tela avisa que campanhas, fluxos e lembretes que o usam dependem da nova aprovação. |
| CB-2 | Mais de 200 modelos na conta | A listagem segue as páginas da Meta (até 1.000). |
| CB-3 | Limite de edições (1 por dia, 10 em 30 dias para aprovados) | A Meta controla; a recusa dela é mostrada. |

## 9. Changelog

- 2026-12-23 — criada e aprovada pelo mock.
