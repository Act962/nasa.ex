// Conferência da spec 0205 (Órbita Play, fase 4): cartela, sorteio e bingo; pontos da Adedonha; código da sala.
import { BINGO_FREE_CELL, drawNextBingoNumber, generateBingoCard, hasBingo, type BingoCard } from "../src/features/play/lib/bingo-card";
import { drawWordGameLetter, normalizeWordAnswer, scoreWordGameRound } from "../src/features/play/lib/word-game-scoring";
import { newRoomCode, normalizeRoomCode } from "../src/features/play/lib/live-room-code";
import { parsePlayGameSettings } from "../src/features/play/lib/play-settings";

let failures = 0;
function check(label: string, isOk: boolean, detail = "") {
  console.log(`${isOk ? "✔" : "✘"} ${label}${isOk ? "" : ` ${detail}`}`);
  if (!isOk) failures += 1;
}

// Cartela
const card = generateBingoCard();
const columnsOk = [0, 1, 2, 3, 4].every((columnIndex) =>
  card.every((row, rowIndex) => {
    const cell = row[columnIndex];
    if (rowIndex === 2 && columnIndex === 2) return cell === BINGO_FREE_CELL;
    return cell >= columnIndex * 15 + 1 && cell <= columnIndex * 15 + 15;
  }),
);
check("cartela: cada coluna na faixa certa e centro livre", columnsOk);
check("cartela: 24 números sem repetir", new Set(card.flat().filter((cell) => cell !== BINGO_FREE_CELL)).size === 24);

// CA-2: 75 sorteios sem repetir; o 76º diz que acabou
const drawn: number[] = [];
for (let index = 0; index < 75; index += 1) {
  const number = drawNextBingoNumber(drawn);
  if (number !== null) drawn.push(number);
}
check("CA-2 75 sorteios, nenhum repetido", new Set(drawn).size === 75 && drawn.length === 75);
check("CA-2 76º sorteio: acabaram", drawNextBingoNumber(drawn) === null);

// CA-3: regras
const fixed: BingoCard = [
  [1, 16, 31, 46, 61],
  [2, 17, 32, 47, 62],
  [3, 18, BINGO_FREE_CELL, 48, 63],
  [4, 19, 34, 49, 64],
  [5, 20, 35, 50, 65],
];
check("CA-3 linha sem fechar: recusa", !hasBingo(fixed, [1, 16, 31, 46], null, "line"));
check("CA-3 linha horizontal fechada: vale", hasBingo(fixed, [1, 16, 31, 46, 61], null, "line"));
check("CA-3 coluna fechada: vale", hasBingo(fixed, [1, 2, 3, 4, 5], null, "line"));
check("CA-3 diagonal com o centro livre: vale", hasBingo(fixed, [1, 17, 49, 65], null, "line"));
check("CA-3 cantos: só com os quatro", !hasBingo(fixed, [1, 61, 5], null, "corners") && hasBingo(fixed, [1, 61, 5, 65], null, "corners"));
check("CA-3 cartela cheia: linha não basta", !hasBingo(fixed, [1, 16, 31, 46, 61], null, "full"));
check("CA-3 cartela cheia completa: vale", hasBingo(fixed, fixed.flat(), null, "full"));

// CA-5: marcação manual
check("CA-5 manual: marcou mas não saiu, não conta", !hasBingo(fixed, [1, 16, 31, 46], [1, 16, 31, 46, 61], "line"));
check("CA-5 manual: saiu mas não marcou, não conta", !hasBingo(fixed, [1, 16, 31, 46, 61], [1, 16, 31, 46], "line"));
check("CA-5 manual: saiu e marcou, vale", hasBingo(fixed, [1, 16, 31, 46, 61], [1, 16, 31, 46, 61], "line"));

// CA-6: pontos
check("CA-6 acento e maiúscula não diferenciam", normalizeWordAnswer("  São   Paulo ") === normalizeWordAnswer("sao paulo"));
const players = [
  { playerId: "ana", answers: ["Maria", "Manaus", ""], annulled: [] },
  { playerId: "bia", answers: ["maria", "Macapá", "Banana"], annulled: [] },
  { playerId: "caio", answers: ["Marcos", "manaus", "Melão"], annulled: [] },
];
const scored = scoreWordGameRound("M", 3, players);
const pointsOf = (playerId: string) => scored.find((score) => score.playerId === playerId)?.points.join(",");
check("CA-6 Maria repetida 5, Manaus repetida 5, vazia 0", pointsOf("ana") === "5,5,0", pointsOf("ana"));
check("CA-6 Macapá única 10, Banana com letra errada 0", pointsOf("bia") === "5,10,0", pointsOf("bia"));
check("CA-6 Marcos único 10, Melão único 10", pointsOf("caio") === "10,5,10", pointsOf("caio"));

// CA-7: anulada vira 0 e libera a outra como única
const withAnnul = scoreWordGameRound("M", 3, players.map((player) => (player.playerId === "caio" ? { ...player, annulled: [1] } : player)));
const annulledPoints = (playerId: string) => withAnnul.find((score) => score.playerId === playerId)?.points.join(",");
check("CA-7 anulada vale 0", annulledPoints("caio") === "10,0,10", annulledPoints("caio"));
check("CA-7 Manaus da Ana volta a ser única (10)", annulledPoints("ana") === "5,10,0", annulledPoints("ana"));

// Letras
const easyDraws = new Set(Array.from({ length: 500 }, () => drawWordGameLetter([], false)));
check("letras difíceis ficam de fora por padrão", !["K", "W", "X", "Y", "Z"].some((letter) => easyDraws.has(letter)));
check("letra não repete enquanto houver outras", drawWordGameLetter("ABCDEFGHIJLMNOPQRSTU".split(""), false) === "V");

// Código da sala
const code = newRoomCode();
check("código da sala com 4 caracteres, sem 0/O/1/I", /^[A-HJ-NP-Z2-9]{4}$/.test(code), code);
check("código digitado em minúsculas funciona", normalizeRoomCode(" k7p2 ") === "K7P2");

// Configuração
const defaults = parsePlayGameSettings({});
check("Adedonha padrão: 6 categorias, 60 s, 5 rodadas", defaults.wordGame.categories.length === 6 && defaults.wordGame.roundSeconds === 60 && defaults.wordGame.rounds === 5);
check("Bingo padrão: linha e marcação automática", defaults.bingo.winRule === "line" && defaults.bingo.markMode === "auto");
check("menos de 3 categorias cai no padrão", parsePlayGameSettings({ wordGame: { categories: ["A", "B"] } }).wordGame.categories.length === 6);

if (failures > 0) {
  console.log(`\n${failures} conferência(s) falharam.`);
  process.exit(1);
}
console.log("\nTudo certo.");
