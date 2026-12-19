---
id: 0184
titulo: Condição por data no FlowAstro
dominio: workflows
status: implementada
autor: Weydson Lima
criada: 2026-12-17
atualizada: 2026-12-17
branch: feature/W-flowastro-condicao-por-data-20261217
pr:
peso: leve
---

# 0184 — Condição por data no FlowAstro

## 1. Contexto

O bloco Condição do FlowAstro ([spec 0139](0139-fluxo-de-atendimento.md)) sabe o dia da semana e a hora, mas não a data.
Supermercados (primeiro caso: RP COMERCIAL) mandam o encarte do dia pelo fluxo e o encarte vale só naquela data: com
"sexta-feira" o mesmo encarte voltaria na sexta seguinte, e não dá para ter 2 encartes na sexta e 1 no sábado.

## 2. Objetivo

A Condição ganha o campo **"Data ao passar por aqui"**, com "Entre" e "Fora de" uma faixa de datas (as duas pontas
valendo; um dia só = início e fim iguais), no fuso de São Paulo, como dia e hora.

### Não-objetivos

- Tela própria de encartes com calendário (tabela nova). Só se a condição ficar pequena para o uso.
- Datas que se repetem todo ano.

## 3. Requisitos

- Valor gravado como `["AAAA-MM-DD", "AAAA-MM-DD"]` no `value` da regra; texto `"AAAA-MM-DD"` vale como um dia só.
- Data inválida ou vazia: a regra é falsa (mesma regra das outras: não segue por engano).
- Início depois do fim: as pontas são trocadas.
- Editor: dois campos de data ("até"), começando no dia de hoje; resumo do bloco mostra "18/12/2026" ou "18/12/2026 até 20/12/2026".
- MCP do FlowAstro (`flowastro_get_block_catalog`) descreve o campo novo.

## 4. Dados e compatibilidade

Sem migration e sem tabela: o `value` da regra já aceita lista. Fluxos antigos não têm regra `date` e não mudam.

## 5. Segurança

Nada de dado novo nem permissão nova: a regra só compara a data de hoje com a do próprio fluxo da empresa.

## 6. Critérios de aceite

- **CA-1** Regra 18/12 a 18/12 é verdadeira em 18/12 e falsa em 19/12 (horário de São Paulo).
- **CA-2** Regra 18/12 a 20/12 é verdadeira em 19/12; com as pontas invertidas, também.
- **CA-3** Data inexistente (30/02) ou vazia deixa a regra falsa.
- **CA-4** "Fora de" inverte o resultado.

## Changelog

- 2026-12-17 — criada e implementada.
