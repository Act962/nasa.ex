import { z } from "zod";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { base } from "@/app/middlewares/base";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { createSubActionStep, deleteSubActionStep, STEP_TITLE_MAX, updateSubActionStep } from "../lib/sub-action-steps";

const authed = base.use(requiredAuthMiddleware).use(requireOrgMiddleware);
const titleSchema = z.string().trim().min(1).max(STEP_TITLE_MAX);

export const createStep = authed
  .input(z.object({ subActionId: z.string().min(1), title: titleSchema }))
  .handler(async ({ input, context }) => createSubActionStep({ org: context.org, userId: context.user.id, ...input }));

export const updateStep = authed
  .input(z.object({ stepId: z.string().min(1), title: titleSchema.optional(), isDone: z.boolean().optional() }))
  .handler(async ({ input, context }) => updateSubActionStep({ org: context.org, userId: context.user.id, ...input }));

export const deleteStep = authed
  .input(z.object({ stepId: z.string().min(1) }))
  .handler(async ({ input, context }) => deleteSubActionStep({ org: context.org, userId: context.user.id, ...input }));
