import "server-only";
import prisma from "@/lib/prisma";
import type { Prisma } from "@/generated/prisma/client";
import {
  canViewAllFormResponses,
  type ResponsesVisibility,
} from "@/features/form/lib/responses-visibility";

// Aplicação da regra de quem vê as fichas (spec 0198, RNF-1). Toda leitura de conteúdo
// de resposta ou ficha passa por aqui; contagens agregadas não (D-4).

async function findMemberRole(organizationId: string, userId: string): Promise<string | null> {
  const member = await prisma.member.findFirst({ where: { organizationId, userId }, select: { role: true } });
  return member?.role ?? null;
}

/** Formulários da empresa cujas fichas o usuário NÃO pode ver todas. Vazio = nenhuma restrição. */
export async function findHiddenFormIds(organizationId: string, userId: string): Promise<string[]> {
  const restricted = await prisma.formSettings.findMany({
    where: { responsesVisibility: { not: "ORG_MEMBERS" }, form: { organizationId } },
    select: { formId: true, responsesVisibility: true, responsesViewerUserIds: true, form: { select: { userId: true } } },
  });
  if (restricted.length === 0) return [];
  const memberRole = await findMemberRole(organizationId, userId);
  return restricted
    .filter(
      (settings) =>
        !canViewAllFormResponses(
          {
            visibility: settings.responsesVisibility as ResponsesVisibility,
            viewerUserIds: settings.responsesViewerUserIds,
            formCreatorId: settings.form.userId,
          },
          { userId, memberRole },
        ),
    )
    .map((settings) => settings.formId);
}

/** Pode ver todas as fichas deste formulário? */
export async function canViewAllResponsesOfForm(formId: string, userId: string): Promise<boolean> {
  const form = await prisma.form.findUnique({
    where: { id: formId },
    select: {
      organizationId: true,
      userId: true,
      settings: { select: { responsesVisibility: true, responsesViewerUserIds: true } },
    },
  });
  if (!form) return false;
  const visibility = (form.settings?.responsesVisibility ?? "ORG_MEMBERS") as ResponsesVisibility;
  if (visibility === "ORG_MEMBERS") return true;
  const memberRole = await findMemberRole(form.organizationId, userId);
  return canViewAllFormResponses(
    { visibility, viewerUserIds: form.settings?.responsesViewerUserIds ?? [], formCreatorId: form.userId },
    { userId, memberRole },
  );
}

/** Filtro de respostas visíveis numa lista que cruza formulários. Use dentro de `AND`. */
export async function visibleResponsesWhere(organizationId: string, userId: string): Promise<Prisma.FormResponsesWhereInput> {
  const hiddenFormIds = await findHiddenFormIds(organizationId, userId);
  if (hiddenFormIds.length === 0) return {};
  return { OR: [{ formId: { notIn: hiddenFormIds } }, { createdById: userId }] };
}

/** Filtro de fichas visíveis numa lista que cruza formulários. Use dentro de `AND`. */
export async function visibleRecordsWhere(organizationId: string, userId: string): Promise<Prisma.FormRecordWhereInput> {
  const hiddenFormIds = await findHiddenFormIds(organizationId, userId);
  if (hiddenFormIds.length === 0) return {};
  return { OR: [{ formId: { notIn: hiddenFormIds } }, { response: { createdById: userId } }] };
}

/** Filtro de respostas de UM formulário: tudo ou só as do próprio usuário. */
export async function formResponsesWhere(formId: string, userId: string): Promise<Prisma.FormResponsesWhereInput> {
  return (await canViewAllResponsesOfForm(formId, userId)) ? {} : { createdById: userId };
}

/** Filtro de fichas de UM formulário: tudo ou só as do próprio usuário. */
export async function formRecordsWhere(formId: string, userId: string): Promise<Prisma.FormRecordWhereInput> {
  return (await canViewAllResponsesOfForm(formId, userId)) ? {} : { response: { createdById: userId } };
}
