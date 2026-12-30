// Conferência da spec 0204 (Órbita Play, fase 1): sorteio por peso, estoque, contraste e estoque editado.
import { eligiblePrizes, pickPrize } from "../src/features/play/lib/pick-prize";
import { requiredCorrectAnswers, scoreQuiz } from "../src/features/play/lib/quiz-scoring";
import { buildWordSearchGrid, wordsForLevel } from "../src/features/play/lib/word-search-grid";
import { ORBITA_PLAY_FRAMES } from "../src/features/play/lib/orbita-frames";
import { existsSync } from "node:fs";
import { contrastRatio, isDirectDrawGame, parsePlayGameSettings, settingsFromBrandKit } from "../src/features/play/lib/play-settings";

let failures = 0;
function check(label: string, isOk: boolean, detail = "") {
  console.log(`${isOk ? "✔" : "✘"} ${label}${isOk ? "" : ` ${detail}`}`);
  if (!isOk) failures += 1;
}

const prizeA = { id: "A", weight: 1, stockLeft: 1 as number | null, isActive: true };
const prizeB = { id: "B", weight: 1, stockLeft: null as number | null, isActive: true };
check("peso: random baixo pega o primeiro", pickPrize([prizeA, prizeB], 0.1)?.id === "A");
check("peso: random alto pega o segundo", pickPrize([prizeA, prizeB], 0.9)?.id === "B");
check("CA-1 prêmio sem estoque nunca sai", pickPrize([{ ...prizeA, stockLeft: 0 }, prizeB], 0.01)?.id === "B");
check("CA-8 tudo esgotado: nada sai", pickPrize([{ ...prizeA, stockLeft: 0 }], 0.5) === null);
check("prêmio inativo fica de fora", eligiblePrizes([{ ...prizeA, isActive: false }, prizeB]).length === 1);
check("peso zero fica de fora", eligiblePrizes([{ ...prizeA, weight: 0 }, prizeB]).length === 1);

const counts: Record<string, number> = { A: 0, C: 0 };
for (let index = 0; index < 20_000; index += 1) {
  const picked = pickPrize([{ id: "A", weight: 1, stockLeft: null, isActive: true }, { id: "C", weight: 3, stockLeft: null, isActive: true }]);
  if (picked) counts[picked.id] += 1;
}
const share = counts.C / 20_000;
check("chance 3 sai ~75% das vezes", share > 0.72 && share < 0.78, `(saiu ${Math.round(share * 100)}%)`);

const settings = parsePlayGameSettings({ colors: { primary: "não é cor" } });
check("visual inválido cai no padrão", settings.colors.primary === "#2563eb");
check("visual vazio tem textos padrão", parsePlayGameSettings(null).texts.startButton === "Toque para jogar");
const fromKit = settingsFromBrandKit({ palette: ["#ff0000", "#00ff00", "#0000ff"], logos: { color: "https://exemplo.com/logo.png" }, fontHeading: "Inter" });
check("CA-9 kit da marca aplica cor e logo", fromKit.colors?.primary === "#ff0000" && fromKit.logoUrl === "https://exemplo.com/logo.png");
check("contraste branco no preto é alto", contrastRatio("#ffffff", "#000000") > 20);
check("contraste cinza no cinza é baixo", contrastRatio("#777777", "#888888") < 3);

check("RS-1 Quiz, Foto e partida ao vivo não sorteiam direto", (["QUIZ", "PHOTO", "BINGO", "WORD_GAME"] as const).every((type) => !isDirectDrawGame(type)));
check("RS-1 Roleta e Quebra-cabeça sorteiam direto", isDirectDrawGame("ROULETTE") && isDirectDrawGame("PUZZLE"));
const quiz = { ...parsePlayGameSettings(null).quiz, secondsPerQuestion: 20, questions: [{ id: "q1", text: "2 + 2?", options: ["3", "4"], correctIndex: 1 }] };
check("0204 mínimo de acertos nunca passa do número de perguntas", requiredCorrectAnswers({ ...quiz, minCorrect: 2 }) === 1 && requiredCorrectAnswers({ ...quiz, minCorrect: 0 }) === 0);
const instantScore = scoreQuiz(quiz, [{ questionId: "q1", optionIndex: 1, elapsedMs: 0 }]).score;
const fastHumanScore = scoreQuiz(quiz, [{ questionId: "q1", optionIndex: 1, elapsedMs: 700 }]).score;
check("Quiz: tempo zero informado pelo navegador não rende mais que o possível", instantScore === fastHumanScore && instantScore < 1500);

const oldWords = ["INAUGURACAO", "SORTE"];
const oldGame = parsePlayGameSettings({ wordSearchWords: oldWords });
check("0204 caça-palavras antigo não perde palavra comprida", oldGame.wordSearchLevel === "LARGE" && buildWordSearchGrid(oldWords, oldGame.wordSearchLevel).words.length === 2);
check("0204 caça-palavras antigo com palavras curtas fica no Médio", parsePlayGameSettings({ wordSearchWords: ["SORTE"] }).wordSearchLevel === "MEDIUM");
check("0204 nível escolhido é respeitado, e sem palavra que caiba dá para barrar", wordsForLevel(oldWords.slice(0, 1), parsePlayGameSettings({ wordSearchWords: oldWords, wordSearchLevel: "SMALL" }).wordSearchLevel).length === 0);
const missingFrames = ORBITA_PLAY_FRAMES.filter((frame) => !existsSync(`public${frame.url}`)).map((frame) => frame.url);
check("0213 toda moldura pronta existe no servidor", missingFrames.length === 0, missingFrames.join(", "));

console.log(failures === 0 ? "\nTudo certo" : `\n${failures} falharam`);
process.exit(failures === 0 ? 0 : 1);
