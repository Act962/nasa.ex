---
id: 0195
titulo: Permissão "Etiquetas" (quem cria, edita e exclui)
dominio: permissions
status: implementada
autor: Weydson
criada: 2026-12-26
atualizada: 2026-12-26
branch: feature/W-permissions-etiquetas-20261226
pr: Act962/nasa.ex#618
peso: leve
---

# 0195 — Permissão "Etiquetas"

## 1. Contexto

Qualquer pessoa da empresa cria etiqueta: as rotas `tags.*` e `tagGroups.*` só conferem se ela é da empresa. Com a IA do atendimento escolhendo etiqueta pela descrição, etiqueta repetida ou mal escrita vira erro no atendimento. A EN CLINIC pediu que só a gerente crie.

## 2. Objetivo

O Master decide, na matriz que já existe, quem cria, edita e exclui etiquetas. Sem tabela, coluna ou flag nova.

### Não-objetivos

- Restringir quem **aplica** etiqueta no lead (segue `tracking`).
- Etiquetas de tarefa do Workspace.
- Etiquetas que o próprio sistema cria (favorito, integração, catálogo, fluxo pronto).

## 3. Requisitos

| ID | Requisito |
| --- | --- |
| RF-1 | Chave `etiquetas` no catálogo, com Criar, Editar e Excluir. "Ver" não tem efeito: sem enxergar a etiqueta, o chat e o funil quebrariam. |
| RF-2 | Começa liberada para todos os papéis: o deploy não tira acesso de ninguém. |
| RF-3 | O servidor barra na tela, no MCP (`tracking_create_tag`, `tracking_update_tag`, `tracking_archive_tag`) e no Astro (`tag.create` e `create_tag`). |
| RF-4 | Quem não pode criar não vê o formulário nem os atalhos "Criar tag". |
| RF-5 | A IA do atendimento e os fluxos continuam aplicando etiquetas. |

## 4. Critérios de aceite

| ID | Critério |
| --- | --- |
| CA-1 | Empresa sem configuração: membro cria etiqueta como antes. |
| CA-2 | Criar desligado para Single: `tags.createTag` e `tagGroups.create` devolvem FORBIDDEN; `tags.listTags` responde normalmente. |
| CA-3 | Com Criar desligado, a mesma pessoa é recusada pelo MCP e pelo Astro. |
| CA-4 | O Master sempre pode. |

## 5. Changelog

- 2026-12-26: criada e implementada.
