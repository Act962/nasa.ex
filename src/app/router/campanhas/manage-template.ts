import { ORPCError } from "@orpc/server";
import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireAppPermission } from "@/app/middlewares/app-permission";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { logActivity } from "@/features/admin/lib/activity-logger";
import { isTemplateEditable, parseTemplateDraft } from "@/features/campanhas/lib/parse-template-components";
import {
  templateTargetSchema,
  updateTemplateSchema,
} from "@/features/campanhas/schema/template-schemas";
import {
  deleteWhatsAppTemplate,
  loadWhatsAppTemplate,
  updateWhatsAppTemplate,
} from "@/features/campanhas/server/lib/manage-whatsapp-template";

// Abrir, editar e excluir um modelo que já está na Meta (spec 0192).

export const getTemplate = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .use(requireAppPermission("campanhas", "canView"))
  .input(templateTargetSchema)
  .handler(async ({ input, context }) => {
    const { template } = await loadWhatsAppTemplate({ ...input, organizationId: context.org.id });
    const draft = parseTemplateDraft(template);
    if (!draft) {
      throw new ORPCError("BAD_REQUEST", {
        message: "Este modelo tem partes que o ÓRBITA ainda não edita. Use o Gerenciador do WhatsApp.",
      });
    }
    return { draft, status: template.status, isEditable: isTemplateEditable(template.status) };
  });

export const updateTemplate = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .use(requireAppPermission("campanhas", "canView"))
  .use(requireAppPermission("campanhas", "canEdit"))
  .input(updateTemplateSchema)
  .handler(async ({ input, context }) => {
    const { org, user } = context;
    const updated = await updateWhatsAppTemplate({ ...input, organizationId: org.id });
    await logActivity({
      organizationId: org.id,
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      userImage: user.image,
      appSlug: "campanhas",
      action: "broadcast_template.updated",
      actionLabel: `Editou o modelo ${updated.name}`,
      resource: "broadcast_template",
      resourceId: updated.id,
      metadata: { name: updated.name },
    }).catch(() => {});
    return updated;
  });

export const deleteTemplate = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .use(requireAppPermission("campanhas", "canView"))
  .use(requireAppPermission("campanhas", "canDelete"))
  .input(templateTargetSchema)
  .handler(async ({ input, context }) => {
    const { org, user } = context;
    const deleted = await deleteWhatsAppTemplate({ ...input, organizationId: org.id });
    await logActivity({
      organizationId: org.id,
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      userImage: user.image,
      appSlug: "campanhas",
      action: "broadcast_template.deleted",
      actionLabel: `Excluiu o modelo ${deleted.name}`,
      resource: "broadcast_template",
      resourceId: deleted.id,
      metadata: { name: deleted.name },
    }).catch(() => {});
    return deleted;
  });
