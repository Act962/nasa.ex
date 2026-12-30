---
id: 0212
titulo: Comercial — arquivar produto que já está em propostas
dominio: forge
status: aprovada
peso: leve
autor: Weydson (pedido) · Claude (spec)
data: 2026-12-29
relacionadas: [0161]
---

# 0212 — Arquivar produto do Comercial

## 1. Problema

Produto usado em alguma proposta não pode ser excluído: cada item da proposta aponta para ele, e apagar quebraria propostas já enviadas. Hoje a tela só dizia "Erro ao remover produto", e quem quer tirar o produto da lista fica sem saída.

## 2. Proposta

- **Excluir** continua valendo para produto que não está em proposta.
- Produto em proposta: a confirmação mostra **em quantas e em quais propostas** ele está (número, título e situação, até 10, com "e mais N") e oferece **Arquivar** no lugar de excluir.
- **Arquivado** some da lista de produtos, da escolha de produtos nas propostas novas, da busca do Astro e da lista do MCP. As propostas antigas continuam mostrando o item normalmente.
- A lista de produtos ganha o filtro **"Arquivados"**, com o botão **Restaurar**.

## 3. Modelo de dados

Uma coluna em `ForgeProduct`: `archivedAt DateTime?` (nula = ativo), com índice composto `(organizationId, archivedAt)`. Migration só aditiva; produtos que já existem continuam ativos.

## 4. Segurança

- Arquivar, restaurar e listar as propostas do produto conferem a empresa ativa: id de produto de outra empresa responde "não encontrado".
- A lista de propostas do produto mostra só número, título e situação das propostas da mesma empresa.
- Exige a mesma permissão que editar produto.

## 5. Critérios de aceite

- **CA-1** Excluir produto que não está em proposta apaga o produto.
- **CA-2** Excluir produto em proposta mostra a quantidade e a lista das propostas, e não apaga.
- **CA-3** Arquivar tira o produto da lista e da escolha de produtos; a proposta antiga continua com o item.
- **CA-4** "Arquivados" mostra o produto e "Restaurar" devolve ele à lista.
- **CA-5** Produto de outra empresa não pode ser arquivado, restaurado nem consultado.

## Changelog

- 2026-12-29 — criada a partir do pedido do Weydson: "faça um arquivar e um aviso de quantas e quais propostas esse item está".
- 2026-12-30 — revisão do PR #621: proposta ou orçamento em edição continua mostrando o item arquivado que já usa; o Astro e a busca dos formulários não oferecem mais arquivados; SKU de produto arquivado dá aviso claro em vez de erro 500. Importar planilha atualiza o arquivado sem restaurá-lo. Automação que já envia um produto arquivado continua enviando.
