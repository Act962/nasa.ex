// Confere quem fica com a jogada do link aberto e o aceite gravado (specs 0207, 0210 e 0213), no banco de desenvolvimento.
// Não envia WhatsApp. Cria dados de teste e apaga no fim. Rodar:
//   pnpm tsx --conditions=react-server scripts/play-online-claim-check.ts
import "./astro-qa/load-env";
import { createHash, randomUUID } from "node:crypto";
process.env.INNGEST_DEV = "1";
process.env.INNGEST_BASE_URL = "http://127.0.0.1:9";
process.env.BETTER_AUTH_SECRET ??= "segredo-de-teste-com-mais-de-32-caracteres";

let failures = 0;
function check(label: string, isOk: boolean, detail = "") {
  if (!isOk) failures += 1;
  console.log(`${isOk ? "ok   " : "FALHA"} ${label}${detail ? ` · ${detail}` : ""}`);
}
const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");

async function main() {
  const { default: prisma } = await import("../src/lib/prisma");
  const { pusherServer } = await import("../src/lib/pusher");
  (pusherServer as unknown as { trigger: () => Promise<unknown> }).trigger = async () => ({});
  const { inngest } = await import("../src/inngest/client");
  (inngest as unknown as { send: (payload: unknown) => Promise<unknown> }).send = async () => ({ ids: [] });
  const { registerPlayer } = await import("../src/features/play/server/register-player");
  const { resolveOnlineRound, verifyOnlinePhoneCode } = await import("../src/features/play/server/play-online");

  const member = await prisma.member.findFirst({ where: { role: "owner" }, select: { organizationId: true, userId: true } });
  if (!member) throw new Error("Nenhuma empresa no banco de desenvolvimento");
  const tracking = await prisma.tracking.create({ data: { name: "[teste play]", organizationId: member.organizationId, status: { create: { name: "Coluna" } } }, select: { id: true } });
  const createdGame = await prisma.playGame.create({ data: { name: "[teste play]", type: "MEMORY", organizationId: member.organizationId, registrationMode: "QUICK", leadTrackingId: tracking.id, settings: { online: { isEnabled: true, requirePhoneCode: true, codeTemplateName: "codigo", codeTemplateLanguage: "pt_BR" } } } as never });
  const game = { ...createdGame, playLimit: "ONCE" } as never;
  const phone = `86${Date.now().toString().slice(-9)}`;

  const register = async (token: string, options: { requirePhoneCode?: boolean; acceptsImage?: boolean } = {}) =>
    registerPlayer({
      game,
      deviceId: null,
      online: { accessTokenHash: sha256(token), ipHash: "teste", requirePhoneCode: options.requirePhoneCode ?? true },
      clientRoundId: randomUUID(),
      responseJson: null,
      quick: { name: "Maria Teste", phone, email: null, acceptsPrivacy: true, acceptsContact: true, acceptsImage: options.acceptsImage } as never,
    } as never);
  const accessOf = async (roundId: string, token: string) => {
    try {
      return (await resolveOnlineRound(createdGame.id, roundId, token)).phoneVerifiedAt ? "confirmado" : "sem código";
    } catch {
      return "sem acesso";
    }
  };
  const setCode = (roundId: string, code: string) =>
    prisma.playRound.update({ where: { id: roundId }, data: { otpHash: sha256(`${roundId}:otp:${code}`), otpExpiresAt: new Date(Date.now() + 60_000), otpAttempts: 0 } });

  try {
    const owner = await register("dono", { acceptsImage: true });
    if (owner.kind !== "registered") throw new Error(owner.kind);
    const roundId = owner.roundId;
    await setCode(roundId, "111111");
    await verifyOnlinePhoneCode({ gameId: createdGame.id, roundId, accessToken: "dono", code: "111111" } as never);

    const stranger = await register("estranho");
    check("outro navegador recebe a mesma jogada", stranger.kind === "registered" && stranger.roundId === roundId);
    check("quem já confirmou continua com a partida", (await accessOf(roundId, "dono")) === "confirmado", await accessOf(roundId, "dono"));
    check("quem não confirmou fica preso no código", (await accessOf(roundId, "estranho")) === "sem código", await accessOf(roundId, "estranho"));
    check("o andamento não vai para quem não confirmou", stranger.kind === "registered" && !stranger.puzzleProgress);

    await setCode(roundId, "222222");
    await verifyOnlinePhoneCode({ gameId: createdGame.id, roundId, accessToken: "estranho", code: "222222" } as never);
    check("com o código, o navegador novo assume", (await accessOf(roundId, "estranho")) === "confirmado", await accessOf(roundId, "estranho"));
    check("e o antigo perde o acesso", (await accessOf(roundId, "dono")) === "sem acesso", await accessOf(roundId, "dono"));

    await register("sem-imagem", { requirePhoneCode: false, acceptsImage: false });
    const round = await prisma.playRound.findUniqueOrThrow({ where: { id: roundId }, select: { imageConsent: true } });
    check("cadastro de novo recusando o uso de imagem: vale a recusa", round.imageConsent === false);
  } finally {
    await prisma.lead.deleteMany({ where: { trackingId: tracking.id } });
    await prisma.playGame.delete({ where: { id: createdGame.id } });
    await prisma.tracking.delete({ where: { id: tracking.id } });
    await prisma.$disconnect();
  }
  console.log(failures === 0 ? "\nTudo certo" : `\n${failures} falha(s)`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
