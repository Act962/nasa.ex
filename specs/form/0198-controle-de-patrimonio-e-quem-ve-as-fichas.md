---
id: 0198
titulo: Formulários — modelo "Controle de patrimônio" e escolha de quem vê as fichas
dominio: form
status: aprovada
autor: Weydson
criada: 2026-12-26
atualizada: 2026-12-26
branch: feature/W-ponto-escala-de-trabalho-20261226
pr:
peso: completa
---

# 0198 — Formulários: controle de patrimônio e quem vê as fichas

## 1. Contexto

Empresas pequenas e médias precisam saber **quais bens têm, onde estão e com quem estão**: computadores, móveis, máquinas, ferramentas, celulares da empresa, veículos. Hoje isso fica em planilha ou em lugar nenhum. Quando alguém sai da empresa ou um bem some, ninguém sabe dizer o que havia, quanto custou e quem estava com ele.

O ÓRBITA não tem cadastro de bens. A aba Contábil tem só a parte de contas: "Imobilizado" no plano de contas padrão e uma calculadora de depreciação, sem a lista dos bens. O NERP cuida de estoque de mercadoria, que é outra coisa (quantidade que entra e sai). Patrimônio é **um bem por ficha**.

Quase tudo o que um controle de patrimônio precisa **já existe nos Formulários** (fichas, spec 0075 e 0081):

| Precisa | Já existe |
| --- | --- |
| Nº do patrimônio | campo `AutoNumber` (número automático) |
| Item, marca, modelo, nº de série | `TextField`, pesquisável e na lista (`isSearchable`, `showInList`) |
| Categoria e situação | `Dropdown` |
| Valor de compra | `NumberMeasure` em R$ |
| Data de compra | `DatePicker` como data de referência (`useAsReferenceDate`) |
| Fim da garantia ou próxima revisão | `DatePicker` como próxima data (`useAsNextDate`), que já gera aviso |
| Onde está | `TextField` |
| Com quem está | `UserSelect` (membros da empresa, via `orgs.listMembers`) |
| Fotos e nota fiscal | `ImageUpload` e `FileUpload` |
| Quem cadastrou e quando | `FormResponses.createdById` e `createdAt`, gravados sozinhos |
| Lista com busca e filtro por data | lista de fichas (`form-records/records.ts`) |

**O que falta:**

1. Um **modelo pronto**, para a empresa não precisar montar o formulário campo a campo.
2. **Permissão de visualização.** Hoje qualquer membro da empresa vê as fichas de um formulário que não está ligado a lead (`get-many-responses.ts` e `form-records/records.ts` filtram só por `organizationId`). Um controle de patrimônio mostra valores e quem está com cada bem; uma ficha de RH ou financeira é ainda mais sensível. O dono do formulário precisa poder dizer quem vê.

A permissão vale para **qualquer formulário**, não só para o patrimônio.

## 2. Objetivo

Qualquer empresa cria um controle de patrimônio com um toque, e o dono de qualquer formulário escolhe quem da empresa pode ver as fichas dele.

### Não-objetivos

- **Estoque com quantidade** (entra 10, sai 3, sobram 7): fica no NERP (spec 0199).
- **Histórico de movimentação do bem** (esteve com Ana de março a junho, depois com Bruno): a ficha guarda só a situação atual. Fica para uma segunda etapa, se for pedido.
- **Depreciação automática e lançamento na Contábil:** a calculadora de depreciação continua à parte.
- **Etiqueta com QR Code para colar no bem:** segunda etapa.
- **Permissão de editar:** já existe (`responseEditPolicy`, spec 0005). Esta spec trata só de **ver**.
- **Permissão de preencher:** quem preenche continua como hoje.
- **Esconder campo a campo** (ver a ficha mas não o valor): fora.

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | Novo modelo **"Controle de patrimônio"** na lista de modelos prontos (`starter-templates.ts`), com os campos: Nº do patrimônio (número automático, pesquisável, na lista); Item (obrigatório, nome da ficha, pesquisável, na lista); Categoria (Móveis, Informática, Máquinas e equipamentos, Veículos, Ferramentas, Celulares, Outros); Marca; Modelo; Nº de série (pesquisável); Valor de compra (R$); Data de compra (data de referência); Onde está (pesquisável, na lista); Com quem está (usuário da empresa, na lista); Situação (Em uso, Guardado, Em manutenção, Emprestado, Baixado); Fim da garantia (próxima data); Fotos; Nota fiscal; Observações. |
| RF-2 | Os rótulos do modelo são neutros, sem ramo de negócio. A empresa pode editar, tirar e pôr campos como em qualquer formulário. |
| RF-3 | Nas configurações do formulário, nova opção **"Quem vê as fichas"**, com três escolhas: **Todos da empresa** (padrão, igual a hoje); **Só administradores**; **Pessoas escolhidas** (lista de membros da empresa). |
| RF-4 | Sempre podem ver, qualquer que seja a escolha: quem criou o formulário, e o dono e os administradores da empresa (`owner`, `admin`). |
| RF-5 | Quem não está autorizado ainda vê **as fichas que ele mesmo criou** (`createdById`). Exemplo: o colaborador cadastra o notebook que recebeu e continua vendo essa ficha, mas não vê a lista inteira. |
| RF-6 | Só quem pode editar o formulário (quem criou, dono ou administrador) muda a opção "Quem vê as fichas". |
| RF-7 | A regra vale em **todo lugar que mostra o conteúdo das fichas**: lista de respostas, ficha aberta, painel de respostas por pergunta (spec 0176), respostas recentes, lista de fichas e painel das fichas, busca de ficha por outro formulário (`OrbitLookup` com fonte `RECORDS`), respostas na ficha do lead e na barra lateral do chat, ferramentas do MCP (`forms_list_responses`, `forms_get_response`), consultas do Astro sobre fichas e o comando do N.A.S.A. |
| RF-8 | Números agregados sem conteúdo (contagem de respostas no Insights e no card do formulário) continuam aparecendo para quem já os vê hoje. |
| RF-9 | O formulário restrito mostra um selo "Restrito" na lista de formulários, para a equipe entender por que não vê as fichas. |
| RF-10 | A ficha mostra **"Cadastrado por <nome> em <data>"** no topo, para qualquer formulário. |
| RF-11 | Âncora do Astro na opção "Quem vê as fichas" e guia "Montar o controle de patrimônio" (Regra 21). |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | A regra fica numa função só no servidor (`canViewFormResponses` / filtro de consulta), usada por todas as rotas do RF-7. Nenhuma tela decide sozinha. |
| RNF-2 | Listas filtram no banco (`where`), não carregam tudo para filtrar na memória. |
| RNF-3 | Formulário com "Todos da empresa" não ganha consulta a mais (nenhum custo para quem não usa). |
| RNF-4 | Sem tabela nova, sem Inngest e sem variável de ambiente. |

## 4. Critérios de aceite

- [ ] **CA-1** — Dado o modelo "Controle de patrimônio", quando o usuário cria um formulário a partir dele, então o formulário nasce com os campos do RF-1, e a lista de fichas mostra Nº, Item, Onde está e Com quem está.
- [ ] **CA-2** — Dado um formulário sem a opção configurada, quando qualquer membro abre as fichas, então vê todas, como hoje.
- [ ] **CA-3** — Dado "Só administradores", quando um membro comum abre a lista de fichas, então vê só as fichas que ele criou; quando um administrador abre, vê todas.
- [ ] **CA-4** — Dado "Pessoas escolhidas" com Ana na lista, quando Ana abre as fichas, então vê todas; quando Bruno (fora da lista) abre, vê só as dele.
- [ ] **CA-5** — Dado um formulário restrito, quando Bruno tenta abrir pelo link ou pelo id uma ficha que não é dele, então recebe "sem acesso" (o servidor recusa, não só a tela).
- [ ] **CA-6** — Dado um formulário restrito, quando outro formulário busca fichas dele (`OrbitLookup`), então Bruno só encontra as fichas que pode ver.
- [ ] **CA-7** — Dado um formulário restrito, quando Bruno pede ao Astro ou ao MCP as respostas dele, então recebe só as que pode ver.
- [ ] **CA-8** — Dado um membro comum, quando tenta mudar "Quem vê as fichas", então o servidor recusa.
- [ ] **CA-9** — Dado um formulário restrito, quando um membro comum olha o Insights, então continua vendo a contagem de respostas, sem o conteúdo.
- [ ] **CA-10** — Dada qualquer ficha, quando é aberta, então mostra quem cadastrou e quando.

## 5. Casos de borda

| # | Caso | Comportamento esperado |
| --- | --- | --- |
| CB-1 | Pessoa escolhida sai da empresa | Deixa de ver (não é mais membro). O id fica na lista sem efeito; a tela mostra só membros atuais. |
| CB-2 | "Pessoas escolhidas" com a lista vazia | Equivale a "Só administradores". A tela avisa. |
| CB-3 | Quem criou o formulário sai da empresa | Dono e administradores continuam vendo. |
| CB-4 | Ficha ligada a lead em formulário restrito | Valem as duas regras: ser participante do funil do lead (como hoje) **e** poder ver as fichas do formulário. |
| CB-5 | Ficha criada pelo próprio cliente (link público, sem `createdById`) | Só quem pode ver as fichas do formulário a vê na lista. O link público do cliente continua funcionando para ele. |
| CB-6 | Formulário restrito usado como fonte de busca de outro formulário público | A busca pública não mostra fichas de formulário restrito. |
| CB-7 | Campo "Com quem está" aponta para membro que saiu | A ficha mostra o nome guardado, marcado como "fora da empresa". |
| CB-8 | O campo de usuário ainda não entra na lista de fichas | Passa a entrar quando marcado "na lista", mostrando o nome. Conferir na implementação. |
| CB-9 | Fechamento do período (spec 0075) de formulário restrito | Só quem pode ver as fichas abre o fechamento. |

## 6. Decisões de design

### D-1 — Patrimônio como modelo de formulário, não app novo

- **Escolha**: modelo pronto nos Formulários.
- **Alternativas descartadas**: app "Patrimônio" com tabela própria (custo de schema e de tela para algo que as fichas já fazem); dentro da Contábil (lá o foco é conta, não o bem).
- **Consequência**: sem histórico de movimentação na primeira versão (ver não-objetivos).

### D-2 — Permissão de ver é do formulário, guardada em `FormSettings`

- **Escolha**: duas colunas tipadas em `FormSettings`: `responsesVisibility` (enum `ORG_MEMBERS | ADMINS | SELECTED`, padrão `ORG_MEMBERS`) e `responsesViewerUserIds` (`String[]`, ids de usuário).
- **Alternativas descartadas**: tabela de vínculo formulário ↔ usuário (tabela nova para uma lista curta, lida sempre junto com o formulário); campo `Json` (seria filtrado no servidor: precisa ser tipado).
- **Consequência**: migration só acrescenta, com padrão que mantém o comportamento de hoje.

### D-3 — Quem não está autorizado vê as próprias fichas

- **Escolha**: o autor sempre vê o que cadastrou.
- **Alternativas descartadas**: não ver nada (o colaborador cadastra e perde de vista o que fez; gera cadastro em dobro).
- **Consequência**: a consulta filtra por `createdById = usuário` quando ele não está autorizado.

### D-4 — Contagens continuam visíveis

- **Escolha**: números agregados não mudam.
- **Alternativas descartadas**: esconder também as contagens (muda o Insights de todo mundo sem ganho: a contagem não expõe dado).

## 7. Impacto

- [x] Schema / migration: enum `FormResponsesVisibility` e duas colunas em `form_settings`, só acrescentando.
- [x] Procedures oRPC: `form.update` (ou rota de configurações) aceita a opção; as rotas do RF-7 passam a filtrar.
- [ ] Realtime
- [ ] Automações (Inngest)
- [ ] Env vars novas
- [ ] Breaking change: não; padrão igual a hoje.
- [x] Guias do Astro (Regra 21).

## 8. Plano de testes

| Critério | Tipo | Como verificar |
| --- | --- | --- |
| CA-1 | manual | Criar pelo modelo e conferir campos e colunas da lista. |
| CA-2 a CA-4 | automatizado | Caso no script de conferência para a função de permissão (autorizado, administrador, autor, fora da lista). |
| CA-5 a CA-8 | manual | Dois usuários de teste no banco de desenvolvimento, chamando as rotas com o id da ficha. |
| CA-9, CA-10 | manual | Conferir Insights e o topo da ficha. |

## 9. Riscos e rollback

- **Risco principal: esquecer uma rota** e deixar a ficha vazar por ela. Mitigação: RF-7 lista as rotas; a implementação procura todas as leituras de `formResponses` e `formRecord` (hoje são ~30 arquivos) e marca cada uma como "filtra" ou "só contagem".
- **Rollback**: voltar a opção para "Todos da empresa" desfaz o efeito sem deploy. As colunas podem ficar; remover em migration separada se a função for apagada.

## Segurança de dados

- A regra é aplicada no servidor em todas as leituras de conteúdo (RNF-1). Esconder botão não conta como proteção.
- Toda consulta continua presa ao `organizationId` da empresa ativa; a lista de pessoas escolhidas só aceita membros da empresa.
- O MCP e o Astro usam a mesma função; nenhuma IA vê ficha que a pessoa não veria na tela.

## 10. Changelog da spec

| Data | Autor | Mudança |
| --- | --- | --- |
| 2026-12-26 | Weydson | Criada |
| 2026-12-26 | Weydson | Aprovada e implementada. A regra vale também para os anexos do lead (aba Anexos) e a lista de formulários das ações do Workspace. "Quem vê as fichas" grava por rota própria (`form.updateResponsesVisibility`), fora do salvar do construtor. Casos em `scripts/form-responses-visibility-qa-check.ts`. |
| 2026-12-29 | Revisão da PR 619 | O papel Moderador (spec 0201) entra em "Só administradores", como o dono e o admin. A lista de anexos do lead passa a exigir participação no funil: antes, qualquer pessoa logada lia os arquivos de lead de outra empresa pelo id. |
| 2026-12-29 | Revisão da PR 620 | Editar a ficha ou o título dela pelo id também confere quem pode vê-la: antes, só a leitura conferia. O autor continua podendo editar a própria. |
