// Conferência da spec 0204 (Órbita Play, fase 1): sorteio por peso, estoque, contraste e estoque editado.
import { eligiblePrizes, pickPrize } from "../src/features/play/lib/pick-prize";
import { contrastRatio, parsePlayGameSettings, settingsFromBrandKit } from "../src/features/play/lib/play-settings";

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

console.log(failures === 0 ? "\nTudo certo" : `\n${failures} falharam`);
process.exit(failures === 0 ? 0 : 1);
