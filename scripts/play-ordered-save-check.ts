// Confere a ordem dos envios de andamento do Órbita Play (spec 0210), sem banco. Rodar:
//   pnpm tsx scripts/play-ordered-save-check.ts
import { createOrderedSaver } from "../src/features/play/lib/ordered-saver";

let failures = 0;
function check(label: string, isOk: boolean, detail = "") {
  if (!isOk) failures += 1;
  console.log(`${isOk ? "ok   " : "FALHA"} ${label}${detail ? ` · ${detail}` : ""}`);
}
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const written: string[] = [];
  const slowFirst = async (encoded: string) => {
    await wait(encoded === "antigo" ? 40 : 1);
    written.push(encoded);
  };
  const saver = createOrderedSaver();
  saver.setLatest("antigo");
  const first = saver.flush(slowFirst);
  saver.setLatest("novo");
  await Promise.all([first, saver.flush(slowFirst)]);
  check("envio lento não passa por cima do mais novo", written.join(",") === "antigo,novo", written.join(","));

  written.length = 0;
  const failsOld = async (encoded: string) => {
    await wait(5);
    if (encoded === "antigo") throw new Error("offline");
    written.push(encoded);
  };
  saver.setLatest("antigo");
  const failing = saver.flush(failsOld);
  saver.setLatest("final");
  check("envio antigo que falha não é repetido depois do novo", (await failing) && written.join(",") === "final", written.join(","));
  await saver.flush(failsOld);
  check("depois de salvo, nada é enviado de novo", written.length === 1);

  saver.setLatest("antigo");
  check("falha sem nada mais novo avisa quem chamou", !(await saver.flush(failsOld)));
  check("e o andamento guardado sai na próxima tentativa", (await saver.flush(slowFirst)) && written.at(-1) === "antigo");

  console.log(failures === 0 ? "\nTudo certo" : `\n${failures} falha(s)`);
  process.exit(failures === 0 ? 0 : 1);
}

void main();
