import type { GuideDef } from "../types";
import { GUIDE_RESULT_KINDS } from "../result-kinds";

// Guias do Órbita Play (spec 0204). Assunto mais específico (totem) antes de criar.

export const PLAY_GUIDES: GuideDef[] = [
  {
    key: "play.devices",
    app: "play",
    title: "Usar um totem com vários jogos",
    summary: "Vincule o totem uma vez em Aparelhos, escolha os jogos liberados e o modo: um jogo por vez (troca pela engrenagem ou pelo painel) ou menu para o visitante escolher.",
    topicPattern: /\b(v[aá]rios jogos|totem com (v[aá]rios|mais de um) jogos?|trocar (o )?jogo do totem|menu de jogos|jogo do momento|aparelhos? do play)\b/,
    steps: [
      {
        anchor: "playDevicesNew",
        route: "/play/aparelhos",
        title: "Cadastre o aparelho",
        message: "Toque em \"Novo aparelho\", dê um nome, escolha o modo e marque os jogos liberados. Abra o link gerado no totem uma vez.",
        position: "bottom",
        advanceOn: "click",
      },
      {
        anchor: "playDevicesCurrentGame",
        route: "/play/aparelhos",
        title: "Troque o jogo do momento",
        message: "No modo \"Jogo do momento\", escolha aqui o jogo que o totem mostra. Ele troca sozinho em até 30 segundos.",
        position: "bottom",
        advanceOn: "click",
        missingMessage: "Cadastre primeiro um aparelho no modo \"Jogo do momento\".",
      },
    ],
    finish: {
      title: "Totem pronto! 🕹️",
      message: "O aparelho guarda o vínculo: não precisa abrir o link de novo. Para trocar de jogo, volte em Aparelhos ou use a engrenagem no totem.",
    },
  },
  {
    key: "play.online-link",
    app: "play",
    title: "Divulgar um jogo online",
    summary: "O público joga no próprio celular por um link ou QR, com cadastro, limite por telefone e, se quiser, código de confirmação pelo WhatsApp.",
    topicPattern: /\b(jogo online|link (do|para o) jogo|jogar (no|pelo) celular|divulgar (o )?jogo|qr (do|para o) jogo|modo online)\b/,
    steps: [
      {
        anchor: "playOnlineTab",
        route: "/play",
        title: "Abra a aba Online",
        message: "Ligue \"Jogo aberto por link\", defina o limite de prêmios por dia e, se tiver número oficial, a confirmação pelo WhatsApp. Depois copie o link ou baixe o QR.",
        position: "bottom",
        advanceOn: "click",
        missingMessage: "Abra primeiro um jogo de prêmios em Meus jogos (Roleta, Raspadinha, Baú, Plinko, Memória, Quebra-cabeça, Caça-palavras ou Quiz).",
      },
    ],
    finish: {
      title: "Link no ar! 🔗",
      message: "Divulgue o link ou o QR. Quem ganhar recebe um código para retirar o prêmio na loja.",
    },
  },
  {
    key: "play.photo-totem",
    app: "play",
    title: "Montar o Foto Totem",
    summary: "A pessoa tira a foto no totem com a moldura da marca, baixa pelo QR e a foto pode ir para o Instagram da empresa depois de aprovada.",
    topicPattern: /\b(foto ?totem|cabine de foto|foto no totem|moldura da foto|selfie no totem)\b/,
    steps: [
      {
        anchor: "playPhotoTab",
        route: "/play",
        title: "Abra a aba Foto",
        message: "Envie a moldura em PNG, escolha a câmera e ligue o Instagram (vai para a fila de aprovação do Planner) e o WhatsApp, se quiser.",
        position: "bottom",
        advanceOn: "click",
        missingMessage: "Adicione primeiro um Foto Totem em Meus jogos. Me peça: \"como monto um jogo de prêmios?\"",
      },
      {
        anchor: "playTotemTab",
        title: "Vincule o totem",
        message: "Na aba Totem, defina a senha e vincule o aparelho. O totem precisa liberar a câmera no navegador.",
        position: "bottom",
        advanceOn: "click",
      },
    ],
    finish: {
      title: "Sorria! 📸",
      message: "Tire uma foto de teste no totem. Com o Instagram ligado, ela aparece na fila de aprovação do Planner.",
    },
  },
  {
    key: "play.live-match",
    app: "play",
    title: "Fazer uma partida de Bingo ou Adedonha",
    summary: "Configure a partida, abra no telão e as pessoas jogam pelo celular lendo o QR Code.",
    topicPattern: /\b(bingo|adedonha|stop|partida ao vivo|telao|qr ?code (da sala|do jogo))\b/,
    steps: [
      {
        anchor: "playLiveTab",
        route: "/play",
        title: "Abra a aba Partida",
        message: "Escolha o Bingo ou a Adedonha em Meus jogos e defina as regras: regra do bingo, ou categorias, tempo e rodadas.",
        position: "bottom",
        advanceOn: "click",
        missingMessage: "Adicione primeiro um Bingo ou uma Adedonha em Meus jogos. Me peça: \"como monto um jogo de prêmios?\"",
      },
      {
        anchor: "playTotemTab",
        title: "Gere o link do telão",
        message: "Na aba Totem, defina a senha e vincule o computador ligado à TV. O link abre o telão com o QR Code da sala.",
        position: "bottom",
        advanceOn: "click",
      },
    ],
    finish: {
      title: "Hora do jogo! 🎱",
      message: "No telão, toque na engrenagem, digite a senha e em Abrir partida. Quando todos entrarem, toque em Começar.",
    },
  },
  {
    key: "play.totem",
    app: "play",
    title: "Colocar o jogo no totem",
    summary: "Defina a senha do admin e vincule o aparelho que vai rodar o jogo.",
    topicPattern: /\b(totem|apk|vincul\w* (o )?aparelho|senha do (admin|totem))\b/,
    steps: [
      {
        anchor: "playTotemTab",
        route: "/play",
        title: "Abra a aba Totem do jogo",
        message: "Escolha o jogo na lista e toque em Totem.",
        position: "bottom",
        advanceOn: "click",
        missingMessage: "Abra um jogo do Órbita Play primeiro. Me peça: \"como crio uma roleta de prêmios?\"",
      },
    ],
    finish: {
      title: "Quase lá! 🎡",
      message: "Salve a senha do admin e toque em Vincular aparelho: abra o link ou o QR no totem. O guia completo do APK está em docs/orbita-play-totem.md.",
    },
  },
  {
    key: "play.create-game",
    app: "play",
    title: "Montar um jogo de prêmios",
    summary: "Adicione um jogo (Roleta, Baú, Plinko, Quiz, Bingo e outros) com a marca do cliente e prêmios com estoque.",
    topicPattern: /\b(roleta|raspadinha|bau|plinko|quiz|quebra-cabeca|caca-palavras|jogo da memoria|jogo de premios?|orbita play|sorteio)\b/,
    steps: [
      {
        anchor: "playNewGame",
        route: "/play",
        title: "Toque no jogo que quer usar",
        message: "Ele vai para Meus jogos. Se tiver, escolha antes o Kit da Marca do cliente: as cores e o logo já vêm prontos.",
        position: "bottom",
        advanceOn: "result",
        resultKind: GUIDE_RESULT_KINDS.playGameCreated,
      },
      {
        anchor: "playPrizesTab",
        title: "Cadastre os prêmios",
        message: "Nome, chance e estoque. Quando o estoque acaba, o prêmio para de sair sozinho.",
        position: "bottom",
        advanceOn: "click",
      },
    ],
    finish: {
      title: "Jogo pronto! 🎉",
      message: "Ajuste o visual na aba Visual e, quando quiser, coloque no totem pela aba Totem.",
    },
  },
];
