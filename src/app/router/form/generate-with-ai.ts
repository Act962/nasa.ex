import { generateText } from "ai";
import z from "zod";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import { base } from "@/app/middlewares/base";
import prisma from "@/lib/prisma";
import { MissingPlatformAiKeyError, resolveAiFor } from "@/features/ia/server/resolve-ai-for";
import { recordAiUsage } from "@/features/ia/server/record-ai-usage";
import { generateFormQuestionPrompt } from "@/features/form/lib/prompts";
import type { FormBlockInstance } from "@/features/form/types";
import { parseGeneratedForm } from "@/features/form/lib/parse-generated-form";

// Assistente do construtor de formulários: a IA roda no servidor, na ordem de Admin → IA da plataforma.

const RESOURCE_ID = "forms.assistant";
const DEFAULT_PROVIDER = "google";
const DEFAULT_MODEL_ID = "gemini-2.5-flash";
const MAX_CURRENT_BLOCKS_CHARS = 60_000;

export const generateFormWithAi = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({ method: "POST", path: "/forms/:formId/ai-assist", summary: "Generate form blocks with AI" })
  .input(
    z.object({
      formId: z.string().min(1),
      userRequest: z.string().trim().min(1).max(2_000),
      /** Blocos do construtor (podem ainda não estar salvos): a IA evita repetir perguntas. */
      currentBlocks: z.array(z.unknown()).default([]),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    const form = await prisma.form.findFirst({
      where: { id: input.formId, organizationId: context.org.id },
      select: { name: true, description: true, published: true },
    });
    if (!form) throw errors.NOT_FOUND({ message: "Formulário não encontrado." });
    if (form.published) throw errors.BAD_REQUEST({ message: "Despublique o formulário para gerar perguntas com o Astro." });

    const serializedBlocks = JSON.stringify(input.currentBlocks);
    const currentBlocks = (serializedBlocks.length <= MAX_CURRENT_BLOCKS_CHARS ? input.currentBlocks : []) as FormBlockInstance[];

    const resolvedAi = await resolveAiFor({ resourceId: RESOURCE_ID, organizationId: context.org.id, provider: DEFAULT_PROVIDER, modelId: DEFAULT_MODEL_ID }).catch((resolveError: unknown) => {
      if (resolveError instanceof MissingPlatformAiKeyError) throw errors.BAD_REQUEST({ message: "A IA da plataforma não está configurada. Avise o administrador." });
      throw resolveError;
    });
    const prompt = generateFormQuestionPrompt(input.userRequest, form.name ?? "", form.description ?? "", currentBlocks);

    const { text, usage } = await generateText({
      model: resolvedAi.model,
      system: "Responda apenas com o objeto JSON pedido, sem texto antes ou depois. Escreva os textos do formulário em português do Brasil.",
      prompt,
      maxOutputTokens: 8_192,
    });

    void recordAiUsage({
      resourceId: RESOURCE_ID,
      organizationId: context.org.id,
      userId: context.user.id,
      provider: resolvedAi.provider,
      modelId: resolvedAi.modelId,
      keySource: resolvedAi.keySource,
      usage,
    });

    try {
      const generatedForm = parseGeneratedForm(text);
      if (generatedForm.blocks.length === 0) throw new Error("A IA não devolveu nenhum bloco válido.");
      return generatedForm;
    } catch (parseError) {
      console.warn("[form/ai-assist] resposta da IA fora do formato.", parseError instanceof Error ? parseError.message : parseError);
      throw errors.BAD_REQUEST({ message: "O Astro não conseguiu montar o formulário. Tente descrever de outro jeito." });
    }
  });
