import type { PlayGameSettings, PlayGameTypeValue } from "./play-settings";

// Tipos compartilhados entre a prévia do painel e o totem (spec 0204).

export type PlayPrizeView = { id: string; name: string; imageUrl: string | null; color: string | null; isLosing: boolean };

export type PlayResult = { prize: PlayPrizeView };

export type GameRendererProps = {
  type: PlayGameTypeValue;
  prizes: PlayPrizeView[];
  settings: PlayGameSettings;
  /** Pede o resultado ao servidor; a animação termina no prêmio que ele devolver (RF-9). */
  onPlay: () => Promise<PlayResult | null>;
  onFinished: (result: PlayResult) => void;
  isDisabled?: boolean;
  /** Quiz: manda as respostas para correção no servidor e devolve o resultado com acertos e posição. */
  onQuizFinish?: (answers: { questionId: string; optionIndex: number | null; elapsedMs: number }[]) => Promise<QuizFinishResult | null>;
  /** Foto Totem: envia a foto montada e devolve o link da página da foto (spec 0206). Ausente = prévia do painel. */
  onPhotoUpload?: (jpegDataUrl: string, options: { acceptsScreen: boolean }) => Promise<string | null>;
  /** Foto sem cadastro (spec 0215, RF-9): texto da caixinha de aparecer na tela; ausente = sem caixinha. */
  photoScreenConsentText?: string | null;
  onPhotoDone?: () => void;
  /** Andamento salvo para continuar e a gravação dele (quebra-cabeça, memória, caça-palavras e quiz; specs 0209 e 0210). */
  savedProgress?: unknown;
  onSaveProgress?: (encodedProgress: string) => Promise<void>;
  /** Limite de peças do quebra-cabeça no canal. */
  maxPuzzlePieces?: number;
  /** Sai do jogo sem terminar (tempo máximo do totem). */
  onExit?: () => void;
};

export type QuizFinishResult = PlayResult & { correct: number; total: number; rankPosition: number | null };
