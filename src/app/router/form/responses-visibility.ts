import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import z from "zod";
import { defaultBackgroundColor, defaultPrimaryColor } from "@/features/form/constants";
import {
  canManageResponsesVisibility,
  RESPONSES_VISIBILITY_VALUES,
  type ResponsesVisibility,
} from "@/features/form/lib/responses-visibility";

// Quem vê as fichas do formulário (spec 0198). Gravado na hora, fora do salvar do construtor.

const MAX_VIEWERS = 200;

async function loadFormAndRole(formId: string, organizationId: string, userId: string) {
  const [form, member] = await Promise.all([
    prisma.form.findFirst({
      where: { id: formId, organizationId },
      select: {
        id: true,
        userId: true,
        settings: { select: { responsesVisibility: true, responsesViewerUserIds: true } },
      },
    }),
    prisma.member.findFirst({ where: { organizationId, userId }, select: { role: true } }),
  ]);
  return { form, memberRole: member?.role ?? null };
}

export const getResponsesVisibility = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({ method: "GET", path: "/forms/:formId/responses-visibility", summary: "Who can see the records of a form", tags: ["Forms"] })
  .input(z.object({ formId: z.string() }))
  .handler(async ({ input, context, errors }) => {
    const { form, memberRole } = await loadFormAndRole(input.formId, context.org.id, context.user.id);
    if (!form) throw errors.NOT_FOUND({ message: "Formulário não encontrado" });
    return {
      visibility: (form.settings?.responsesVisibility ?? "ORG_MEMBERS") as ResponsesVisibility,
      viewerUserIds: form.settings?.responsesViewerUserIds ?? [],
      canManage: canManageResponsesVisibility(form.userId, { userId: context.user.id, memberRole }),
    };
  });

export const updateResponsesVisibility = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({ method: "POST", path: "/forms/:formId/responses-visibility", summary: "Choose who can see the records of a form", tags: ["Forms"] })
  .input(
    z.object({
      formId: z.string(),
      visibility: z.enum(RESPONSES_VISIBILITY_VALUES),
      viewerUserIds: z.array(z.string()).max(MAX_VIEWERS).default([]),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const organizationId = context.org.id;
    const { form, memberRole } = await loadFormAndRole(input.formId, organizationId, context.user.id);
    if (!form) throw errors.NOT_FOUND({ message: "Formulário não encontrado" });
    if (!canManageResponsesVisibility(form.userId, { userId: context.user.id, memberRole })) {
      throw errors.FORBIDDEN({ message: "Só quem criou o formulário, o dono ou um administrador escolhe quem vê as fichas." });
    }

    // Só membros da empresa entram na lista (spec 0198, segurança de dados).
    const viewerUserIds =
      input.visibility === "SELECTED" && input.viewerUserIds.length > 0
        ? (
            await prisma.member.findMany({
              where: { organizationId, userId: { in: [...new Set(input.viewerUserIds)] } },
              select: { userId: true },
            })
          ).map((member) => member.userId)
        : [];

    // Formulários antigos não têm FormSettings: a primeira gravação cria.
    await prisma.formSettings.upsert({
      where: { formId: form.id },
      update: { responsesVisibility: input.visibility, responsesViewerUserIds: viewerUserIds },
      create: {
        formId: form.id,
        primaryColor: defaultPrimaryColor,
        backgroundColor: defaultBackgroundColor,
        responsesVisibility: input.visibility,
        responsesViewerUserIds: viewerUserIds,
      },
    });
    return { visibility: input.visibility, viewerUserIds };
  });
