---
id: 0168
titulo: Aviso da agenda com quem recebe e texto escolhidos pela empresa
dominio: agenda
status: implementada
autor: João Gabriel
criada: 2026-12-07
atualizada: 2026-12-07
branch: feature/agenda-avisos-destinatarios-20261207
pr:
peso: leve
---

# 0168 — Aviso da agenda com quem recebe e texto escolhidos pela empresa

## 1. Contexto

A spec 0167 criou o aviso à equipe quando o cliente marca, remarca ou cancela. Ele vai para os **responsáveis da
agenda**, mas nenhuma tela edita essa lista: ela guarda só quem criou (ou duplicou) a agenda. Na ÓRBITA HUB, o aviso
da Agenda do Weydson iria para quem a criou, que pode não ser o Weydson. O texto também é fixo.

## 2. Objetivo

Na aba "Avisos" da agenda, a empresa escolhe quem recebe o aviso e, se quiser, escreve o texto dele com variáveis.

### Não-objetivos

- Telefones digitados à mão (fora da empresa): só membros.
- Texto diferente por evento (marcou, remarcou, cancelou): um texto só, com `{{evento}}`.
- Título do aviso editável: continua "Novo agendamento · Lead" etc.

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | "Quem recebe" lista os membros da empresa; os marcados são gravados em `AgendaResponsible` (a tabela que já existe). Nenhum marcado: vale a regra da 0167 (responsável pelo lead, depois administradores). |
| RF-2 | O servidor recusa quem não é membro da empresa. Só dono, administrador ou moderador muda a lista (ela também libera apagar agendamentos); para os outros, ela aparece só para leitura. |
| RF-3 | "Mensagem do aviso" (até 1.000 caracteres, coluna `Agenda.noticeMessage`) com as variáveis `{{lead}}`, `{{telefone}}`, `{{evento}}`, `{{data}}`, `{{hora}}`, `{{data_anterior}}`, `{{hora_anterior}}`, `{{agenda}}` e `{{quem}}`. Em branco, sai o texto padrão da 0167. |
| RF-4 | Clicar numa variável a coloca no texto, onde está o cursor. Variável desconhecida fica como foi escrita. |
| RF-5 | O texto vale para todos os canais: sino, push, WhatsApp e e-mail. |
| RF-6 | O `agenda_list_agendas` do MCP mostra, só para leitura, a coluna do lead a cada mudança e os avisos (eventos, canais, quem recebe, mensagem). |

## 4. Critérios de aceite

- [ ] **CA-1** — Dada a Agenda do Weydson com só o Weydson marcado em "Quem recebe", quando o cliente marca, então só o Weydson recebe o aviso.
- [ ] **CA-2** — Dada uma agenda sem ninguém marcado, então o aviso vai para o responsável pelo lead ou para os administradores.
- [ ] **CA-3** — Dado o texto "{{quem}} {{evento}} para {{data}} às {{hora}}", quando o cliente João marca para 10/12 às 14:00, então o aviso diz "João marcou para 10/12 às 14:00".
- [ ] **CA-4** — Dado o texto em branco, então o aviso sai com o texto padrão.
- [ ] **CA-5** — Dado um id de usuário de outra empresa enviado em "Quem recebe", então o servidor recusa.

## 5. Casos de borda

- Membro removido da empresa continua marcado: é ignorado no envio (regra da 0167) e some da lista ao salvar de novo.
- `{{data_anterior}}` e `{{hora_anterior}}` fora de remarcação: ficam vazias.

## 9. Riscos e rollback

- **Responsáveis da agenda passam a ser editáveis:** `AgendaResponsible` também libera apagar agendamentos da agenda (`appointments/delete.ts` e o botão em `view-appointment.tsx`). Marcar alguém dá essa permissão; desmarcar quem criou tira. A tela avisa, e só gestores (dono, administrador, moderador) mudam a lista.
- **Rollback:** reverter o PR. A migration só adiciona a coluna `notice_message`.

## 10. Changelog da spec

- 2026-12-07 — criada e implementada.
- 2026-12-07 — revisão: só gestores mudam quem recebe (RF-2); duplicar copia a mensagem; inserir variável não corta no limite.
- 2026-12-07 — lista mostra quem não tem telefone para o WhatsApp; MCP mostra a configuração da agenda (RF-6).
