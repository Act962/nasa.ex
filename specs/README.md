# Spec Driven Development (SDD) — N.A.S.A

> Toda mudança relevante nasce como **spec** escrita e revisada. Só depois vira
> código. A spec é o artefato de decisão; o código é a consequência dela.

---

## Por que adotamos isto

O caso que motivou a adoção está registrado em
[`form/0001-form-submit-lead-placement.md`](form/0001-form-submit-lead-placement.md).
Resumo do que aconteceu:

O submit público de formulário passou a **realocar** o lead para o tracking do
form quando o telefone já existia na org. A feature foi direto para o código.
Em produção, o submit começou a devolver **500** — mas só às vezes.

Houve **duas** tentativas de correção. A primeira (PR #369) consertou um 500
real, de causa diferente, e todo mundo considerou o assunto encerrado. O erro
continuou. A causa verdadeira só apareceu depois, ao reproduzir com dados reais:
a resposta do submit depende de **em qual tracking o lead já estava**, e esse
caso nunca foi enumerado em lugar nenhum.

| Situação do lead | O que o código faz | Resultado real |
| --- | --- | --- |
| Já está no tracking do form | reusa, sem escrita | ✅ 200 |
| Está em **outro** tracking | realoca (UPDATE) | ❌ **500** |
| Não existe | cria dentro da transação | ⚠️ 200, mas perde eventos de jornada |

Três caminhos, três comportamentos distintos, **um** deles testado. Uma seção de
"casos de borda" com essas três linhas teria exposto o problema antes da primeira
linha de código — e teria evitado a correção que não corrigia.

**A regra que tiramos disso**: quando uma mudança introduz caminhos condicionais
sobre dados que já existem em produção, esses caminhos são enumerados **antes**.

---

## Estrutura

```
specs/
├── README.md                  # este arquivo — processo e índice
├── TEMPLATE.md                # template padrão de spec
├── <dominio>/                 # espelha src/features/<dominio>/
│   └── NNNN-<slug>.md
└── _arquivadas/               # implementadas há muito tempo ou descartadas
```

Os diretórios de domínio espelham `src/features/<dominio>/`, seguindo a regra de
domínio fechado do [CLAUDE.md](../CLAUDE.md). Uma spec que cruza domínios mora no
domínio **dono** da decisão e cita os outros na seção de impacto.

Numeração `NNNN` é **global e sequencial** (0001, 0002, …), não por domínio —
assim uma spec pode ser citada por número em PR, commit ou conversa sem
ambiguidade: "ver spec 0001".

---

## Os dois pesos de spec

Processo que exige documento longo para tudo morre em duas semanas. Por isso são
dois pesos:

| Peso | Quando | Seções obrigatórias |
| --- | --- | --- |
| **Leve** | Mudança de comportamento pequena, bug com causa já entendida | 1–5 e 9 |
| **Completa** | Feature nova, mudança de schema, integração externa, qualquer coisa com dinheiro/auth/dados de lead | Todas |

### Quando **não** escrever spec

Escrever spec para isto é teatro de processo — não faça:

- Correção de typo, texto de UI, ajuste de estilo
- Refactor sem mudança de comportamento observável
- Bump de dependência
- Bug de uma linha com causa óbvia e sem caminho condicional novo

**O teste decisivo**: _a mudança cria um novo "depende de" sobre dados que já
existem em produção?_ Se sim, escreva a spec — foi exatamente esse tipo de
mudança que gerou o 500 do submit.

### Specs de baseline

Domínio grande e antigo demais para caber numa spec de mudança ganha uma spec
de **baseline**: ela não descreve uma alteração, descreve o **estado atual**
(mapa, invariantes, casos de borda já conhecidos) e serve de leitura
obrigatória antes de mexer ali. Nasce com `status: implementada`.

Baseline é **atualizada**, não substituída: a spec da mudança cita o número da
baseline e registra no changelog dela o que passou a divergir. A primeira é a
[0003](tracking-chat/0003-tracking-chat-baseline.md), do `tracking-chat`.

---

## O fluxo

### 1. Ideia → spec (rascunho)

Abra a branch pela convenção do CLAUDE.md e crie a spec já nela:

```bash
/start <app> <descricao-curta>
```

Copie `TEMPLATE.md` para `specs/<dominio>/NNNN-<slug>.md`, com
`status: rascunho`. Preencha **contexto, objetivo e não-objetivos** primeiro —
se não conseguir escrever o objetivo em uma frase, o problema ainda não está
entendido o suficiente para virar código.

### 2. Spec → revisão

Mude para `status: em-revisao` e abra o PR **só com a spec**, sem implementação.
Revisar 80 linhas de markdown custa minutos; revisar 800 linhas de diff custa uma
tarde — e é tarde demais para discordar do desenho.

O revisor não avalia código. Avalia:

- Os **casos de borda** cobrem os caminhos condicionais sobre dados reais?
- Os **critérios de aceite** são verificáveis, ou são desejos?
- As **decisões de design** registram a alternativa descartada?
- Os **não-objetivos** contêm o escopo?

### 3. Spec aprovada → código

Só aqui começa a implementação, na mesma branch. Regras:

- Cada `CA-n` vira ao menos um teste, citando o id no nome:
  `submit realoca lead de outro tracking (CA-3)`
- Divergiu da spec durante a implementação? **Atualize a spec no mesmo PR** e
  registre no changelog dela. Spec desatualizada é pior que spec nenhuma, porque
  mente com autoridade.

### 4. Entrega

```bash
/ship <mensagem-do-commit>
```

O PR referencia a spec (`Spec: specs/form/0001-....md`) e o corpo lista os `CA-n`
com o que foi verificado. No merge, `status: implementada` e `pr:` preenchido.

### 5. Depois

A spec permanece como registro da decisão. Mudou o comportamento depois? Nova
spec que **substitui** a anterior (`substitui: NNNN` no front-matter) — specs não
são reescritas retroativamente, senão perdem o valor de histórico.

---

## Ciclo de status

```
rascunho ──▶ em-revisao ──▶ aprovada ──▶ implementada
    │             │                            │
    └─────────────┴──────▶ descartada          └──▶ _arquivadas/ (substituída)
```

---

## Índice de specs

| # | Domínio | Título | Status |
| --- | --- | --- | --- |
| [0001](form/0001-form-submit-lead-placement.md) | form | Posicionamento de lead no submit público de formulário | aprovada |
| [0002](form/0002-formularios-com-escopo-de-action.md) | form | Formulários e respostas com escopo de Action | aprovada |
| [0003](tracking-chat/0003-tracking-chat-baseline.md) | tracking-chat | Baseline do Tracking Chat — contrato do domínio | implementada |
| [0004](tracking-chat/0004-video-por-script.md) | tracking-chat | Envio de vídeo pelo chat via anexo em Script | implementada |
| [0005](form/0005-bloqueio-edicao-respostas-por-autoria.md) | form | Política configurável de edição de respostas de formulário | aprovada |
| [0006](form/0006-prefill-de-campos-pela-identificacao.md) | form | Pré-preencher campos do formulário com dados da identificação | rascunho |
| [0007](payment/0007-acesso-financeiro-por-whitelist.md) | payment | Acesso ao módulo financeiro por whitelist, sem senha própria | aprovada |
| [0010](tracking-chat/0010-telefone-br-e-erros-outbound-estruturados.md) | tracking-chat | Corrigir normalização de telefone BR e estruturar erros do outbound | implementada |
| [0011](tracking-chat/0011-filtros-avancados-na-lista-de-conversas.md) | tracking-chat | Filtros avançados e ordenação na lista de conversas do chat | implementada |
| [0014](astro/0014-astro-agente-financeiro-tools-e-confirmacao.md) | astro | Astro como agente financeiro — pack de tools, confirmação e leitura de documentos | aprovada |
| [0015](astro/0015-astro-widget-flutuante.md) | astro | Painel de chat do Astro no orb flutuante | aprovada |
| [0016](payment/0016-extrato-pdf-e-conciliacao-pelo-astro.md) | payment | Extrato bancário em PDF e conciliação pelo Astro | aprovada |
| [0017](payment/0017-lembretes-com-envio-de-boleto.md) | payment | Lembretes que enviam o boleto por WhatsApp e e-mail | aprovada |
| [0018](payment/0018-caixa-de-entrada-gmail.md) | payment | Caixa de entrada Gmail do financeiro | aprovada |
| [0019](astro-bot/0019-whatsapp-escopo-financeiro-e-stars.md) | astro-bot | Astro pelo WhatsApp — escopo financeiro, mídia inbound e Stars | aprovada |
| [0020](stars/0020-catalogo-unico-de-preco-e-ponto-unico-de-cobranca.md) | stars | Catálogo único de preço e ponto único de cobrança de Stars | aprovada |
| [0021](stars/0021-registro-de-custo-por-evento-e-instrumentacao.md) | stars | Registro de custo por evento e instrumentação das chamadas pagas | aprovada |
| [0021](trafego/0021-trafego-captura-lead-e-notificacao-admin.md) | trafego | Captura de lead no wizard e notificação do admin | aprovada |
| [0022](notifications/0022-web-push-notification-service.md) | notifications | Serviço de notificação Web Push | aprovada |
| [0022](trafego/0022-trafego-pix-asaas.md) | trafego | Cobrança PIX automática pelo Asaas no checkout do trafeGO | rascunho |
| [0023](astro/0023-astro-roteamento-por-intencao-e-proposta-com-link.md) | astro | Roteamento do Astro por intenção, com a proposta comercial como piloto | aprovada |
| [0024](astro/0024-catalogo-de-verbos-do-astro.md) | astro | Catálogo de verbos do Astro — recorte por onda | aprovada |
| [0025](astro/0025-astro-roteamento-em-camadas.md) | astro | Roteamento em camadas — todos os apps sem perder precisão | aprovada |
| [0028](astro/0028-astro-commander.md) | astro | ASTRO COMMANDER — comandos persistentes, execução headless e App ASTRO | aprovada |
| [0029](astro/0029-astro-em-toda-a-plataforma.md) | astro | ASTRO em toda a plataforma — alertas proativos, widget central e botões nos apps | aprovada |
| [0030](tracking-chat/0030-canal-email-no-tracking-chat.md) | tracking-chat | Canal E-mail no Tracking Chat — ler e responder e-mails dos leads pelo Gmail da organização | aprovada |
| [0031](astro/0031-astro-chat-widget-no-site.md) | astro | ASTRO CHAT — widget do ASTRO no site do cliente, com conversas no Chat | aprovada |
| [0032](astro/0032-astro-crud-de-propostas-no-forge.md) | astro | ASTRO faz o CRUD de propostas do Forge — criar guiado, listar, editar, cancelar e excluir | aprovada |
| [0033](astro/0033-astro-busca-data-e-plano-em-pedidos-compostos.md) | astro | ASTRO escolhe por busca, confirma data por extenso e transforma pedido composto em plano | aprovada |
| [0034](tracking-chat/0034-detalhes-do-lead-na-lateral-do-chat.md) | tracking-chat | Detalhes do lead na lateral do chat e selo do canal no avatar | aprovada |
| [0035](leads/0035-auditar-lead-metricas.md) | leads | Auditar Lead — métricas de comportamento e atendimento por lead | aprovada |
| [0036](astro-bot/0036-bot-transcreve-audio.md) | astro-bot | ASTRO no WhatsApp entende áudio (transcrição) | aprovada |
| [0037](notifications/0037-alerta-tokens-ia.md) | notifications | Alertar crédito de IA esgotado e consumo alto de tokens | implementada |
| [0038](tracking-chat/0038-gatilho-do-lead.md) | tracking-chat | Gatilho do lead — mensagem agendada com período de ativação | implementada |
| [0039](workflows/0039-construtor-rapido-de-gatilhos.md) | workflows | Construtor rápido de Gatilhos Automáticos (passo a passo, por frase e por lead) | implementada |
| [0040](campanhas/0040-disparo-em-massa-self-service.md) | campanhas | Disparo em Massa self-service — número oficial, custos, taxa e subida de volume | aprovada |
| [0046](astro/0046-astro-guia-na-tela.md) | astro | Astro Guia — passo a passo na tela real, com seta e balão | implementada |
| [0047](comments/0047-guia-conectar-instagram-comments.md) | comments | Guia passo a passo para conectar o Instagram no COMMENTS | aprovada |
| [0048](astro/0048-astro-guia-em-outros-apps.md) | astro | Astro Guia em Chat, Agenda, Forge e Formulários | aprovada |
| [0049](astro/0049-astro-guia-workspace-financeiro-campanhas-contatos-equipe.md) | astro | Astro Guia em Workspace, Financeiro, Campanhas, Contatos e Equipe | aprovada |
| [0050](astro/0050-astro-guia-em-todos-os-apps.md) | astro | Astro Guia em todos os apps restantes | aprovada |
| [0051](accounting/0051-aba-contabil-fundacao.md) | accounting | Aba Contábil — fundação contábil, guias, documentos, créditos e precificação | aprovada |
| [0069](comments/0069-contas-do-instagram-nos-satelites.md) | comments | Conectar várias contas do Instagram pelos Satélites e escolher a conta no Comments | aprovada |
| [0070](nasa-planner/0070-kits-da-marca-por-conta.md) | nasa-planner | Vários Kits da Marca por empresa, vinculados à conta do Instagram | aprovada |
| [0071](nasa-planner/0071-planner-publica-pelas-contas-dos-satelites.md) | nasa-planner | Planner publica no Instagram pelas contas conectadas nos Satélites | aprovada |
| [0072](tracking-chat/0072-resposta-da-equipe-a-visitante-sem-telefone.md) | tracking-chat | Equipe responde pelo Chat a visitante do ASTRO CHAT sem telefone | aprovada |
| [0074](payment/0074-lead-ganho-vira-conta-a-receber.md) | payment | Lead marcado como ganho vira conta a receber | aprovada |
| [0075](form/0075-fichas-com-itens-calculo-e-fechamento.md) | form | Fichas com itens, cálculo e fechamento por cliente | aprovada |
| [0076](leads/0076-vinculados-do-lead.md) | leads | Vinculados do lead (dependentes, filiais) com cobrança pelo Financeiro | implementada |
| [0077](workflows/0077-correcoes-api-oficial-e-gatilhos-orbita.md) | workflows | Correções API Oficial e Gatilhos ÓRBITA — jornada comentário → WhatsApp → curso → lead ganho | rascunho |
| [0115](payment/0115-cobrancas-no-orbita-com-confirmacao-de-pagamento.md) | payment | Cobranças dentro do ÓRBITA, com confirmação do pagamento por várias fontes | aprovada |
| [0117](orbita-station/0117-orbita-station-3d-etapa-1.md) | orbita-station | Órbita Station 3D, etapa 1 — a estação do protótipo como código do app, em rota própria e sem banco | aprovada |
| [0118](orbita-station/0118-loja-orbita-itens-na-estacao.md) | orbita-station | Órbita Station 3D, etapa 5 — decorar a estação (itens grátis; a Loja Órbita com STARS fica para depois) | aprovada |
| [0119](orbita-station/0119-orbita-station-etapa-2-estacao-da-empresa.md) | orbita-station | Órbita Station 3D, etapa 2 — a estação da empresa no banco, avatar no servidor e colegas ao vivo | rascunho |
| [0120](orbita-station/0120-orbita-station-etapa-3-salas-ligadas-aos-modulos.md) | orbita-station | Órbita Station 3D, etapa 3 — salas ligadas aos módulos, portas trancadas e interação por perto | aprovada |
| [0121](orbita-station/0121-orbita-station-etapa-4-dados-reais-nas-salas.md) | orbita-station | Órbita Station 3D, etapa 4 — dados reais nas salas, painel "O que pede atenção" e fila de leads do chat | aprovada |
| [0168](comments/0168-avaliacoes-do-google-no-comments.md) | comments | Avaliações do Google (Perfil da Empresa) como canal do Comments e do Chat | rascunho |
| [0169](comments/0169-comentarios-do-tiktok-no-comments.md) | comments | Comentários do TikTok como canal do Comments e do Chat | rascunho |
| [0122](trafego/0122-trafego-base-meta-e-desempenho.md) | trafego | Base Meta pelos Satélites, Desempenho com a conta real do cliente e "Corrigir valores" | implementada |
| [0123](trafego/0123-trafego-cobranca-so-do-servico.md) | trafego | Cobra só o serviço (30%, mín. R$ 150), complemento pelo gasto real e wizard da org logada | implementada |
| [0124](trafego/0124-trafego-campanha-pelo-painel.md) | trafego | Owner/admin cria, publica e edita campanha de WhatsApp pelo painel | implementada |
| [0125](astro/0125-astro-meta-ads-pelo-mcp-oficial.md) | astro | Astro gerencia contas de anúncio pelo MCP oficial da Meta (sai o "MCP" de mentira) | implementada |
| [0126](trafego/0126-trafego-painel-enxuto-e-criativo-com-astro.md) | trafego | Painel sem abas com anúncio e números, setup único de R$ 450 e criativo analisado pelo Astro | implementada |
| [0127](trafego/0127-trafego-limite-de-anuncios-ativos.md) | trafego | Limite de anúncios rodando ao mesmo tempo por faixa de verba (3/5/8); troca livre | implementada |
| [0128](trafego/0128-trafego-nota-de-qualidade-e-correcao-pelo-astro.md) | trafego | Nota de qualidade 0–100 por anúncio e conjunto, popover nos indicadores vermelhos e correção/duplicação guiada pelo Astro | aprovada |
| [0129](trafego/0129-trafego-passo-a-passo-guiado-pelo-criativo.md) | trafego | Passo a passo do /trafego começa pelo criativo; Astro sugere objetivo, público, texto e verba com os números da conta e avisa em cada campo | implementada |
| [0130](trafego/0130-trafego-pedido-completo-prompt-e-aprovacao.md) | trafego | Textos do Astro desde o início, pedido completo para publicar, "Copiar prompt para o Claude" no admin e "Precisa de aprovação" no painel | implementada |
| [0131](trafego/0131-trafego-no-mcp-do-orbita.md) | trafego | Ferramentas do trafeGO no MCP do ÓRBITA para a equipe: listar o que precisa de ação, ler o pedido, números, roteiro de publicação, enviar recomendação e vincular campanha | implementada |
| [0132](trafego/0132-trafego-avaliacao-do-claude-antes-de-publicar.md) | trafego | O Claude avalia o pedido completo a cada 2 horas pelo MCP, o cliente libera ("Aprovado, publicar" ou "Avaliar melhorias e aprovar") e o Claude publica pelo MCP da Meta | implementada |
| [0130](payment/0130-banco-inter-pix-com-baixa-automatica.md) | payment | Conectar o Banco Inter para gerar o PIX de cada cobrança e dar baixa sozinho | rascunho |
| [0194](actions/0194-gravar-reuniao-na-acao-e-baixar-o-audio.md) | actions | Gravar reunião de até 2h na ação sem perder o áudio e baixar o arquivo para transcrever e dividir as tarefas no ChatGPT ou no Claude | implementada |
| [0195](permissions/0195-permissao-de-etiquetas.md) | permissions | Permissão "Etiquetas": o Master escolhe quem cria, edita e exclui etiquetas; aplicar no lead continua livre | implementada |
| [0196](time-clock/0196-escala-de-trabalho-5x2.md) | time-clock | Aba Escala de trabalho no Ponto: calendário do mês por colaborador, gerador 5x2, avisos da CLT e ficha do colaborador; o relatório usa a escala do dia | aprovada |
| [0197](time-clock/0197-riscos-trabalhistas.md) | time-clock | Relatório de riscos trabalhistas no Ponto: férias vencidas (data de admissão e férias na escala), folgas não dadas e jornada extrapolada pelas batidas | aprovada |
| [0198](form/0198-controle-de-patrimonio-e-quem-ve-as-fichas.md) | form | Modelo "Controle de patrimônio" nos Formulários e escolha de quem vê as fichas de cada formulário | aprovada |
| [0199](nerp/0199-escolher-funcionalidades-do-nerp-na-conexao.md) | integrations | Escolher na conexão quais funcionalidades do NERP (estoque, vendas, catálogo...) vão para a empresa no ÓRBITA | aprovada |
| [0200](insights/0200-pastas-de-relatorios-com-evolucao.md) | insights | Pastas de relatórios salvos por usuário, com gráfico de evolução dos relatórios de cada pasta | aprovada |
| [0201](permissions/0201-papeis-mcp-e-permissao-por-recurso.md) | permissions | Moderador com poder de Master, MCP obedecendo às permissões e aparecendo nas Atividades, permissão por recurso dentro de cada app | aprovada |
| [0202](tracking-chat/0202-atendente-humano-atende-ligacao-no-chat.md) | tracking-chat | Atendente humano atende a ligação do WhatsApp oficial no Chat, com áudio direto entre o navegador e a Meta, avisos de impedimento da Meta e gravação no Chat e no N-Box | aprovada |
| [0203](workspace/0203-acao-que-se-repete.md) | workspace | Ação que se repete no Workspace: ao concluir, a próxima nasce sozinha com a nova data | aprovada |
| [0204](play/0204-orbita-play-fase-1.md) | play | Órbita Play, fase 1: cadastro, Roleta, Raspadinha e Baú no totem, motor de prêmios com estoque, senha do admin e APK | aprovada |
| [0205](play/0205-orbita-play-bingo-e-adedonha.md) | play | Órbita Play, fase 4: Bingo interativo e Adedonha com partida ao vivo, jogadores pelo celular (QR no telão) e tempo real | aprovada |
| [0206](play/0206-orbita-play-foto-totem.md) | play | Órbita Play, fase 5: Foto Totem com moldura do cliente, QR para baixar, WhatsApp e post no Planner na fila de aprovação | aprovada |
| [0207](play/0207-orbita-play-modo-online.md) | play | Órbita Play: modo online, link aberto para jogar no celular, com limite por telefone e IP, confirmação por WhatsApp e código do prêmio | aprovada |
| [0208](play/0208-orbita-play-aparelho-com-varios-jogos.md) | play | Aparelho com vários jogos: jogo do momento ou menu de jogos, um link e um APK por aparelho | aprovada |
| [0209](play/0209-orbita-play-quebra-cabeca-real.md) | play | Quebra-cabeça de verdade: peças com encaixe, mesa livre, ímã e progresso salvo | aprovada |
| [0210](play/0210-orbita-play-retomar-qualquer-jogo.md) | play | Nenhum jogo perde o que o jogador fez: Memória, Caça-palavras e Quiz retomam; jogos de um toque mostram de novo o resultado | aprovada |
| [0211](play/0211-foto-totem-cameras-e-celular-do-visitante.md) | Órbita Play — Foto Totem com webcam e com o celular do visitante | play | aprovada |
| [0212](forge/0212-arquivar-produto-do-comercial.md) | Comercial — arquivar produto que já está em propostas | forge | aprovada |
| [0213](play/0213-foto-totem-molduras-edicao-e-slide.md) | Órbita Play — Foto Totem com várias molduras, edição e slide | play | aprovada |
| [0215](play/0215-foto-totem-galeria-e-foto-sem-cadastro.md) | Foto Totem — galeria das fotos no painel e foto sem cadastro (com slide) | play | aprovada |
| [0216](play/0216-foto-totem-minhas-fotos-e-slide-no-celular.md) | Foto Totem — "Minhas fotos" no celular, cadastro uma vez só, salvar com um toque e slide no modo celular | play | aprovada |
| [0214](tracking-chat/0214-conversa-acompanha-o-numero.md) | Chat — a conversa acompanha o número em que o cliente escreve | tracking-chat | implementada |

---

## Integração com o CLAUDE.md

O CLAUDE.md é a fonte de verdade das regras do projeto, e o SDD já está lá:
**item 17**, que aponta para este arquivo. Mudou o fluxo aqui? Confira se o item
17 continua descrevendo a mesma coisa.
