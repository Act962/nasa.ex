import { NodeExecutor } from "@/features/tracking-executions/types";
import prisma from "@/lib/prisma";
import { resolvePublicOrigin } from "@/lib/public-origin";
import { NonRetriableError } from "inngest";
import { LeadContext } from "../../schemas";
import { sendLinkToLead } from "../../lib/send-link-to-lead";
import {
  applyVariables,
  buildLeadVariables,
} from "../../lib/interpolate-message";
import { sendAppActionChannel } from "@/inngest/channels/send-app-action";
import { randomBytes } from "crypto";
import { UNRESTRICTED_ITEM_FILTER } from "@/features/nbox/server/can-view-restricted-nbox";
import { flowOriginOf } from "@/features/workflows/lib/flow-origin";

/**
 * SEND_NBOX — garante que o `NBoxItem` está público (gera `publicToken`
 * se faltar) e envia link de download pro lead via WhatsApp.
 *
 * URL: `/api/nbox/public/{publicToken}` — endpoint público que serve o
 * arquivo (download direto ou view). Token base64url cripto-seguro
 * (16 bytes) — unguessable.
 */

export type SendNboxData = {
  nboxItemId: string;
  messageTemplate?: string;
};

const DEFAULT_TEMPLATE =
  "Olá {{nome}}, segue o arquivo {{arquivo_nome}}: {{url}}";

function generatePublicToken(): string {
  return randomBytes(16).toString("base64url");
}

export const sendNboxExecutor: NodeExecutor<SendNboxData> = async ({
  data,
  nodeId,
  context,
  step,
  publish,
}) => {
  return await step.run("send-nbox", async () => {
    const leadCtx = context.lead as LeadContext;
    const realTime = context.realTime as boolean;

    const lead = await prisma.lead.findUnique({
      where: { id: leadCtx.id },
      include: {
        status: true,
        tracking: { select: { name: true, organizationId: true } },
        responsible: { select: { name: true } },
      },
    });
    if (!lead) {
      if (realTime) {
        await publish(
          sendAppActionChannel().status({ nodeId, status: "error" }),
        );
      }
      throw new NonRetriableError("Lead not found");
    }

    try {
      if (realTime) {
        await publish(
          sendAppActionChannel().status({ nodeId, status: "loading" }),
        );
      }

      const item = await prisma.nBoxItem.findFirst({
        where: {
          id: data.nboxItemId,
          organizationId: lead.tracking.organizationId,
          // Documento de pasta restrita nunca vira link público para lead.
          ...UNRESTRICTED_ITEM_FILTER,
        },
        select: {
          id: true,
          name: true,
          mimeType: true,
          isPublic: true,
          publicToken: true,
        },
      });
      if (!item) {
        throw new NonRetriableError(
          "N-Box item not found, restricted, or not in lead's organization",
        );
      }

      // Garante público + token. Se já público com token → reusa.
      let publicToken = item.publicToken;
      if (!item.isPublic || !publicToken) {
        publicToken = generatePublicToken();
        await prisma.nBoxItem.update({
          where: { id: item.id },
          data: { isPublic: true, publicToken },
        });
      }

      const url = `${resolvePublicOrigin()}/api/nbox/public/${publicToken}`;

      const template = data.messageTemplate?.trim() || DEFAULT_TEMPLATE;
      const variables = {
        ...buildLeadVariables(lead),
        "{{url}}": url,
        "{{arquivo_nome}}": item.name,
        "{{arquivo_tipo}}": item.mimeType ?? "",
      };
      const body = applyVariables(template, variables);

      await sendLinkToLead({
        leadId: lead.id,
        trackingId: lead.trackingId,
        body,
        origin: flowOriginOf(context, nodeId),
      });

      if (realTime) {
        await publish(
          sendAppActionChannel().status({ nodeId, status: "success" }),
        );
      }
      return { ...context };
    } catch (error) {
      if (realTime) {
        await publish(
          sendAppActionChannel().status({ nodeId, status: "error" }),
        );
      }
      throw error;
    }
  });
};
