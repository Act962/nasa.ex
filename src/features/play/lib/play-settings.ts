import { z } from "zod";
import { PUZZLE_PIECE_OPTIONS, type PuzzlePieceCount } from "./puzzle-cut";
import { levelThatFits } from "./word-search-grid";

// Visual e textos de um jogo do Órbita Play (spec 0204, RF-3 e RF-3a). Configuração livre: nunca filtrada nem somada.

export const PLAY_GAME_TYPES = ["ROULETTE", "SCRATCH", "CHEST", "PLINKO", "MEMORY", "PUZZLE", "WORD_SEARCH", "QUIZ", "BINGO", "WORD_GAME", "PHOTO"] as const;
export type PlayGameTypeValue = (typeof PLAY_GAME_TYPES)[number];

export const PLAY_GAME_TYPE_LABEL: Record<PlayGameTypeValue, string> = {
  ROULETTE: "Roleta",
  SCRATCH: "Raspadinha",
  CHEST: "Baú",
  PLINKO: "Plinko",
  MEMORY: "Jogo da memória",
  PUZZLE: "Quebra-cabeça",
  WORD_SEARCH: "Caça-palavras",
  QUIZ: "Quiz",
  BINGO: "Bingo",
  WORD_GAME: "Adedonha",
  PHOTO: "Foto Totem",
};

/** Título que cada tipo de jogo já traz ao ser criado. */
export const PLAY_DEFAULT_TITLE: Record<PlayGameTypeValue, string> = {
  ROULETTE: "Gire e ganhe!",
  SCRATCH: "Raspe e ganhe!",
  CHEST: "Abra e ganhe!",
  PLINKO: "Solte e ganhe!",
  MEMORY: "Ache os pares e ganhe!",
  PUZZLE: "Monte e ganhe!",
  WORD_SEARCH: "Ache as palavras e ganhe!",
  QUIZ: "Responda e ganhe!",
  BINGO: "Bingo da sorte!",
  WORD_GAME: "Adedonha!",
  PHOTO: "Tire sua foto!",
};

/** Bingo e Adedonha: partida ao vivo, jogadores pelo celular (spec 0205). */
export const PLAY_LIVE_GAME_TYPES: readonly PlayGameTypeValue[] = ["BINGO", "WORD_GAME"];

export function isLivePlayGame(type: PlayGameTypeValue): boolean {
  return PLAY_LIVE_GAME_TYPES.includes(type);
}

/** Jogos que pedem o prêmio direto. Quiz, Foto Totem e partidas ao vivo têm rota própria, que confere antes. */
export function isDirectDrawGame(type: PlayGameTypeValue): boolean {
  return type !== "QUIZ" && type !== "PHOTO" && !isLivePlayGame(type);
}

export const PLAY_REGISTRATION_MODES = ["NONE", "QUICK", "FORM"] as const;
export type PlayRegistrationModeValue = (typeof PLAY_REGISTRATION_MODES)[number];

export const PLAY_REGISTRATION_MODE_LABEL: Record<PlayRegistrationModeValue, string> = {
  NONE: "Sem cadastro (jogo livre)",
  QUICK: "Cadastro rápido (nome e telefone)",
  FORM: "Formulário do Órbita",
};

/** Variáveis do aviso ao ganhar (RF-18, RF-19). */
export const PLAY_NOTICE_VARIABLES = [
  { token: "{{nome}}", label: "Nome do jogador" },
  { token: "{{premio}}", label: "Prêmio" },
  { token: "{{codigo}}", label: "Código do prêmio (jogo online)" },
  { token: "{{jogo}}", label: "Nome do jogo" },
  { token: "{{empresa}}", label: "Nome da empresa" },
] as const;

export const PLAY_LIMITS = ["ONCE", "DAILY", "UNLIMITED"] as const;
export type PlayLimitValue = (typeof PLAY_LIMITS)[number];

export const PLAY_LIMIT_LABEL: Record<PlayLimitValue, string> = {
  ONCE: "1 vez por pessoa",
  DAILY: "1 vez por dia",
  UNLIMITED: "Sem limite",
};

const hexColor = z.string().regex(/^#[0-9a-fA-F]{6}$/);
/** Link completo ou chave do armazenamento (resolvida na tela). */
const mediaRef = z.string().min(1).max(2000);

export const playBackgroundSchema = z.object({
  kind: z.enum(["color", "gradient", "image", "video"]).catch("color"),
  color: hexColor.catch("#0f172a"),
  gradientTo: hexColor.catch("#1e3a8a"),
  imageUrl: mediaRef.nullable().catch(null),
  videoUrl: mediaRef.nullable().catch(null),
});

/** Fundo padrão de todo jogo novo: o desenho do espaço da Órbita, em versão escura. O cliente troca depois. */
export const PLAY_DEFAULT_BACKGROUND_IMAGE = "/play/backgrounds/orbita-padrao.jpg";

/** Fundo padrão de todo jogo: o espaço da Órbita. O cliente troca na seção Fundo. */
export const PLAY_ORBITA_BACKGROUND = { kind: "image", color: "#0a102c", gradientTo: "#1e3a8a", imageUrl: PLAY_DEFAULT_BACKGROUND_IMAGE, videoUrl: null } as const;

export const playGameSettingsSchema = z.object({
  background: playBackgroundSchema.catch(PLAY_ORBITA_BACKGROUND),
  logoUrl: mediaRef.nullable().catch(null),
  startImageUrl: mediaRef.nullable().catch(null),
  /** Quebra-cabeça: imagem montada (sem ela, usa a imagem da tela inicial ou o logo) e tamanho da grade. */
  puzzleImageUrl: mediaRef.nullable().catch(null),
  /** Legado (spec 0204): 3×3 vira 9 peças e 4×4 vira 18. Jogos novos usam `puzzlePieces`. */
  puzzleGrid: z.union([z.literal(3), z.literal(4)]).optional().catch(undefined),
  puzzlePieces: z
    .number()
    .refine((value): value is PuzzlePieceCount => (PUZZLE_PIECE_OPTIONS as readonly number[]).includes(value))
    .nullable()
    .catch(null),
  puzzleRotation: z.boolean().catch(true),
  puzzleReveal: z.boolean().catch(true),
  puzzleTimeLimitMinutes: z.number().int().min(1).max(240).nullable().catch(null),
  /** Caça-palavras: palavras escondidas na grade. O nível decide quantas e de quantas letras entram. */
  wordSearchWords: z
    .array(z.string().trim().min(2).max(14))
    .min(1)
    .max(12)
    .catch(["PREMIO", "SORTE", "BRINDE", "GANHE", "FESTA", "ORBITA"]),
  /** Pequeno 8×8 (até 5 palavras de 7 letras), médio 10×10 (8 de 9) e grande 14×14 (12 de 13, também ao contrário). */
  wordSearchLevel: z.enum(["SMALL", "MEDIUM", "LARGE"]).catch("MEDIUM"),
  fontFamily: z.string().max(80).nullable().catch(null),
  colors: z
    .object({
      primary: hexColor.catch("#2563eb"),
      text: hexColor.catch("#ffffff"),
      button: hexColor.catch("#facc15"),
      buttonText: hexColor.catch("#0f172a"),
      /** Raspadinha: cor da camada que se raspa. Baú: cor do baú. */
      surface: hexColor.catch("#9ca3af"),
    })
    .catch({ primary: "#2563eb", text: "#ffffff", button: "#facc15", buttonText: "#0f172a", surface: "#9ca3af" }),
  texts: z
    .object({
      title: z.string().max(80).catch("Gire e ganhe!"),
      startButton: z.string().max(40).catch("Toque para jogar"),
      winTitle: z.string().max(80).catch("Parabéns!"),
      loseTitle: z.string().max(80).catch("Não foi dessa vez"),
      resultHint: z.string().max(160).catch("Mostre esta tela para retirar seu prêmio."),
      soldOut: z.string().max(120).catch("Prêmios esgotados. Obrigado por participar!"),
      alreadyPlayed: z.string().max(120).catch("Você já participou. Obrigado!"),
    })
    .catch({
      title: "Gire e ganhe!",
      startButton: "Toque para jogar",
      winTitle: "Parabéns!",
      loseTitle: "Não foi dessa vez",
      resultHint: "Mostre esta tela para retirar seu prêmio.",
      soldOut: "Prêmios esgotados. Obrigado por participar!",
      alreadyPlayed: "Você já participou. Obrigado!",
    }),
});

const DEFAULT_REGISTRATION = {
  emailField: "hidden" as const,
  title: "Cadastre-se para jogar",
  submitButton: "Continuar",
  privacyText: "Li e aceito que meus dados sejam usados para participar da ação.",
  contactText: "Aceito receber o aviso do prêmio pelo WhatsApp e e-mail.",
};

const DEFAULT_NOTICES = {
  whatsapp: { isEnabled: false, templateName: null, templateLanguage: null, templateParams: [] as string[] },
  email: {
    isEnabled: false,
    subject: "Você ganhou {{premio}}!",
    body: "Olá, {{nome}}!\n\nVocê ganhou {{premio}} no jogo {{jogo}}. Mostre esta mensagem para retirar seu prêmio.\n\n{{empresa}}",
  },
};

const DEFAULT_QUIZ = {
  questions: [
    { id: "q1", text: "Em que ano a empresa foi fundada?", options: ["2010", "2015", "2020"], correctIndex: 0 },
    { id: "q2", text: "Qual é o nosso produto mais vendido?", options: ["Produto A", "Produto B", "Produto C"], correctIndex: 1 },
    { id: "q3", text: "Em quantas cidades estamos?", options: ["1", "3", "5"], correctIndex: 2 },
  ],
  minCorrect: 2,
  secondsPerQuestion: 20,
  rankingTitle: "Ranking do Quiz",
  rankingPeriod: "today" as const,
  prizeMode: "correct_wins" as const,
  rankingPrizeText: "Os primeiros do ranking ganham prêmios no fim do evento!",
};

export const playQuizQuestionSchema = z.object({
  id: z.string().min(1).max(40),
  text: z.string().trim().min(1).max(200),
  options: z.array(z.string().trim().min(1).max(80)).min(2).max(4),
  correctIndex: z.number().int().min(0).max(3),
});

/** Quiz (fase 3): as perguntas com a resposta certa ficam no servidor; o totem recebe sem o gabarito. */
export const playQuizSettingsSchema = z
  .object({
    questions: z.array(playQuizQuestionSchema).min(1).max(20).catch(DEFAULT_QUIZ.questions),
    minCorrect: z.number().int().min(0).max(20).catch(DEFAULT_QUIZ.minCorrect),
    secondsPerQuestion: z.number().int().min(5).max(120).catch(DEFAULT_QUIZ.secondsPerQuestion),
    rankingTitle: z.string().max(80).catch(DEFAULT_QUIZ.rankingTitle),
    rankingPeriod: z.enum(["today", "all"]).catch(DEFAULT_QUIZ.rankingPeriod),
    /** correct_wins: acertou o mínimo, ganha um prêmio do estoque. ranking: sem prêmio na hora; os primeiros ganham no fim. */
    prizeMode: z.enum(["correct_wins", "ranking"]).catch(DEFAULT_QUIZ.prizeMode),
    rankingPrizeText: z.string().max(160).catch(DEFAULT_QUIZ.rankingPrizeText),
  })
  .catch(DEFAULT_QUIZ);

export type PlayQuizSettings = z.infer<typeof playQuizSettingsSchema>;

const DEFAULT_BINGO = { markMode: "auto" as const, winRule: "line" as const, allowLateJoin: true };

/** Bingo (spec 0205): marcação automática ou manual e regra para ganhar. */
export const playBingoSettingsSchema = z
  .object({
    markMode: z.enum(["auto", "manual"]).catch(DEFAULT_BINGO.markMode),
    winRule: z.enum(["line", "corners", "full"]).catch(DEFAULT_BINGO.winRule),
    allowLateJoin: z.boolean().catch(DEFAULT_BINGO.allowLateJoin),
  })
  .catch(DEFAULT_BINGO);

export type PlayBingoSettings = z.infer<typeof playBingoSettingsSchema>;

export const PLAY_WORD_GAME_DEFAULT_CATEGORIES = ["Nome", "Cidade", "Fruta", "Animal", "Marca", "Objeto"];

const DEFAULT_WORD_GAME = {
  categories: PLAY_WORD_GAME_DEFAULT_CATEGORIES,
  roundSeconds: 60,
  rounds: 5,
  includeHardLetters: false,
  winners: 1,
  allowLateJoin: false,
  leavePolicy: "warn" as const,
};

/** Saída da tela abaixo disso não conta: notificação ou toque rápido em outra coisa. */
export const WORD_GAME_LEAVE_TOLERANCE_SECONDS = 3;

/** Adedonha (spec 0205): categorias, tempo, rodadas, letras difíceis e quantos ganham. */
export const playWordGameSettingsSchema = z
  .object({
    categories: z.array(z.string().trim().min(1).max(30)).min(3).max(8).catch(DEFAULT_WORD_GAME.categories),
    roundSeconds: z.number().int().min(20).max(300).catch(DEFAULT_WORD_GAME.roundSeconds),
    rounds: z.number().int().min(1).max(15).catch(DEFAULT_WORD_GAME.rounds),
    includeHardLetters: z.boolean().catch(DEFAULT_WORD_GAME.includeHardLetters),
    winners: z.number().int().min(1).max(10).catch(DEFAULT_WORD_GAME.winners),
    allowLateJoin: z.boolean().catch(DEFAULT_WORD_GAME.allowLateJoin),
    /** Jogador saiu da tela na rodada (pesquisar no Google ou numa IA): só avisa no telão ou zera a rodada dele. */
    leavePolicy: z.enum(["warn", "zero"]).catch(DEFAULT_WORD_GAME.leavePolicy),
  })
  .catch(DEFAULT_WORD_GAME);

export type PlayWordGameSettings = z.infer<typeof playWordGameSettingsSchema>;

/** Variáveis do envio da foto pelo WhatsApp (spec 0206). */
export const PLAY_PHOTO_VARIABLES = [
  { token: "{{nome}}", label: "Nome da pessoa" },
  { token: "{{jogo}}", label: "Nome do jogo" },
  { token: "{{empresa}}", label: "Nome da empresa" },
  { token: "{{foto}}", label: "Link da foto" },
] as const;

const DEFAULT_PHOTO = {
  frameUrl: null as string | null,
  frameOrientation: "portrait" as const,
  logoPosition: "bottom" as const,
  facingMode: "user" as const,
  isMirrored: true,
  maxAttempts: 3,
  imageConsentText: "Autorizo o uso da minha imagem nas redes sociais da empresa.",
  instagram: { isEnabled: false, format: "STATIC" as const, caption: "Olha quem passou por aqui! 📸 {{jogo}}" },
  whatsapp: { isEnabled: false, templateName: null as string | null, templateLanguage: null as string | null, templateParams: [] as string[], hasImageHeader: false },
  cameraSource: "DEVICE" as const,
  screenSeconds: 15,
  showResultOn: "BOTH" as const,
  downloadOn: "PHONE" as const,
  frames: [] as PlayPhotoFrame[],
  allowEdit: true,
  editSeconds: 90,
  screenConsentText: "Aceito que minha foto apareça na tela do totem.",
  slideshow: { isEnabled: false, seconds: 5, periodHours: 24 as 6 | 24 | 72, moderation: "DIRECT" as "DIRECT" | "APPROVE" },
  transition: "fade" as PlayPhotoTransition,
  countdownSeconds: 3 as PlayPhotoCountdown,
};

export const PLAY_PHOTO_COUNTDOWNS = [3, 5, 10] as const;
export type PlayPhotoCountdown = (typeof PLAY_PHOTO_COUNTDOWNS)[number];

export const PLAY_PHOTO_TRANSITIONS = ["fade", "zoom", "slide", "rise", "none"] as const;
export type PlayPhotoTransition = (typeof PLAY_PHOTO_TRANSITIONS)[number];

export type PlayPhotoFrame = { id: string; name: string; url: string; orientation: "portrait" | "landscape" };
export const PLAY_PHOTO_MAX_FRAMES = 8;

/** Foto Totem (spec 0206): moldura, câmera, Instagram (fila do Planner) e WhatsApp. */
export const playPhotoSettingsSchema = z
  .object({
    frameUrl: z.string().max(500).nullable().catch(DEFAULT_PHOTO.frameUrl),
    frameOrientation: z.enum(["portrait", "landscape"]).catch(DEFAULT_PHOTO.frameOrientation),
    logoPosition: z.enum(["top", "bottom", "none"]).catch(DEFAULT_PHOTO.logoPosition),
    facingMode: z.enum(["user", "environment"]).catch(DEFAULT_PHOTO.facingMode),
    isMirrored: z.boolean().catch(DEFAULT_PHOTO.isMirrored),
    maxAttempts: z.number().int().min(1).max(5).catch(DEFAULT_PHOTO.maxAttempts),
    imageConsentText: z.string().max(200).catch(DEFAULT_PHOTO.imageConsentText),
    instagram: z
      .object({
        isEnabled: z.boolean().catch(false),
        format: z.enum(["STATIC", "STORY"]).catch("STATIC"),
        caption: z.string().max(2000).catch(DEFAULT_PHOTO.instagram.caption),
      })
      .catch(DEFAULT_PHOTO.instagram),
    whatsapp: z
      .object({
        isEnabled: z.boolean().catch(false),
        templateName: z.string().max(512).nullable().catch(null),
        templateLanguage: z.string().max(20).nullable().catch(null),
        templateParams: z.array(z.string().max(40)).max(20).catch([]),
        hasImageHeader: z.boolean().catch(false),
      })
      .catch(DEFAULT_PHOTO.whatsapp),
    /** Quem tira a foto (spec 0211): o próprio aparelho (câmera ou webcam) ou o celular do visitante. */
    cameraSource: z.enum(["DEVICE", "VISITOR_PHONE"]).catch(DEFAULT_PHOTO.cameraSource),
    screenSeconds: z.number().int().min(5).max(60).catch(DEFAULT_PHOTO.screenSeconds),
    showResultOn: z.enum(["PHONE", "SCREEN", "BOTH"]).catch(DEFAULT_PHOTO.showResultOn),
    downloadOn: z.enum(["PHONE", "SCREEN", "BOTH"]).catch(DEFAULT_PHOTO.downloadOn),
    /** Várias molduras (spec 0213): o visitante escolhe no totem. A primeira da lista é a padrão. */
    frames: z
      .array(z.object({ id: z.string().max(40), name: z.string().trim().max(40), url: z.string().max(500), orientation: z.enum(["portrait", "landscape"]) }))
      .max(PLAY_PHOTO_MAX_FRAMES)
      .catch([]),
    /** Edição antes de salvar (spec 0213): emojis, desenho e texto. */
    allowEdit: z.boolean().catch(DEFAULT_PHOTO.allowEdit),
    editSeconds: z.number().int().min(30).max(300).catch(DEFAULT_PHOTO.editSeconds),
    /** Slide das fotos com o totem parado (spec 0213): só de quem aceitou. */
    screenConsentText: z.string().max(200).catch(DEFAULT_PHOTO.screenConsentText),
    slideshow: z
      .object({
        isEnabled: z.boolean().catch(false),
        seconds: z.number().int().min(3).max(15).catch(5),
        periodHours: z.union([z.literal(6), z.literal(24), z.literal(72)]).catch(24),
        moderation: z.enum(["DIRECT", "APPROVE"]).catch("DIRECT"),
      })
      .catch(DEFAULT_PHOTO.slideshow),
    /** Como uma foto entra no lugar da outra, no slide e no telão. */
    transition: z.enum(PLAY_PHOTO_TRANSITIONS).catch(DEFAULT_PHOTO.transition),
    /** Contagem antes de tirar a foto. */
    countdownSeconds: z.union([z.literal(3), z.literal(5), z.literal(10)]).catch(DEFAULT_PHOTO.countdownSeconds),
  })
  .catch(DEFAULT_PHOTO);

/** Molduras do formato da foto. Jogo antigo, com uma moldura só (`frameUrl`), vira uma lista de uma (spec 0213, RF-3). */
export function photoFramesOf(photo: { frames: PlayPhotoFrame[]; frameUrl: string | null; frameOrientation: "portrait" | "landscape" }): PlayPhotoFrame[] {
  const frames = photo.frames.length > 0 ? photo.frames : photo.frameUrl ? [{ id: "legacy", name: "Moldura", url: photo.frameUrl, orientation: photo.frameOrientation }] : [];
  return frames.filter((frame) => frame.orientation === photo.frameOrientation && frame.url);
}

export function photoShowsOn(where: "PHONE" | "SCREEN" | "BOTH", screen: "PHONE" | "SCREEN"): boolean {
  return where === "BOTH" || where === screen;
}

export type PlayPhotoSettings = z.infer<typeof playPhotoSettingsSchema>;

/** Troca {{nome}}, {{jogo}}, {{empresa}} e {{foto}} na legenda e no modelo da foto. */
export function fillPlayPhotoVariables(text: string, values: { nome: string; jogo: string; empresa: string; foto: string }): string {
  return text.replace(/\{\{\s*(nome|jogo|empresa|foto)\s*\}\}/g, (_match, key: keyof typeof values) => values[key]);
}

/** Jogos que podem ser divulgados por link aberto (spec 0207, 3.3). */
export const PLAY_ONLINE_GAME_TYPES = ["ROULETTE", "SCRATCH", "CHEST", "PLINKO", "MEMORY", "PUZZLE", "WORD_SEARCH", "QUIZ"] as const;

export function isOnlinePlayGame(type: string): boolean {
  return (PLAY_ONLINE_GAME_TYPES as readonly string[]).includes(type);
}

const DEFAULT_ONLINE = {
  isEnabled: false,
  endsAt: null as string | null,
  requirePhoneCode: false,
  codeTemplateName: null as string | null,
  codeTemplateLanguage: null as string | null,
  dailyPrizeLimit: null as number | null,
  ipHourlyLimit: 10,
};

/** Modo online (spec 0207): link aberto, confirmação por WhatsApp e freios contra esvaziar o estoque. */
export const playOnlineSettingsSchema = z
  .object({
    isEnabled: z.boolean().catch(false),
    endsAt: z.string().datetime({ offset: true }).nullable().catch(null),
    requirePhoneCode: z.boolean().catch(false),
    codeTemplateName: z.string().max(512).nullable().catch(null),
    codeTemplateLanguage: z.string().max(20).nullable().catch(null),
    dailyPrizeLimit: z.number().int().min(1).max(100_000).nullable().catch(null),
    ipHourlyLimit: z.number().int().min(1).max(1000).catch(DEFAULT_ONLINE.ipHourlyLimit),
  })
  .catch(DEFAULT_ONLINE);

export type PlayOnlineSettings = z.infer<typeof playOnlineSettingsSchema>;

/** O link aberto aceita jogada agora? (RS-7) */
export function isOnlineModeOpen(online: PlayOnlineSettings, now = new Date()): boolean {
  if (!online.isEnabled) return false;
  return !online.endsAt || new Date(online.endsAt) > now;
}

/** Cadastro rápido e aviso ao ganhar (spec 0204, RF-16, RF-18, RF-19). */
export const playExtraSettingsSchema = z.object({
  quiz: playQuizSettingsSchema,
  bingo: playBingoSettingsSchema,
  wordGame: playWordGameSettingsSchema,
  photo: playPhotoSettingsSchema,
  online: playOnlineSettingsSchema,
  registration: z
    .object({
      emailField: z.enum(["hidden", "optional", "required"]).catch("hidden"),
      title: z.string().max(80).catch(DEFAULT_REGISTRATION.title),
      submitButton: z.string().max(40).catch(DEFAULT_REGISTRATION.submitButton),
      privacyText: z.string().max(300).catch(DEFAULT_REGISTRATION.privacyText),
      contactText: z.string().max(200).catch(DEFAULT_REGISTRATION.contactText),
    })
    .catch(DEFAULT_REGISTRATION),
  notices: z
    .object({
      whatsapp: z
        .object({
          isEnabled: z.boolean().catch(false),
          templateName: z.string().max(512).nullable().catch(null),
          templateLanguage: z.string().max(20).nullable().catch(null),
          templateParams: z.array(z.string().max(40)).max(20).catch([]),
        })
        .catch(DEFAULT_NOTICES.whatsapp),
      email: z
        .object({
          isEnabled: z.boolean().catch(false),
          subject: z.string().max(150).catch(DEFAULT_NOTICES.email.subject),
          body: z.string().max(4000).catch(DEFAULT_NOTICES.email.body),
        })
        .catch(DEFAULT_NOTICES.email),
    })
    .catch(DEFAULT_NOTICES),
});

export const playFullSettingsSchema = playGameSettingsSchema.merge(playExtraSettingsSchema);

export type PlayGameSettings = z.infer<typeof playFullSettingsSchema>;

/** Troca {{nome}}, {{premio}}, {{jogo}}, {{empresa}} e {{codigo}} pelos valores da jogada. */
export function fillPlayNoticeVariables(text: string, values: { nome: string; premio: string; jogo: string; empresa: string; codigo: string }): string {
  return text.replace(/\{\{\s*(nome|premio|jogo|empresa|codigo)\s*\}\}/g, (_match, key: keyof typeof values) => values[key]);
}

/**
 * O que pode ir para o aparelho ou o navegador do público: sem modelo do aviso, sem gabarito do Quiz
 * e sem os modelos do código de confirmação (spec 0204 e 0207, RS-4).
 */
export function toDeviceSafeSettings(parsed: PlayGameSettings): PlayGameSettings {
  const blank = playFullSettingsSchema.parse({});
  const quizWithoutAnswers = { ...parsed.quiz, questions: parsed.quiz.questions.map((question) => ({ ...question, correctIndex: -1 })) };
  return { ...parsed, notices: blank.notices, quiz: quizWithoutAnswers, online: { ...parsed.online, codeTemplateName: null, codeTemplateLanguage: null } };
}

/** Quantidade de peças do quebra-cabeça, com os jogos antigos de grade 3×3 e 4×4 convertidos (spec 0209, RF-8). */
export function puzzlePieceCount(settings: Pick<PlayGameSettings, "puzzlePieces" | "puzzleGrid">): PuzzlePieceCount {
  if (settings.puzzlePieces) return settings.puzzlePieces;
  if (settings.puzzleGrid === 4) return 18;
  if (settings.puzzleGrid === 3) return 9;
  return 50;
}

/** Lê o JSON gravado; campo inválido ou ausente cai no padrão (registros antigos e edição manual). */
export function parsePlayGameSettings(raw: unknown): PlayGameSettings {
  const stored = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const settings = playFullSettingsSchema.parse(stored);
  // Caça-palavras de antes dos níveis: o menor nível em que todas as palavras continuam cabendo.
  return stored.wordSearchLevel ? settings : { ...settings, wordSearchLevel: levelThatFits(settings.wordSearchWords) };
}

/** Visual inicial a partir de um Kit da Marca (RF-3a): cores, logo e fonte. O fundo continua o da Órbita. */
export function settingsFromBrandKit(brandKit: { palette: string[]; logos: unknown; fontHeading: string | null }): Partial<PlayGameSettings> {
  const palette = brandKit.palette.filter((color) => /^#[0-9a-fA-F]{6}$/.test(color));
  const logos = (brandKit.logos ?? {}) as Record<string, unknown>;
  const logoUrl = [logos.white, logos.horizontal, logos.color, logos.icon].find((value): value is string => typeof value === "string" && value.startsWith("http")) ?? null;
  const [primary, secondary, accent] = palette;
  return {
    logoUrl,
    fontFamily: brandKit.fontHeading,
    colors: {
      primary: primary ?? "#2563eb",
      text: "#ffffff",
      button: accent ?? secondary ?? "#facc15",
      buttonText: "#0f172a",
      surface: "#9ca3af",
    },
  };
}

/** Contraste WCAG entre duas cores; abaixo de 3 a prévia avisa (caso de borda da spec). */
export function contrastRatio(foreground: string, background: string): number {
  const luminance = (hex: string) => {
    const channels = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255);
    const [red, green, blue] = channels.map((channel) => (channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
    return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
  };
  const [lighter, darker] = [luminance(foreground), luminance(background)].sort((first, second) => second - first);
  return (lighter + 0.05) / (darker + 0.05);
}
