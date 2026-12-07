import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { findOrgStatus } from "@/features/trackings/server/tracking-org-scope";
import { findStatusReferencedWorkflows } from "@/features/trackings/server/tracking-commands";
import z from "zod";

/** Fluxos que apontam para a coluna: o diálogo de excluir coluna mostra quais automações vão quebrar. */
export const getStatusReferencedWorkflows = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .input(
    z.object({
      statusId: z.string(),
    }),
  )
  .output(
    z.object({
      workflows: z.array(
        z.object({
          workflowId: z.string(),
          name: z.string(),
          trackingId: z.string().nullable(),
          trackingName: z.string().nullable(),
          nodeType: z.string(),
          isActive: z.boolean(),
        }),
      ),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    if (!(await findOrgStatus(input.statusId, context.org.id))) throw errors.NOT_FOUND();
    return { workflows: await findStatusReferencedWorkflows(input.statusId) };
  });
