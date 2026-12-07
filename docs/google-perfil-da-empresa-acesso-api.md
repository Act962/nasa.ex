# Pedido de acesso à API do Perfil da Empresa no Google

> Pré-requisito da spec [0168](../specs/comments/0168-avaliacoes-do-google-no-comments.md)
> (avaliações do Google no Comments). Sem este acesso, a API responde com cota 0
> e nenhuma linha de código funciona. Faça antes de implementar.
>
> Escrito em 2026-12-06. As telas e os requisitos do Google mudam: confira cada
> item na hora e atualize este arquivo se algo estiver diferente.

## O que você vai precisar

- Um **projeto no Google Cloud** da Órbita (o mesmo do login Google do ÓRBITA, ou um novo só para isto). Anote o **número do projeto** (Painel do projeto → "Número do projeto").
- O **e-mail da conta Google** que vai pedir o acesso. Use a mesma conta que é dona ou administradora dos perfis dos clientes no Google.
- Um **Perfil da Empresa verificado e ativo** administrado por essa conta. O Google costuma exigir que o perfil exista há um tempo, cerca de 60 dias. Use o da própria Órbita.
- O **site público da Órbita**, com o nome da empresa igual ao do perfil.

## Passo 1: pedir o acesso

1. Abra a documentação do Google "Business Profile APIs → Prerequisites" (developers.google.com/my-business) e siga o link do **formulário de pedido de acesso** ("GBP API contact form" / "Application for Basic API Access").
2. Escolha **"Application for Basic API Access"**.
3. Preencha:
   - E-mail da conta e número do projeto do Google Cloud.
   - Tipo de uso: **"Agência / ferramenta que gerencia perfis de clientes"**.
   - Descrição sugerida, em inglês:
     > ÓRBITA is a CRM used by small retail businesses in Brazil and by our agency, which manages their Business Profiles. We will use the Business Profile APIs only to list our clients' locations, read their reviews and post owner replies written or approved by a human. We will not create, solicit, filter or incentivize reviews.
4. Envie e aguarde o e-mail do Google, que costuma levar de alguns dias a algumas semanas.
5. Aprovado: em **APIs e serviços → Cotas** do projeto, a cota das APIs do Perfil da Empresa deixa de ser 0.

## Passo 2: ativar as APIs no projeto

Em **APIs e serviços → Biblioteca**, ative:

- My Business Account Management API (contas)
- My Business Business Information API (locais)
- My Business Notifications API (aviso de avaliação nova)
- Google My Business API (avaliações e respostas; ainda é a v4)
- Cloud Pub/Sub API

## Passo 3: permissão no login Google (tela de consentimento)

1. Em **APIs e serviços → Tela de permissão OAuth**, acrescente o escopo `https://www.googleapis.com/auth/business.manage`.
2. O Google vai pedir **verificação** desse escopo: vídeo mostrando a tela de consentimento e o uso no ÓRBITA, mais a política de privacidade.
3. **Cuidado**: se o login Google do ÓRBITA já passou por verificação (Gmail), mexer nos escopos pode reabrir a revisão. Se isso travar o login atual, crie um **app OAuth separado** só para o Perfil da Empresa (o código já aceita as variáveis `GOOGLE_INTEGRATIONS_CLIENT_ID` e `GOOGLE_INTEGRATIONS_CLIENT_SECRET`). Decidir com o João antes de mexer.

## Passo 4: tópico do Pub/Sub (aviso de avaliação nova)

1. **Pub/Sub → Tópicos → Criar**, nome `orbita-avaliacoes-google`. Anote `projects/<id-do-projeto>/topics/orbita-avaliacoes-google`.
2. No tópico, **Permissões → Adicionar principal**: `mybusiness-api-pubsub@system.gserviceaccount.com`, papel **Publicador do Pub/Sub**.
3. Crie uma **conta de serviço** `orbita-pubsub-push` (sem papéis).
4. **Assinaturas → Criar**, tipo **Push**:
   - Endpoint: `https://orbita.nasaex.com/api/social/webhook/google`
   - Ative **autenticação**, com a conta de serviço `orbita-pubsub-push` e o público (audience) igual à URL do endpoint.
5. Variáveis para o deploy (só quando o código existir):
   - `GOOGLE_BUSINESS_PUBSUB_TOPIC=projects/<id>/topics/orbita-avaliacoes-google`
   - `GOOGLE_BUSINESS_PUBSUB_AUDIENCE=https://orbita.nasaex.com/api/social/webhook/google`
   - `GOOGLE_BUSINESS_PUBSUB_SA_EMAIL=orbita-pubsub-push@<id>.iam.gserviceaccount.com`

## Situação em 2026-12-06

- Projeto usado: **Nasaex** (ID `nasaex`, número `107413467798`), o mesmo do login Google do ÓRBITA.
- APIs ativadas: Account Management, Business Information, Notifications e Cloud Pub/Sub. A "Google My Business API" (v4, avaliações) não aparece na biblioteca antes da aprovação.
- Tópico criado: `projects/nasaex/topics/orbita-avaliacoes-google`, com `mybusiness-api-pubsub@system.gserviceaccount.com` como Publicador do Pub/Sub.
- **Ainda não criados**: a conta de serviço e a assinatura push. Ficam para quando a rota `/api/social/webhook/google` existir.
- O formulário (support.google.com/business/workflow/16726127) recusou a conta suportetecniconasa@gmail.com com "não há um Perfil da Empresa vinculado". O pedido precisa sair de uma conta que seja dona ou administradora de um Perfil da Empresa verificado.
- **Pedido enviado em 2026-12-06** pela conta weydsonlima@gmail.com, com o perfil "Weydson Lima" (serviço local, verificado). Caso de suporte **6-8137000042291**. Prazo informado pelo Google: 7 a 10 dias úteis. **Não abrir outro pedido** para o mesmo projeto: atrasa a análise.
  - Respostas: projeto `107413467798`; site `https://orbita.nasaex.com`; perfil verificado há mais de 60 dias = "Sim" (não conferido na data); projeto já na lista de permissões = "Não".
  - A resposta do Google chega no e-mail weydsonlima@gmail.com. Se pedirem, dar a essa conta acesso ao projeto `nasaex` no Google Cloud (hoje o dono é suportetecniconasa@gmail.com).

## Checklist

- [x] Formulário de acesso enviado (data: 2026-12-06, caso 6-8137000042291)
- [ ] Acesso aprovado e cota diferente de 0
- [x] 4 APIs ativadas (a 5ª, v4, só depois da aprovação)
- [ ] Escopo `business.manage` na tela de consentimento, com verificação enviada
- [x] Tópico e permissão do publicador
- [ ] Conta de serviço e assinatura push
- [ ] Variáveis guardadas para o deploy
