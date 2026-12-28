# Órbita Play — instalar no totem

> Spec [0204](../specs/play/0204-orbita-play-fase-1.md). O jogo é uma página web; o APK é uma casca Android (Trusted Web Activity) que abre essa página em tela cheia.

## 1. Montar o jogo no painel

1. Órbita Play → **Novo jogo** → escolha Roleta, Raspadinha ou Baú e, se tiver, o **Kit da Marca** do cliente.
2. **Visual**: fundo, logo, cores e textos, conferindo na prévia (em pé e deitado).
3. **Prêmios**: nome, imagem, chance e estoque. Deixe pelo menos um "Não foi dessa vez" se nem todo mundo deve ganhar.
4. **Cadastro e regras**: formulário publicado (com telefone, para valer o limite de jogadas) e jogadas por pessoa.
5. **Totem**: defina a **senha do admin** e toque em **Vincular aparelho**. Guarde o link/QR: ele só aparece uma vez.

## 2. Instalar o APK (uma vez por totem)

1. Gere o APK (seção 4) ou use o já gerado pela equipe.
2. No totem Android: permitir instalação de fontes desconhecidas → instalar `orbita-play.apk`.
3. Abra o app, cole o link do totem e toque em **Abrir jogo**. A partir daí ele sempre reabre nesse jogo.
4. Para trocar de jogo: limpe os dados do app (Configurações → Apps → Órbita Play → Armazenamento) e cole o link novo.

Sem APK também funciona: abra o link no Chrome do totem → menu → **Instalar app**.

## 3. Travar o totem no jogo

- **Fixar tela** (Android): Configurações → Segurança → Fixação de app → ligar. Abra o Órbita Play, toque no botão de apps recentes e em "Fixar".
- Desligue o **descanso de tela** e o bloqueio automático (Tela → Tempo limite: nunca, ou o máximo).
- Prefira **chip 4G dedicado** no evento: o sorteio precisa de internet (o cadastro fica guardado se ela cair, mas o prêmio só sai online).

## 4. Gerar o APK (equipe técnica)

Pré-requisitos: Node 20+, JDK 17 e Android SDK (o Bubblewrap instala os dois na primeira vez).

```bash
npm i -g @bubblewrap/cli
cd apk/orbita-play
bubblewrap build
```

- **Um APK por jogo**: cada jogo instala com a capa + logo Órbita Play como ícone e o nome do jogo embaixo. Para gerar o APK de um jogo, aponte o Bubblewrap para o manifesto dele: `bubblewrap init --manifest https://orbita.nasaex.com/totem/<id-do-jogo>/app-manifest` (troque o `packageId` para não sobrescrever o APK de outro jogo).
- A configuração base está em `apk/orbita-play/twa-manifest.json` (pacote `com.orbitahub.play`, abre em `/totem`).
- Na primeira vez o Bubblewrap cria a chave de assinatura `orbita-play.keystore`. **Guarde a chave e a senha fora do repositório** (cofre da equipe): sem ela não dá para atualizar o APK.
- Depois do build, rode `bubblewrap fingerprint list` e copie o SHA-256 para `public/.well-known/assetlinks.json` (modelo abaixo) e faça o deploy. Sem esse arquivo o APK abre com a barra de endereço do navegador.

```json
[{
  "relation": ["delegate_permission/common.handle_all_urls"],
  "target": { "namespace": "android_app", "package_name": "com.orbitahub.play", "sha256_cert_fingerprints": ["<SHA-256 da chave>"] }
}]
```

## 5. Durante o evento

- **Engrenagem** (canto superior direito, discreta): senha do admin → ligar/desligar o jogo, trocar título e ajustar prêmios e estoque. 5 senhas erradas bloqueiam por 5 minutos.
- **Painel** (Órbita Play → jogo): estoque restante, jogadas de hoje e quem ganhou o quê, com link para o lead.
- **Totem perdido ou trocado**: aba Totem → **Desconectar** o aparelho. Ele para de jogar na hora.
