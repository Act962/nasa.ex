import "server-only";
import { randomUUID } from "crypto";
import prisma from "@/lib/prisma";
import { emitWebhookEvent } from "@/modules/webhooks";
import { logActivity } from "@/features/admin/lib/activity-logger";
import { defaultBackgroundColor, defaultPrimaryColor } from "@/features/form/constants";
import { chargeStarsByAction } from "@/features/stars/lib/charge-by-action";
import type { FormBlockInstance } from "@/features/form/types";

// Criar e publicar formulário: usados pela tela (rotas oRPC) e pelo MCP (spec 0154, D-1).

export interface FormActor {
  id: string;
  name: string;
  email: string;
  image?: string | null;
}

const withVia = (label: string, via?: string) => (via ? `${label} (via ${via})` : label);

export async function createFormRecord(params: {
  organizationId: string;
  actor: FormActor;
  via?: string;
  name: string;
  description?: string;
  trackingId?: string;
  statusId?: string;
  blocks?: FormBlockInstance[];
}) {
  const jsonBlock = JSON.stringify(params.blocks ?? []);
  const form = await prisma.form.create({
    data: {
      name: params.name,
      description: params.description,
      userId: params.actor.id,
      organizationId: params.organizationId,
      jsonBlock,
      content: jsonBlock,
      shareUrl: randomUUID(),
      settings: {
        create: {
          primaryColor: defaultPrimaryColor,
          backgroundColor: defaultBackgroundColor,
          ...(params.trackingId && { trackingId: params.trackingId }),
          ...(params.statusId && { statusId: params.statusId }),
        },
      },
    },
  });

  await logActivity({
    organizationId: params.organizationId,
    userId: params.actor.id,
    userName: params.actor.name,
    userEmail: params.actor.email,
    userImage: params.actor.image,
    appSlug: "forms",
    subAppSlug: "forms-builder",
    featureKey: "forms.form.created",
    action: "forms.form.created",
    actionLabel: withVia(`Criou o formulário "${form.name}"`, params.via),
    resource: form.name,
    resourceId: form.id,
    metadata: { hasTracking: !!params.trackingId, ...(params.via ? { via: params.via } : {}) },
  });

  return form;
}

/** Publicar cobra Stars; despublicar não. */
export async function setFormPublished(params: { formId: string; published: boolean; actor: FormActor; via?: string }) {
  const previous = await prisma.form.findUnique({ where: { id: params.formId }, select: { published: true } });
  const form = await prisma.form.update({
    where: { id: params.formId },
    data: { published: params.published },
    select: { id: true, name: true, published: true, organizationId: true },
  });

  await logActivity({
    organizationId: form.organizationId,
    userId: params.actor.id,
    userName: params.actor.name,
    userEmail: params.actor.email,
    userImage: params.actor.image,
    appSlug: "forms",
    subAppSlug: "forms-builder",
    featureKey: params.published ? "forms.form.published" : "forms.form.unpublished",
    action: params.published ? "form_publish" : "forms.form.unpublished",
    actionLabel: withVia(params.published ? `Publicou o formulário "${form.name}"` : `Despublicou o formulário "${form.name}"`, params.via),
    resource: form.name,
    resourceId: form.id,
    ...(params.via ? { metadata: { via: params.via } } : {}),
  });

  if (previous && previous.published !== form.published) {
    emitWebhookEvent({ type: form.published ? "form.published" : "form.unpublished", subjectId: form.id, actorUserId: params.actor.id });
  }

  if (params.published) {
    await chargeStarsByAction(form.organizationId, "form_publish", {
      userId: params.actor.id,
      description: `Publicou form "${form.name}"`,
      appSlug: "forms",
    });
  }

  return form;
}
