import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { requireAppPermission } from "@/app/middlewares/app-permission";
import prisma from "@/lib/prisma";
import z from "zod";
import { formResponsesWhere } from "@/features/form/server/responses-access";
import { defaultBackgroundColor, defaultPrimaryColor } from "@/features/form/constants";
import { flattenBlocks, parseResponse } from "@/features/form-records/lib/response-values";
import {
  applyDashboardOrder,
  createQuestionSummaries,
  parseDashboardLayout,
} from "@/features/form/lib/responses-summary";

// Painel de respostas por pergunta (spec 0176). Só totais saem daqui: nenhum
// texto de resposta livre chega ao navegador.

const RESPONSES_BATCH_SIZE = 1000;

export const getResponsesSummary = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({ method: "GET", path: "/forms/:formId/responses-summary", summary: "Per-question summary of form responses", tags: ["Forms"] })
  .input(z.object({ formId: z.string() }))
  .handler(async ({ input, context, errors }) => {
    const form = await prisma.form.findFirst({
      where: { id: input.formId, organizationId: context.org.id },
      select: { jsonBlock: true, settings: { select: { responsesDashboard: true } } },
    });
    if (!form) throw errors.NOT_FOUND({ message: "Formulário não encontrado" });

    const visibleWhere = await formResponsesWhere(input.formId, context.user.id);
    const summaries = createQuestionSummaries(flattenBlocks(form.jsonBlock));
    let totalResponses = 0;
    let cursorId: string | undefined;
    // Lotes por id: um formulário com milhares de respostas não vira um findMany gigante (RNF-2).
    for (;;) {
      const batch = await prisma.formResponses.findMany({
        where: { formId: input.formId, completedAt: { not: null }, ...visibleWhere },
        select: { id: true, jsonResponse: true },
        orderBy: { id: "asc" },
        take: RESPONSES_BATCH_SIZE,
        ...(cursorId ? { cursor: { id: cursorId }, skip: 1 } : {}),
      });
      for (const response of batch) summaries.add(parseResponse(response.jsonResponse));
      totalResponses += batch.length;
      if (batch.length < RESPONSES_BATCH_SIZE) break;
      cursorId = batch[batch.length - 1].id;
    }

    const layout = parseDashboardLayout(form.settings?.responsesDashboard);
    const hiddenIds = new Set(layout.hidden);
    const questions = applyDashboardOrder(summaries.result(), layout.order).map((question) => ({
      ...question,
      isHidden: hiddenIds.has(question.blockId),
    }));

    return { totalResponses, questions };
  });

export const updateResponsesDashboard = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .use(requireAppPermission("formularios:formularios", "canEdit"))
  .route({ method: "POST", path: "/forms/:formId/responses-dashboard", summary: "Save responses dashboard layout", tags: ["Forms"] })
  .input(
    z.object({
      formId: z.string(),
      order: z.array(z.string()).max(500),
      hidden: z.array(z.string()).max(500),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const form = await prisma.form.findFirst({
      where: { id: input.formId, organizationId: context.org.id },
      select: { id: true },
    });
    if (!form) throw errors.NOT_FOUND({ message: "Formulário não encontrado" });

    const responsesDashboard = { order: input.order, hidden: input.hidden };
    // Formulários antigos não têm FormSettings: a primeira gravação cria (CB-9).
    await prisma.formSettings.upsert({
      where: { formId: input.formId },
      update: { responsesDashboard },
      create: {
        formId: input.formId,
        primaryColor: defaultPrimaryColor,
        backgroundColor: defaultBackgroundColor,
        responsesDashboard,
      },
    });
    return { ok: true };
  });
