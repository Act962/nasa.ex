// Conferência do corte do quebra-cabeça (spec 0209, CA-1): toda borda entre duas peças vizinhas
// é a mesma curva nas duas, e as bordas da foto são retas. Rodar: npx tsx scripts/play-puzzle-qa-check.ts
import { puzzleEdgesFor, puzzleGridFor, puzzlePieceSegments } from "../src/features/play/lib/puzzle-cut";

type Point = { x: number; y: number };
const near = (a: Point, b: Point) => Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9;
let failures = 0;

for (const [pieces, aspect] of [[9, 1], [100, 1.5], [1000, 16 / 9], [2000, 0.75]] as const) {
  const grid = puzzleGridFor(pieces, aspect);
  const cellWidth = 1;
  const cellHeight = (1 / aspect) * (grid.cols / grid.rows);
  const edges = puzzleEdgesFor(12345 + pieces, grid);
  const global = (col: number, row: number) =>
    puzzlePieceSegments(col, row, grid, edges, cellWidth, cellHeight).map((segment) =>
      segment.map((point) => ({ x: point.x + (col + 0.5) * cellWidth, y: point.y + (row + 0.5) * cellHeight })),
    );
  let checkedEdges = 0;
  for (let row = 0; row < grid.rows; row += 1) {
    for (let col = 0; col < grid.cols; col += 1) {
      const own = global(col, row);
      if (col < grid.cols - 1) {
        const ownPoints = own.flat();
        const neighbor = global(col + 1, row).flat();
        const shared = ownPoints.filter((point) => neighbor.some((other) => near(point, other)));
        if (shared.length < 8) {
          failures += 1;
          console.log(`✘ ${pieces} peças: borda vertical (${col},${row}) não coincide (${shared.length} pontos)`);
        }
        checkedEdges += 1;
      }
      if (row < grid.rows - 1) {
        const ownPoints = own.flat();
        const neighbor = global(col, row + 1).flat();
        const shared = ownPoints.filter((point) => neighbor.some((other) => near(point, other)));
        if (shared.length < 8) {
          failures += 1;
          console.log(`✘ ${pieces} peças: borda horizontal (${col},${row}) não coincide (${shared.length} pontos)`);
        }
        checkedEdges += 1;
      }
      if (row === 0 && own[0].some((point) => Math.abs(point.y) > 1e-9)) {
        failures += 1;
        console.log(`✘ ${pieces} peças: borda de cima da foto não é reta em (${col},0)`);
      }
    }
  }
  console.log(`✔ CA-1 ${pieces} peças → ${grid.cols}×${grid.rows} = ${grid.cols * grid.rows} · ${checkedEdges} bordas conferidas`);
}

if (failures) {
  console.log(`${failures} falharam`);
  process.exit(1);
}
console.log("Tudo certo");
