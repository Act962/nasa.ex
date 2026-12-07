---
id: 0171
titulo: Criar, renomear, mover e apagar pastas e arquivos do Nbox pelo MCP do ÓRBITA
dominio: external-ai
status: implementada
autor: João Gabriel
criada: 2026-12-07
atualizada: 2026-12-07
branch: feature/external-ai-mcp-nbox-crud-20261207
pr:
peso: leve
---

# 0171 — Criar, renomear, mover e apagar pastas e arquivos do Nbox pelo MCP do ÓRBITA

## 1. Contexto

A [spec 0148](../nbox/0148-nbox-arquivos-pesados-mcp-e-transferencia.md) deu à IA listar, baixar, enviar arquivo e criar transferência no Nbox. Ela não
organiza: criar pasta, renomear, mover um arquivo de pasta ou apagar exige a tela.

## 2. Objetivo

A IA cria, renomeia e apaga pastas, e renomeia, move e apaga arquivos, com as mesmas regras da tela (pasta restrita,
pasta do sistema, documento da aba Contábil) e a permissão do app Nbox.

### Não-objetivos

- Mover pasta para dentro de outra (a tela também não faz).
- Mexer em transferências e links de envio (seção própria).
- Corrigir as rotas da tela que não conferem o papel no app Nbox (ver Dívida).

## 3. Requisitos

- **RF-1 — Ferramentas novas**:

  | Ferramenta | O que faz | Permissão |
  | --- | --- | --- |
  | `nbox_create_folder` | Cria pasta (na raiz ou dentro de outra) | `nbox.create` |
  | `nbox_update_folder` | Renomeia pasta | `nbox.edit` |
  | `nbox_delete_folder` | Apaga pasta | `nbox.delete` |
  | `nbox_update_item` | Renomeia, muda descrição e etiquetas, move de pasta | `nbox.edit` |
  | `nbox_delete_item` | Apaga arquivo ou link | `nbox.delete` |

- **RF-2 — Regras únicas**: as regras saem das rotas da tela para `features/nbox/server/folder-item-commands.ts`, usado
  pela tela e pelo MCP. Subpasta de pasta restrita nasce restrita; mover para pasta restrita tira o link público; pasta
  do sistema não é renomeada nem apagada; documento da aba Contábil só sai por lá.
- **RF-3 — Confirmação**: apagar pasta e apagar arquivo só gravam com `confirm: true`; sem ele devolvem o resumo.
- **RF-4 — Pasta com subpastas**: apagar pasta com subpasta é recusado com mensagem clara (antes a tela dava erro 500
  pela chave estrangeira). Os arquivos de pasta comum vão para a raiz, como na tela, e o resumo avisa.
- **RF-5 — Transferências fora**: itens e pastas de transferência não são alterados por estas ferramentas.
- **RF-6 — Registro**: toda ação entra no histórico com `(via <nome da IA>)`.

## 4. Critérios de aceite

- **CA-1**: criar pasta dentro de pasta restrita cria pasta restrita; quem não vê pasta restrita é recusado.
- **CA-2**: renomear e mover arquivo aparece em `nbox_list_items`; mover para pasta restrita tira o link público.
- **CA-3**: apagar arquivo sem `confirm` não apaga; com `confirm` apaga o registro.
- **CA-4**: apagar pasta com subpasta é recusado; pasta comum com arquivos é apagada e os arquivos vão para a raiz.
- **CA-5**: pasta do sistema não é renomeada nem apagada; documento da aba Contábil não é apagado.
- **CA-6**: papel sem `edit` ou `delete` no Nbox recebe recusa.

## 5. Decisões

- **D-1 — Extrair as regras em vez de copiar**: as cinco rotas da tela viram chamadas finas dos comandos; o MCP soma o
  escopo da conexão e a permissão do app.

## 6. Dívida e pendências

- As rotas da tela de pasta e arquivo conferem só a empresa, não o papel no app Nbox.

## Changelog

- 2026-12-07 — criada.
- 2026-12-07 — implementada. Na tela, o que antes dava erro 500 agora é recusa clara: pasta-mãe, pasta ou arquivo que
  não existe (404) e pasta com subpasta (400). Arquivo e pasta de transferência são recusados nas rotas de pasta/arquivo
  (a seção Transferências não usa essas rotas). Teste ponta a ponta no banco local: CA-1 a CA-6 passando.
