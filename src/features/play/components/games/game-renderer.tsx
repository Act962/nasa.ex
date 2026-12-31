"use client";

import type { GameRendererProps } from "../../lib/play-types";
import { ChestGame } from "./chest-game";
import { MemoryGame } from "./memory-game";
import { PlinkoGame } from "./plinko-game";
import { PuzzleGame } from "./puzzle-game";
import { QuizGame } from "./quiz-game";
import { WordSearchGame } from "./word-search-game";
import { RouletteGame } from "./roulette-game";
import { ScratchGame } from "./scratch-game";
import { LivePreview } from "./live-preview";
import { PhotoBooth } from "./photo-booth";

// Escolhe a animação pelo tipo; o motor de prêmios é o mesmo (spec 0204, D-1).
export function GameRenderer(props: GameRendererProps) {
  if (props.type === "SCRATCH") return <ScratchGame {...props} />;
  if (props.type === "CHEST") return <ChestGame {...props} />;
  if (props.type === "PLINKO") return <PlinkoGame {...props} />;
  if (props.type === "MEMORY") return <MemoryGame {...props} />;
  if (props.type === "PUZZLE") return <PuzzleGame {...props} />;
  if (props.type === "WORD_SEARCH") return <WordSearchGame {...props} />;
  if (props.type === "QUIZ") return <QuizGame {...props} />;
  if (props.type === "BINGO" || props.type === "WORD_GAME") return <LivePreview {...props} />;
  if (props.type === "PHOTO") {
    return <PhotoBooth settings={props.settings} screenConsentText={props.photoScreenConsentText} onUpload={props.onPhotoUpload ?? (async () => null)} onFinished={props.onPhotoDone ?? (() => undefined)} isPreview={!props.onPhotoUpload} />;
  }
  return <RouletteGame {...props} />;
}
