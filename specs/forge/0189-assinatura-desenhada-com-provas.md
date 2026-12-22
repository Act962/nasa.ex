---
id: 0189
titulo: Assinatura de contrato desenhada, com provas, dados que faltam e aviso depois de assinar
dominio: forge
status: em-revisao
autor: Weydson (com Claude)
criada: 2026-12-22
atualizada: 2026-12-22
branch: feature/W-forge-assinatura-desenhada-20261222
pr:
peso: completa
---

# 0189 — Assinatura desenhada, com provas, dados que faltam e aviso depois de assinar

## 1. Contexto

A EN CLINIC assina hoje no ZapSign um contrato de prestação de serviços médicos e três termos de
consentimento (TCLE: lipoaspiração, mastopexia, Morpheus & Quantum). Ela quer passar para o Forge,
sem a paciente redigitar o que a clínica já tem.

Problemas do Forge encontrados na leitura do código (`src/features/forge/components/public/public-contract.tsx`,
`src/app/api/forge/sign-contract/route.ts`, `src/app/(public)/contrato/[token]/page.tsx`):

1. **O botão "Entrar com GOV.br e assinar" não usa o GOV.br.** Ele grava `sign_method: "govbr"` na hora, sem
   abrir o portal nem conferir a identidade, e a tela diz "validade jurídica garantida pelo governo federal
   (ICP-Brasil)". A prova registrada não existe.
2. **A assinatura guarda só o nome digitado e a hora.** Sem IP, aparelho, imagem da assinatura nem
   resumo (hash) do texto assinado.
3. **A página pública entrega ao navegador os tokens de todos os assinantes.** Quem tem o link da paciente
   consegue assinar no lugar do médico ou das testemunhas.
4. **O texto é montado a cada abertura** a partir de dados que ainda podem mudar (dados do cliente, da
   empresa). O que a pessoa leu ao assinar não fica guardado.
5. **Falta de dado vira "[CPF do cliente não preenchido]"** no contrato, e a paciente não tem onde completar.
   Os dados do lead (`Lead.document`, e-mail, telefone, endereço) não entram no texto quando o contrato não veio
   de proposta.
6. **Depois de assinar, nada acontece para a paciente**: a tela promete "cópia por e-mail" que não é enviada.

### Base jurídica considerada

- **MP 2.200-2/2001, art. 10, §2º**: vale assinatura eletrônica fora da ICP-Brasil quando o meio comprova
  autoria e integridade e é admitido pelas partes. Por isso a pessoa declara aceitar o meio antes de assinar.
- **Lei 14.063/2020, art. 4º**: classifica em simples, avançada e qualificada. A avançada exige vínculo
  unívoco com quem assina, controle exclusivo do meio e que qualquer mudança posterior seja detectável.
  O link pessoal enviado ao WhatsApp/e-mail da pessoa, o registro do aparelho e o hash do texto aproximam
  a assinatura do Forge desse nível; sem certificado, ela não é qualificada.
- **STJ, REsp 2.159.442/PR (3ª Turma)**: assinatura fora da ICP-Brasil é válida quando as partes concordaram
  com o meio e há elementos que confirmam a autenticidade; a força da prova depende do registro do processo.
- **CFM, Recomendação 1/2016**: o consentimento deve ser por escrito e registrado no prontuário.
  **Resolução CFM 1.638/2002**: prontuário guardado por no mínimo 20 anos, em papel ou meio eletrônico.
- **LGPD, art. 11, II, "f"**: dado de saúde tratado para tutela da saúde; a imagem da assinatura e o
  aparelho ficam em armazenamento privado, mostrados só por link temporário.
- **CDC, art. 46**: o consumidor precisa ter acesso prévio ao conteúdo; a cópia por e-mail cumpre isso depois.

Não é parecer jurídico: a clínica deve confirmar com o advogado, sobretudo para o TCLE.

## 2. Objetivo

Quem assina um contrato do Forge desenha a assinatura (com a tela ampliada ao virar o celular), completa só
os dados que faltam, e a plataforma guarda provas suficientes, manda a cópia por e-mail e avisa a pessoa no
WhatsApp.

### Não-objetivos

- Integração real com o GOV.br ou certificado ICP-Brasil (assinatura qualificada).
- Código de verificação (OTP) por WhatsApp ou e-mail antes de assinar. Fica para uma próxima spec.
- Trocar o bloco de assinatura do Forms (`signature-blocks.tsx`). Ele pode passar a usar o mesmo componente depois.
- PDF gerado no servidor. O e-mail leva o link do documento assinado; o PDF continua saindo pelo "Baixar PDF".
- Mensagem pós-assinatura configurável por empresa (texto fixo nesta versão).

## 3. Requisitos

### Funcionais

| ID | Requisito |
| --- | --- |
| RF-1 | A opção GOV.br sai da tela de assinatura. Assinaturas antigas com `sign_method: "govbr"` continuam aparecendo, rotuladas como "Eletrônica (registro antigo)". |
| RF-2 | A assinatura é desenhada num quadro com traço suave (eventos de ponteiro, densidade de tela, curvas), com botões Limpar e Ampliar. |
| RF-3 | No celular, ao virar a tela, ou ao tocar em Ampliar, o quadro ocupa a tela inteira em modo paisagem. |
| RF-4 | Antes de assinar, a pessoa digita o nome completo e marca a declaração de que leu o documento e aceita a assinatura eletrônica como meio válido (MP 2.200-2/2001, art. 10, §2º). |
| RF-5 | Se o texto usa dado do cliente que está vazio (nome, CPF, RG, e-mail, telefone, endereço), a tela pede só esses campos ao assinante que é o cliente; o que já existe não aparece. |
| RF-6 | Os dados digitados entram no contrato (`clientData`) e, quando o campo do lead estiver vazio, no lead (CPF, e-mail). RG e endereço ficam só no contrato. |
| RF-7 | O texto do contrato usa, nesta ordem: dados do contrato (`clientData`), dados do lead do contrato, dados do cliente da proposta. Nova variável `{{cliente_rg}}`. |
| RF-8 | Na primeira assinatura, o texto é congelado: as variáveis são resolvidas e gravadas no `content`. Depois disso o texto, os dados do cliente e o modelo não mudam mais. |
| RF-9 | Cada assinatura grava: data e hora, IP, navegador/aparelho, a imagem da assinatura (armazenamento privado), o hash SHA-256 do texto assinado e a versão da declaração aceita. |
| RF-10 | A página pública mostra o token só do assinante que abriu o link. |
| RF-11 | Assim que a pessoa assina, ela recebe por e-mail o link do contrato, o resumo do registro (data, hash) e o aviso de guardar o e-mail. |
| RF-12 | Se quem assinou é o cliente (lead) do contrato e há conversa de WhatsApp com ele, a plataforma manda: "Recebemos a sua assinatura do contrato nº X. Enviamos uma cópia para o seu e-mail. Vamos dar continuidade ao seu atendimento por aqui." |
| RF-13 | O documento mostra, no bloco de assinaturas, a imagem de cada assinatura, a data e o código do registro (início do hash). |
| RF-14 | "Baixar PDF" gera o contrato em A4, com texto corrido (sem os cartões da tela), e a rubrica de cada pessoa que já assinou no rodapé de **todas** as páginas, como no ZapSign. No fim, o registro das assinaturas: nome, data e hora de Brasília, método e o hash completo. |

### Não-funcionais

| ID | Requisito |
| --- | --- |
| RNF-1 | E-mail e WhatsApp são efeitos depois da gravação (regra 18): falha neles não desfaz a assinatura e fica no log. |
| RNF-2 | Nenhuma função nova no Inngest: os dois envios rodam na própria requisição, cada um com tempo limitado. |
| RNF-3 | Imagem da assinatura em R2 privado (`forge-signatures/<org>/<contrato>/<token>.png`), exibida por link temporário. Limite de 300 KB por imagem. |
| RNF-4 | A gravação da assinatura continua travando a linha do contrato (`FOR UPDATE`): duas assinaturas ao mesmo tempo não se apagam. |

## 4. Critérios de aceite

- **CA-1** (RF-1): a tela pública não tem botão GOV.br.
- **CA-2** (RF-2, RF-3): no celular, girar para paisagem ou tocar em Ampliar abre o quadro em tela cheia; o traço acompanha o dedo sem falhas.
- **CA-3** (RF-4): sem desenho, nome ou declaração marcada, o botão Assinar fica desligado e a rota recusa.
- **CA-4** (RF-5, RF-6): contrato com `{{cliente_cpf}}` e `{{cliente_rg}}`, lead com CPF e sem RG: a tela pede só o RG; depois de assinar o RG aparece no texto.
- **CA-5** (RF-8): depois da primeira assinatura, editar texto, dados do cliente ou modelo é recusado.
- **CA-6** (RF-9): o assinante guardado tem IP, aparelho, chave da imagem, hash e versão da declaração.
- **CA-7** (RF-10): o HTML da página de um assinante não contém o token de outro.
- **CA-8** (RF-11): assinar com e-mail cadastrado envia um e-mail; sem e-mail, a assinatura grava e o log registra o motivo.
- **CA-9** (RF-12): assinar como cliente com conversa aberta grava a mensagem no chat; testemunha ou médico não dispara mensagem.

## 5. Casos de borda

- Contrato antigo assinado antes desta mudança: continua aparecendo com o nome digitado (sem imagem).
- Assinante sem e-mail (testemunha sem e-mail): assina normalmente, sem cópia.
- WhatsApp oficial com a janela de 24h fechada: a mensagem não sai (a Meta recusaria texto livre); fica no log.
- Contrato enviado por um fluxo que espera `contract-signed` e já manda a própria mensagem: a pessoa recebe as duas.
- Texto sem nenhuma variável de cliente: a etapa de dados não aparece.
- O mesmo link aberto em dois aparelhos: o segundo recebe "Já assinado".

## 6. Decisões de design

### D-1 — Congelar o texto na primeira assinatura
Gravar o texto já resolvido em `content` garante que todos assinam o mesmo documento e que o hash continua
conferindo depois, mesmo se o endereço da empresa ou o lead mudarem. Alternativa descartada: guardar só o hash
(qualquer mudança de dado da empresa faria o documento "mudar" depois de assinado).

### D-2 — Imagem da assinatura no R2, não no JSON
O JSON `signers` volta na listagem de contratos; 20–50 KB por imagem em cada item pesaria a lista.
O R2 privado também evita expor a assinatura por URL pública.

### D-3 — RG só no contrato
O lead não tem campo de RG. Criar coluna para um uso só não se paga agora (S4); o RG fica em `clientData.rg`.

### D-4 — Quem é o cliente entre os assinantes
É o assinante cujo WhatsApp ou e-mail bate com o lead do contrato; se o contrato tem lead e um único assinante,
é ele. Só esse assinante vê a etapa de dados e dispara a mensagem no WhatsApp.

### D-6 — Com dado do cliente faltando, o cliente assina primeiro
O texto congela na primeira assinatura. Se o médico ou uma testemunha assinasse antes da paciente completar o CPF,
o documento congelaria com o campo em branco. Nesse caso os outros assinantes veem um aviso e só assinam depois.

### D-5 — Componente de assinatura em `src/components/signature-pad/`
É UI primitiva, reaproveitável pelo Forms. Sem lib nova: a suavização é feita no próprio componente.

## 7. Impacto

- Sem migration: `signers` e `clientData` já são JSON.
- Sem env var nova: usa `RESEND_API_KEY`, `RESEND_FROM_EMAIL` e as credenciais do R2 que já existem.
- Arquivos: página e componente público do contrato, rota `sign-contract`, `render-template.ts`, `contract-commands.ts`, novo componente de assinatura, novo e-mail do Forge.

## 8. Plano de testes

Não há runner de teste no projeto (CLAUDE.md, regra 20). Conferência manual depois do deploy, citando os CAs:
assinar um contrato de teste pelo celular (CA-2, CA-3, CA-4), conferir o JSON do assinante (CA-6), o código-fonte
da página (CA-7), o e-mail (CA-8) e o chat (CA-9).

## 9. Riscos e rollback

- **Contratos pendentes com GOV.br em aberto**: quem ia usar o GOV.br passa a desenhar. Sem perda de dado.
- **Mensagem duplicada** com fluxos que já esperam `contract-signed` (caso de borda); aceitável nesta versão.
- **Rollback**: reverter o PR. As assinaturas gravadas no novo formato continuam válidas no formato antigo
  (os campos novos só são ignorados).

## 10. Changelog da spec

- 2026-12-22 — criada.
- 2026-12-22 — RF-14: PDF em A4 com rubrica em todas as páginas (pedido da EN CLINIC, que hoje assina no ZapSign). A impressão pelo navegador saía com os cartões da tela e em 29 páginas.
