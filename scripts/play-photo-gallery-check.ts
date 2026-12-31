// Confere a galeria, o ZIP e a foto sem cadastro do Foto Totem (spec 0215) e as colunas fixas da Agenda, no banco de
// desenvolvimento. Não usa R2, WhatsApp nem Inngest. Cria empresas de teste e apaga no fim. Rodar:
//   pnpm tsx --conditions=react-server scripts/play-photo-gallery-check.ts
import "./astro-qa/load-env";
import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { call } from "@orpc/server";
process.env.INNGEST_DEV = "1";
process.env.INNGEST_BASE_URL = "http://127.0.0.1:9";
process.env.BETTER_AUTH_SECRET ??= "segredo-de-teste-com-mais-de-32-caracteres";

let failures = 0;
function check(label: string, isOk: boolean, detail = "") {
  if (!isOk) failures += 1;
  console.log(`${isOk ? "ok   " : "FALHA"} ${label}${detail ? ` · ${detail}` : ""}`);
}
const sha256 = (value: string) => createHash("sha256").update(value).digest("hex");
const JPEG = `data:image/jpeg;base64,${Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(3000, 7)]).toString("base64")}`;

async function main() {
  const { default: prisma } = await import("../src/lib/prisma");
  const { pusherServer } = await import("../src/lib/pusher");
  (pusherServer as unknown as { trigger: () => Promise<unknown> }).trigger = async () => ({});
  const { inngest } = await import("../src/inngest/client");
  (inngest as unknown as { send: () => Promise<unknown> }).send = async () => ({ ids: [] });
  const { S3 } = await import("../src/lib/s3-client");
  (S3 as unknown as { send: () => Promise<unknown> }).send = async () => ({});
  const { auth } = await import("../src/lib/auth");
  const { listGamePhotos, setRoundScreenStatus, updateGame } = await import("../src/app/router/play/games");
  const { getVisitorPhotoGame, getVisitorScreen, startVisitorPhoto, uploadVisitorPhoto } = await import("../src/app/router/play/visitor-photo");
  const { uploadTotemPhoto } = await import("../src/app/router/play/totem");
  const { currentVisitorPass } = await import("../src/features/play/server/visitor-photo");
  const { listSlideshowPhotos } = await import("../src/features/play/server/photo-slideshow");
  const { createZipStream } = await import("../src/features/play/server/zip-stream");
  const agendaPinned = await import("../src/app/router/agenda/list-preferences");

  const suffix = Date.now().toString();
  const createCompany = async (key: string) => {
    const organization = await prisma.organization.create({ data: { id: `org-${key}-${suffix}`, name: `[teste] ${key}`, slug: `teste-${key}-${suffix}`, createdAt: new Date() } as never });
    const createMember = async (role: string) => {
      const user = await prisma.user.create({ data: { id: `user-${key}-${role}-${suffix}`, name: role, email: `${key}-${role}-${suffix}@teste.local`, emailVerified: true, createdAt: new Date(), updatedAt: new Date() } as never });
      await prisma.member.create({ data: { id: `member-${key}-${role}-${suffix}`, organizationId: organization.id, userId: user.id, role, createdAt: new Date() } as never });
      return { organization, user };
    };
    return { organization, owner: await createMember("owner"), seller: await createMember("member") };
  };
  type Actor = Awaited<ReturnType<typeof createCompany>>["owner"];
  let actor: Actor;
  Object.defineProperty(auth, "api", {
    value: { getSession: async () => ({ session: { activeOrganizationId: actor.organization.id }, user: actor.user }), getFullOrganization: async () => actor.organization },
  });
  const context = { headers: new Headers({ "x-forwarded-for": "10.0.0.1" }) } as never;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- cada rota tem uma entrada própria
  const run = async (procedure: any, input: unknown): Promise<any> => call(procedure, input as never, { context });
  const errorOf = async (attempt: Promise<unknown>) => attempt.then(() => "passou", (error: { code?: string }) => error.code ?? "erro");

  const [first, second] = [await createCompany("a"), await createCompany("b")];
  actor = first.owner;
  const tracking = await prisma.tracking.create({ data: { name: "[teste]", organizationId: first.organization.id, status: { create: { name: "Coluna" } } } });
  const photoSettings = { cameraSource: "VISITOR_PHONE", showResultOn: "BOTH", slideshow: { isEnabled: true, seconds: 5, periodHours: 24, moderation: "DIRECT" } };
  const game = await prisma.playGame.create({ data: { name: "Foto", type: "PHOTO", organizationId: first.organization.id, registrationMode: "NONE", settings: { photo: photoSettings } } as never });
  const deviceToken = `token-de-teste-${suffix}`;
  const device = await prisma.playDevice.create({ data: { organizationId: first.organization.id, name: "Totem", tokenHash: sha256(deviceToken), games: { create: { gameId: game.id } } } as never });
  const { pass } = currentVisitorPass(device.id, game.id);
  const setModeration = (moderation: string) => prisma.playGame.update({ where: { id: game.id }, data: { settings: { photo: { ...photoSettings, slideshow: { ...photoSettings.slideshow, moderation } } } } });
  const takePhoto = async (acceptsScreen: boolean) => {
    const started = await run(startVisitorPhoto, { gameId: game.id, pass, clientRoundId: randomUUID(), quick: null });
    if (started.kind !== "registered") throw new Error(JSON.stringify(started));
    const saved = await run(uploadVisitorPhoto, { gameId: game.id, roundId: started.roundId, accessToken: started.accessToken, photo: JPEG, acceptsScreen });
    return { roundId: started.roundId as string, saved };
  };
  const isOnLiveScreen = async (roundId: string) => {
    const screen = await run(getVisitorScreen, { gameId: game.id, deviceToken, since: new Date(Date.now() - 60_000).toISOString() });
    return screen.photos.some((photo: { roundId: string }) => photo.roundId === roundId);
  };
  const isOnSlide = async (roundId: string) => (await listSlideshowPhotos(game.id)).some((photo) => photo.roundId === roundId);

  try {
    check("CA-4 sem cadastro, o celular vai direto para a câmera", (await run(getVisitorPhotoGame, { gameId: game.id, pass })).game.hasRegistration === false);
    const accepted = await takePhoto(true);
    const refused = await takePhoto(false);
    check("CA-5 com a caixinha, entra no slide e no telão", (await isOnSlide(accepted.roundId)) && (await isOnLiveScreen(accepted.roundId)) && accepted.saved.isOnScreen);
    check("CA-5 sem a caixinha, não entra em nenhum", !(await isOnSlide(refused.roundId)) && !(await isOnLiveScreen(refused.roundId)) && !refused.saved.isOnScreen);
    check("CA-6 nenhum lead criado", (await prisma.lead.count({ where: { trackingId: tracking.id } })) === 0 && (await prisma.playRound.count({ where: { gameId: game.id, leadId: { not: null } } })) === 0);
    const gallery = await run(listGamePhotos, { gameId: game.id });
    check("CA-4 e CA-3 galeria sem nome e com a situação", gallery.total === 2 && gallery.photos.every((photo: { lead: unknown }) => photo.lead === null) && gallery.photos.some((photo: { slideState: string }) => photo.slideState === "NO_CONSENT"));
    check("CA-3 não dá para pôr no slide quem não aceitou", (await errorOf(run(setRoundScreenStatus, { gameId: game.id, roundId: refused.roundId, status: "APPROVED" }))) !== "passou" && !(await isOnSlide(refused.roundId)));
    await run(setRoundScreenStatus, { gameId: game.id, roundId: accepted.roundId, status: "HIDDEN" });
    check("CA-2 tirada pelo dono some do slide e do telão", !(await isOnSlide(accepted.roundId)) && !(await isOnLiveScreen(accepted.roundId)));

    await setModeration("APPROVE");
    const waiting = await takePhoto(true);
    check("RF-9 com aprovação ligada, a foto espera fora do telão", !(await isOnLiveScreen(waiting.roundId)) && !waiting.saved.isOnScreen);
    await setModeration("DIRECT");

    const totemRound = await prisma.playRound.create({ data: { gameId: game.id, organizationId: first.organization.id, deviceId: device.id, clientRoundId: randomUUID(), screenConsent: true } as never });
    await run(uploadTotemPhoto, { gameId: game.id, deviceToken, roundId: totemRound.id, photo: JPEG, acceptsScreen: false });
    check("RF-9 no totem, desmarcar depois de um envio que falhou vale", !(await isOnSlide(totemRound.id)));

    await prisma.playRound.deleteMany({ where: { gameId: game.id } });
    const day = "2026-12-20";
    await prisma.playRound.createMany({
      data: Array.from({ length: 30 }, (_, index) => ({ gameId: game.id, organizationId: first.organization.id, clientRoundId: randomUUID(), status: "PLAYED", photoKey: `play-photos/${index}.jpg`, playedAt: index < 5 ? new Date(`${day}T23:30:00-03:00`) : new Date(Date.now() - index * 1000), screenConsent: index % 2 === 0, screenStatus: index % 2 === 0 ? "APPROVED" : null })) as never,
    });
    const pages = [await run(listGamePhotos, { gameId: game.id }), await run(listGamePhotos, { gameId: game.id, page: 1 })];
    check("CA-1 24 na primeira página e 6 na segunda", pages[0].photos.length === 24 && pages[1].photos.length === 6);
    check("filtro de dia no horário de Brasília", (await run(listGamePhotos, { gameId: game.id, day })).total === 5);
    check("filtro de situação", (await run(listGamePhotos, { gameId: game.id, slide: "ON" })).total === 15 && (await run(listGamePhotos, { gameId: game.id, slide: "NO_CONSENT" })).total === 15);

    actor = second.owner;
    check("CA-7 outra empresa não vê a galeria", (await errorOf(run(listGamePhotos, { gameId: game.id }))) === "NOT_FOUND");
    actor = first.owner;

    check("CA-8 foto pelo celular com cadastro exige funil", (await errorOf(run(updateGame, { gameId: game.id, registrationMode: "QUICK", extraSettings: { photo: photoSettings } }))) === "BAD_REQUEST");
    check("RF-11 trocar para cadastro rápido não prende o dono", (await errorOf(run(updateGame, { gameId: game.id, registrationMode: "QUICK" }))) === "passou");
    const quick = { name: "Maria", phone: `869${suffix.slice(-8)}`, email: null, acceptsPrivacy: true, acceptsContact: false, acceptsImage: true };
    const blocked = await run(startVisitorPhoto, { gameId: game.id, pass, clientRoundId: randomUUID(), quick });
    check("RF-11 sem funil, o celular recebe a mensagem clara", blocked.kind === "error" && /organização/.test(blocked.message));
    await run(updateGame, { gameId: game.id, leadTrackingId: tracking.id });
    check("com cadastro, não dá para pular o cadastro", (await run(startVisitorPhoto, { gameId: game.id, pass, clientRoundId: randomUUID(), quick: null })).kind === "error");
    check("com funil, o cadastro passa", (await run(startVisitorPhoto, { gameId: game.id, pass, clientRoundId: randomUUID(), quick })).kind === "registered");

    let opened = 0;
    const entries = Array.from({ length: 20 }, (_, index) => ({
      name: `foto-${index}.jpg`,
      date: new Date(),
      open: async () => {
        opened += 1;
        return index === 3 ? null : (async function* () { yield Buffer.alloc(50_000, index); yield Buffer.from("fim"); })();
      },
    }));
    const reader = createZipStream(entries).getReader();
    const parts: Uint8Array[] = [(await reader.read()).value!];
    await new Promise((resolve) => setTimeout(resolve, 50));
    check("RNF-2 o ZIP só lê a próxima foto quando o navegador pede", opened === 1, `${opened} lida(s)`);
    for (let part = await reader.read(); !part.done; part = await reader.read()) parts.push(part.value);
    const folder = mkdtempSync(join(tmpdir(), "zip-"));
    writeFileSync(join(folder, "fotos.zip"), Buffer.concat(parts));
    const report = execFileSync("python3", ["-I", "-c", "import sys,zipfile; z=zipfile.ZipFile(sys.argv[1]); print(z.testzip(), len(z.namelist()))", join(folder, "fotos.zip")]).toString().trim();
    rmSync(folder, { recursive: true });
    check("ZIP íntegro, sem a foto que não existe mais", report === "None 19", report);

    const pinned = () => run(agendaPinned.getAgendaListPinnedColumns, {});
    await run(agendaPinned.setOrgAgendaListPinnedColumns, { pinnedColumns: ["client", "startsAt"] });
    actor = first.seller;
    check("Agenda: a equipe recebe o padrão da empresa", (await pinned()).pinnedColumns.join() === "client,startsAt" && !(await pinned()).canSetOrgDefault);
    await run(agendaPinned.setMyAgendaListPinnedColumns, { pinnedColumns: [] });
    check("Agenda: soltar todas vale só para a pessoa", (await pinned()).pinnedColumns.length === 0 && (await pinned()).isCustom);
    check("Agenda: só o Master define o padrão", (await errorOf(run(agendaPinned.setOrgAgendaListPinnedColumns, { pinnedColumns: [] }))) === "FORBIDDEN");
    check("Agenda: no máximo 3 e só colunas que existem", (await errorOf(run(agendaPinned.setMyAgendaListPinnedColumns, { pinnedColumns: ["client", "phone", "email", "room"] }))) === "BAD_REQUEST" && (await errorOf(run(agendaPinned.setMyAgendaListPinnedColumns, { pinnedColumns: ["x"] }))) === "BAD_REQUEST");
    await run(agendaPinned.setMyAgendaListPinnedColumns, { pinnedColumns: null });
    check("Agenda: volta ao padrão da empresa", (await pinned()).pinnedColumns.length === 2 && !(await pinned()).isCustom);
    actor = second.owner;
    check("Agenda: outra empresa não é afetada", (await pinned()).orgDefault.length === 0);
  } finally {
    await prisma.lead.deleteMany({ where: { trackingId: tracking.id } });
    await prisma.playGame.delete({ where: { id: game.id } });
    await prisma.tracking.delete({ where: { id: tracking.id } });
    await prisma.organization.deleteMany({ where: { id: { in: [first.organization.id, second.organization.id] } } });
    await prisma.user.deleteMany({ where: { id: { endsWith: suffix } } });
    await prisma.$disconnect();
  }
  console.log(failures === 0 ? "\nTudo certo" : `\n${failures} falha(s)`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
