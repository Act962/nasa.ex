import { z } from "zod";
import prisma from "@/lib/prisma";
import { getPresignedReadUrl } from "@/lib/r2-url";
import { userActor } from "@/features/star-friends/lib/actor";
import { auditLoyaltyAction } from "@/features/star-friends/lib/audit";
import { drawNextWinner, getCampaignDrawPool, revokeCampaignDraw, setCampaignPrizeCount } from "@/features/star-friends/lib/campaign/draw";
import { approveReceipt, rejectReceipt } from "@/features/star-friends/lib/campaign/review-receipt";
import { registerManualReceipt, voidAcceptedReceipt } from "@/features/star-friends/lib/campaign/manual-receipt";
import { sweepCampaignDuplicates } from "@/features/star-friends/lib/campaign/sweep-duplicates";
import { notifyCampaignWinners, releaseUndeliveredWinnerNotices } from "@/features/star-friends/lib/campaign/notify-winners";
import { WINNER_VARIABLE_SOURCES } from "@/features/star-friends/utils/winner-notice";
import { onlyDigits, rulesVersionOf } from "@/features/star-friends/utils/campaign";
import { firstAndLastName, maskPhone } from "@/features/star-friends/utils/live-draw";
import { starFriendsWith } from "./_base";

// Campanha por cupom: sorteio (spec 0102) ou pontos (spec 0135). Fotos de cupom e dados de participante só saem
// daqui, com a permissão do app; nada disso existe em rota pública.

const RECEIPTS_PAGE_SIZE = 30;
const EXPORT_LIMIT = 20_000;
const RECEIPT_PHOTO_TTL_SECONDS = 600;

const CAMPAIGN_ERRORS: Record<string, string> = {
  not_found: "Campanha não encontrada.",
  already_drawn: "Esta campanha já foi sorteada.",
  sweep_required: "Faça a varredura de duplicados antes de sortear: há cupons que ainda não passaram por ela.",
  no_numbers: "Não há números válidos para sortear.",
  pending_review: "Há cupons em conferência. Aprove ou recuse todos antes de sortear.",
  not_pending: "Este cupom já foi conferido.",
  out_of_period: "A data informada está fora do período da campanha.",
  duplicate: "Já existe um cupom com o mesmo número, data e valor nesta campanha.",
  already_revoked: "Este sorteio já foi revogado.",
  revoke_expired: "Passou o prazo de 30 minutos para revogar este sorteio.",
  already_notified: "Este ganhador já foi avisado pelo WhatsApp e não pode mais ser revogado.",
  no_tracking: "Escolha o funil do WhatsApp na campanha: o aviso sai pelo número dele.",
  not_official: "O aviso usa modelo aprovado da Meta e só sai por número da API oficial.",
  no_winners: "Não há ganhador para avisar: todos já foram avisados ou revogados.",
  empty_fixed_text: "Preencha o texto fixo de todas as variáveis.",
  template_not_found: "Modelo não encontrado entre os aprovados do número da campanha.",
  template_mismatch: "O modelo mudou ou não pode ser enviado: escolha de novo e confira as variáveis.",
  prize_below_winners: "Já há ganhadores em posições acima dessa quantidade. Revogue-os antes de diminuir.",
  draw_in_progress: "O sorteio já começou: a campanha não pode mais ser alterada, só a quantidade de ganhadores.",
  not_participant: "Esta pessoa não está cadastrada na campanha.",
  not_accepted: "Só cupom aceito pode ser anulado.",
  receipt_has_winner: "Um número deste cupom foi sorteado. Revogue o sorteio antes de anular.",
  points_mode: "Campanha de pontos não tem sorteio.",
};

const PARTICIPANTS_PAGE_SIZE = 20;

async function hasActiveDraws(campaignId: string): Promise<boolean> {
  const activeDraw = await prisma.loyaltyCampaignDraw.findFirst({ where: { campaignId, revokedAt: null }, select: { id: true } });
  return Boolean(activeDraw);
}

export const getStarFriendsCampaign = starFriendsWith("canView")
  .input(z.object({}))
  .handler(async ({ context }) => {
    const campaign = await prisma.loyaltyCampaign.findFirst({
      where: { organizationId: context.org.id },
      orderBy: { createdAt: "desc" },
    });
    const trackings = await prisma.tracking.findMany({
      where: { organizationId: context.org.id },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
    });
    if (!campaign) return { campaign: null, stats: null, winners: [], draws: [], trackings };
    await releaseUndeliveredWinnerNotices(campaign.id);

    const [participants, receiptsByStatus, flaggedReceipts, validNumbers, voidedNumbers, receiptsAfterSweep, winners, draws] = await Promise.all([
      prisma.loyaltyCampaignEntry.count({ where: { campaignId: campaign.id } }),
      prisma.loyaltyReceipt.groupBy({ by: ["status"], where: { campaignId: campaign.id }, _count: { _all: true }, _sum: { totalCents: true } }),
      prisma.loyaltyReceipt.count({ where: { campaignId: campaign.id, status: "ACCEPTED", isFlagged: true } }),
      prisma.loyaltyLuckyNumber.count({ where: { campaignId: campaign.id, status: "VALID" } }),
      prisma.loyaltyLuckyNumber.count({ where: { campaignId: campaign.id, status: "VOIDED" } }),
      prisma.loyaltyReceipt.count({
        where: { campaignId: campaign.id, status: "ACCEPTED", ...(campaign.lastSweepAt ? { createdAt: { gt: campaign.lastSweepAt } } : {}) },
      }),
      prisma.loyaltyLuckyNumber.findMany({
        where: { campaignId: campaign.id, drawPosition: { not: null } },
        orderBy: { drawPosition: "asc" },
        select: { code: true, drawPosition: true, member: { select: { name: true, phone: true } } },
      }),
      prisma.loyaltyCampaignDraw.findMany({
        where: { campaignId: campaign.id },
        orderBy: { drawnAt: "asc" },
        select: { id: true, position: true, code: true, memberName: true, memberPhone: true, actorName: true, drawnAt: true, revokedAt: true, revokedByName: true, revokeReason: true, notifiedAt: true, notifyError: true },
      }),
    ]);
    const countOf = (status: string) => receiptsByStatus.find((row) => row.status === status)?._count._all ?? 0;
    return {
      campaign,
      trackings,
      stats: {
        participants,
        acceptedReceipts: countOf("ACCEPTED"),
        duplicateReceipts: countOf("DUPLICATE"),
        rejectedReceipts: countOf("REJECTED"),
        voidedReceipts: countOf("VOIDED"),
        pendingReceipts: countOf("PENDING_REVIEW"),
        flaggedReceipts,
        acceptedTotalCents: receiptsByStatus.find((row) => row.status === "ACCEPTED")?._sum.totalCents ?? 0,
        validNumbers,
        voidedNumbers,
        receiptsAfterSweep,
      },
      winners: winners.map((winner) => ({ position: winner.drawPosition ?? 0, code: winner.code, name: winner.member.name, phone: winner.member.phone })),
      draws: draws.map(({ memberName, memberPhone, ...draw }) => ({
        ...draw,
        name: memberName,
        phone: memberPhone,
        displayName: firstAndLastName(memberName),
        maskedPhone: maskPhone(memberPhone),
      })),
    };
  });

export const upsertStarFriendsCampaign = starFriendsWith("canEdit")
  .input(
    z
      .object({
        id: z.string().optional(),
        name: z.string().trim().min(3).max(80),
        mode: z.enum(["RAFFLE", "POINTS"]).default("RAFFLE"),
        isActive: z.boolean(),
        startsAt: z.coerce.date(),
        endsAt: z.coerce.date(),
        amountPerNumberCents: z.number().int().min(100).max(100_000_00),
        issuerDocuments: z.array(z.string()).max(10),
        rulesSummary: z.string().trim().min(20).max(700),
        rulesUrl: z.string().trim().url().max(300).nullable(),
        trackingId: z.string().nullable(),
        maxReceiptsPerDay: z.number().int().min(1).max(50),
        prizeCount: z.number().int().min(1).max(100),
      })
      .refine((campaign) => campaign.endsAt > campaign.startsAt, { message: "O fim precisa ser depois do início." }),
  )
  .handler(async ({ input, context, errors }) => {
    const organizationId = context.org.id;
    const existing = input.id
      ? await prisma.loyaltyCampaign.findFirst({ where: { id: input.id, organizationId }, select: { id: true, drawnAt: true, mode: true } })
      : null;
    if (input.id && !existing) throw errors.NOT_FOUND({ message: "Campanha não encontrada." });
    if (existing?.drawnAt) throw errors.BAD_REQUEST({ message: "Esta campanha já foi sorteada e não pode mais ser alterada." });
    if (existing && (await hasActiveDraws(existing.id))) throw errors.BAD_REQUEST({ message: CAMPAIGN_ERRORS.draw_in_progress });
    // Spec 0135, D-2 e CA-10: o modo fica fixo depois do primeiro cupom.
    if (existing && existing.mode !== input.mode) {
      const hasReceipt = await prisma.loyaltyReceipt.findFirst({ where: { campaignId: existing.id }, select: { id: true } });
      if (hasReceipt) throw errors.BAD_REQUEST({ message: "A campanha já tem cupom: o modo (sorteio ou pontos) não pode mais mudar." });
    }
    // CB-1: sem o programa ligado não há ⭐, então campanha de pontos não pode ficar ativa.
    if (input.mode === "POINTS" && input.isActive) {
      const program = await prisma.loyaltyProgram.findUnique({ where: { organizationId }, select: { isActive: true } });
      if (!program?.isActive) throw errors.BAD_REQUEST({ message: "Ligue o programa em Configurações antes de ativar uma campanha de pontos." });
    }
    if (input.trackingId) {
      const tracking = await prisma.tracking.findFirst({ where: { id: input.trackingId, organizationId }, select: { id: true } });
      if (!tracking) throw errors.BAD_REQUEST({ message: "Funil não encontrado nesta empresa." });
    }
    const issuerDocuments = [...new Set(input.issuerDocuments.map((document) => onlyDigits(document)).filter((document) => document.length === 14))];
    const data = {
      name: input.name,
      mode: input.mode,
      isActive: input.isActive,
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      amountPerNumberCents: input.amountPerNumberCents,
      issuerDocuments,
      rulesSummary: input.rulesSummary,
      rulesUrl: input.rulesUrl,
      rulesVersion: rulesVersionOf(input.rulesSummary, input.rulesUrl),
      trackingId: input.trackingId,
      maxReceiptsPerDay: input.maxReceiptsPerDay,
      prizeCount: input.prizeCount,
    };
    const saved = await prisma.$transaction(async (tx) => {
      // Uma campanha ativa por empresa: o atendimento precisa saber, sem dúvida, qual é a do cupom.
      if (input.isActive) {
        await tx.loyaltyCampaign.updateMany({
          where: { organizationId, isActive: true, ...(existing ? { id: { not: existing.id } } : {}) },
          data: { isActive: false },
        });
      }
      return existing
        ? tx.loyaltyCampaign.update({ where: { id: existing.id }, data, select: { id: true } })
        : tx.loyaltyCampaign.create({ data: { ...data, organizationId }, select: { id: true } });
    });
    await auditLoyaltyAction({
      organizationId,
      actor: userActor(context.user),
      action: existing ? "campaign.updated" : "campaign.created",
      actionLabel: `Campanha "${input.name}" ${existing ? "atualizada" : "criada"}${input.isActive ? " (ativa)" : ""}`,
      resourceId: saved.id,
    });
    return { id: saved.id };
  });

export const listStarFriendsCampaignReceipts = starFriendsWith("canView")
  .input(
    z.object({
      campaignId: z.string(),
      filter: z.enum(["ALL", "PENDING_REVIEW", "ACCEPTED", "FLAGGED", "DUPLICATE", "REJECTED", "VOIDED"]).default("ALL"),
      cursor: z.string().optional(),
    }),
  )
  .handler(async ({ input, context }) => {
    const receipts = await prisma.loyaltyReceipt.findMany({
      where: {
        campaignId: input.campaignId,
        organizationId: context.org.id,
        ...(input.filter === "FLAGGED" ? { status: "ACCEPTED", isFlagged: true } : input.filter === "ALL" ? {} : { status: input.filter }),
      },
      orderBy: { createdAt: "desc" },
      take: RECEIPTS_PAGE_SIZE + 1,
      ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
      select: {
        id: true,
        status: true,
        isFlagged: true,
        flagReasons: true,
        rejectReason: true,
        totalCents: true,
        issuedAt: true,
        issuerDocument: true,
        receiptNumber: true,
        numbersAwarded: true,
        fileKey: true,
        fileSize: true,
        mimetype: true,
        leadId: true,
        createdAt: true,
        member: { select: { name: true, phone: true } },
        luckyNumbers: { select: { code: true, status: true } },
      },
    });
    const page = receipts.slice(0, RECEIPTS_PAGE_SIZE);
    return {
      receipts: await Promise.all(
        page.map(async ({ fileKey, ...receipt }) => ({
          ...receipt,
          photoUrl: fileKey ? await getPresignedReadUrl(fileKey, RECEIPT_PHOTO_TTL_SECONDS).catch(() => null) : null,
        })),
      ),
      nextCursor: receipts.length > RECEIPTS_PAGE_SIZE ? page[page.length - 1]?.id : null,
    };
  });

export const exportStarFriendsCampaignNumbers = starFriendsWith("canView")
  .input(z.object({ campaignId: z.string() }))
  .handler(async ({ input, context }) => {
    const luckyNumbers = await prisma.loyaltyLuckyNumber.findMany({
      where: { campaignId: input.campaignId, campaign: { organizationId: context.org.id } },
      orderBy: { code: "asc" },
      take: EXPORT_LIMIT,
      select: {
        code: true,
        status: true,
        voidReason: true,
        createdAt: true,
        member: { select: { name: true, phone: true } },
        receipt: { select: { totalCents: true, issuedAt: true, receiptNumber: true } },
      },
    });
    return { luckyNumbers };
  });

export const reviewStarFriendsCampaignReceipt = starFriendsWith("canApprove")
  .input(
    z.discriminatedUnion("decision", [
      z.object({
        decision: z.literal("approve"),
        receiptId: z.string(),
        totalCents: z.number().int().min(1).max(100_000_00),
        issuedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
        receiptNumber: z.string().trim().max(20).nullable(),
      }),
      z.object({
        decision: z.literal("reject"),
        receiptId: z.string(),
        rejectReason: z.string().trim().max(200).nullable(),
      }),
    ]),
  )
  .handler(async ({ input, context, errors }) => {
    const actor = userActor(context.user);
    const result =
      input.decision === "approve"
        ? await approveReceipt({
            organizationId: context.org.id,
            receiptId: input.receiptId,
            totalCents: input.totalCents,
            issuedOn: input.issuedOn,
            receiptNumber: input.receiptNumber,
            actor,
          })
        : await rejectReceipt({ organizationId: context.org.id, receiptId: input.receiptId, rejectReason: input.rejectReason, actor });
    if (!result.ok) throw errors.BAD_REQUEST({ message: CAMPAIGN_ERRORS[result.reason] });
    return result;
  });

export const sweepStarFriendsCampaign = starFriendsWith("canApprove")
  .input(z.object({ campaignId: z.string() }))
  .handler(async ({ input, context, errors }) => {
    // Depois do primeiro sorteado a lista de números fica congelada: a varredura poderia anular um ganhador.
    if (await hasActiveDraws(input.campaignId)) throw errors.BAD_REQUEST({ message: "O sorteio já começou: a varredura não roda mais." });
    const result = await sweepCampaignDuplicates({ organizationId: context.org.id, campaignId: input.campaignId, actor: userActor(context.user) });
    if (!result.ok) throw errors.BAD_REQUEST({ message: CAMPAIGN_ERRORS[result.reason] });
    return result;
  });

export const drawNextStarFriendsCampaignWinner = starFriendsWith("canApprove")
  .input(z.object({ campaignId: z.string() }))
  .handler(async ({ input, context, errors }) => {
    const result = await drawNextWinner({ organizationId: context.org.id, campaignId: input.campaignId, actor: userActor(context.user) });
    if (!result.ok) throw errors.BAD_REQUEST({ message: CAMPAIGN_ERRORS[result.reason] });
    return result;
  });

export const revokeStarFriendsCampaignDraw = starFriendsWith("canApprove")
  .input(z.object({ drawId: z.string(), reason: z.string().trim().max(200).nullable() }))
  .handler(async ({ input, context, errors }) => {
    const result = await revokeCampaignDraw({ organizationId: context.org.id, drawId: input.drawId, reason: input.reason, actor: userActor(context.user) });
    if (!result.ok) throw errors.BAD_REQUEST({ message: CAMPAIGN_ERRORS[result.reason] });
    return result;
  });

export const setStarFriendsCampaignPrizeCount = starFriendsWith("canEdit")
  .input(z.object({ campaignId: z.string(), prizeCount: z.number().int().min(1).max(100) }))
  .handler(async ({ input, context, errors }) => {
    const result = await setCampaignPrizeCount({
      organizationId: context.org.id,
      campaignId: input.campaignId,
      prizeCount: input.prizeCount,
      actor: userActor(context.user),
    });
    if (!result.ok) throw errors.BAD_REQUEST({ message: CAMPAIGN_ERRORS[result.reason] });
    return result;
  });

export const getStarFriendsCampaignDrawPool = starFriendsWith("canView")
  .input(z.object({ campaignId: z.string() }))
  .handler(async ({ input, context }) => getCampaignDrawPool({ organizationId: context.org.id, campaignId: input.campaignId }));

export const listStarFriendsCampaignParticipants = starFriendsWith("canView")
  .input(z.object({ campaignId: z.string(), search: z.string().trim().max(80).optional() }))
  .handler(async ({ input, context }) => {
    const search = input.search;
    const digits = search?.replace(/\D/g, "");
    const entries = await prisma.loyaltyCampaignEntry.findMany({
      where: {
        campaignId: input.campaignId,
        campaign: { organizationId: context.org.id },
        ...(search
          ? { member: { OR: [{ name: { contains: search, mode: "insensitive" } }, ...(digits ? [{ phone: { contains: digits } }] : [])] } }
          : {}),
      },
      orderBy: { updatedAt: "desc" },
      take: PARTICIPANTS_PAGE_SIZE,
      select: { memberId: true, carryOverCents: true, member: { select: { name: true, phone: true } } },
    });
    const numbersByMember = await prisma.loyaltyLuckyNumber.groupBy({
      by: ["memberId"],
      where: { campaignId: input.campaignId, status: "VALID", memberId: { in: entries.map((entry) => entry.memberId) } },
      _count: { _all: true },
    });
    return {
      participants: entries.map((entry) => ({
        memberId: entry.memberId,
        name: entry.member.name,
        phone: entry.member.phone,
        carryOverCents: entry.carryOverCents,
        validNumbers: numbersByMember.find((row) => row.memberId === entry.memberId)?._count._all ?? 0,
      })),
    };
  });

export const addStarFriendsCampaignManualReceipt = starFriendsWith("canApprove")
  .input(
    z.object({
      campaignId: z.string(),
      memberId: z.string(),
      totalCents: z.number().int().min(1).max(100_000_00),
      issuedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(),
      receiptNumber: z.string().trim().max(20).nullable(),
      reason: z.string().trim().min(3).max(200),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const result = await registerManualReceipt({ organizationId: context.org.id, ...input, actor: userActor(context.user) });
    if (!result.ok) throw errors.BAD_REQUEST({ message: CAMPAIGN_ERRORS[result.reason] });
    return result;
  });

export const voidStarFriendsCampaignReceipt = starFriendsWith("canApprove")
  .input(z.object({ receiptId: z.string(), reason: z.string().trim().min(3).max(200) }))
  .handler(async ({ input, context, errors }) => {
    const result = await voidAcceptedReceipt({ organizationId: context.org.id, receiptId: input.receiptId, reason: input.reason, actor: userActor(context.user) });
    if (!result.ok) throw errors.BAD_REQUEST({ message: CAMPAIGN_ERRORS[result.reason] });
    return result;
  });

export const notifyStarFriendsCampaignWinners = starFriendsWith("canApprove")
  .input(
    z.object({
      campaignId: z.string(),
      templateName: z.string().trim().min(1).max(512),
      languageCode: z.string().trim().min(2).max(15),
      variables: z.array(z.object({ source: z.enum(WINNER_VARIABLE_SOURCES), fixedText: z.string().max(200).optional() })).max(20),
      prizeNames: z.array(z.string().max(120)).max(100),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const result = await notifyCampaignWinners({ organizationId: context.org.id, ...input, actor: userActor(context.user) });
    if (!result.ok) {
      const message =
        result.reason === "missing_prize"
          ? `Falta o nome do prêmio da${result.missingPositions.length > 1 ? "s posições" : " posição"} ${result.missingPositions.map((position) => `${position}º`).join(", ")}.`
          : CAMPAIGN_ERRORS[result.reason];
      throw errors.BAD_REQUEST({ message });
    }
    return result;
  });
