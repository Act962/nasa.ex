import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import { z } from "zod";
import { canSeeForgeCost, toMoneyStringOrNull } from "@/features/forge/server/cost-visibility";
import { PRODUCT_KINDS } from "@/features/forge/lib/quote-margin";

const productShape = z.object({
  id: z.string(),
  organizationId: z.string(),
  name: z.string(),
  sku: z.string(),
  imageUrl: z.string().nullable(),
  unit: z.string(),
  description: z.string().nullable(),
  value: z.string(),
  taxClassificationId: z.string().nullable().optional(),
  kind: z.enum(PRODUCT_KINDS),
  /** Nulos para quem não tem "Editar" no Forge (spec 0161, RF-11). */
  costValue: z.string().nullable(),
  defaultMarginBps: z.number().nullable(),
  archivedAt: z.date().nullable().optional(),
  createdAt: z.date(),
  updatedAt: z.date(),
});

/** Classificação tributária (aba Contábil, spec 0051) só vale se for da própria org. */
type ProductRow = {
  value: { toString(): string };
  costValue: { toString(): string } | null;
  defaultMarginBps: number | null;
};

function toProductOutput<TProduct extends ProductRow>(product: TProduct, canSeeCost: boolean) {
  return {
    ...product,
    value: product.value.toString(),
    costValue: canSeeCost ? toMoneyStringOrNull(product.costValue) : null,
    defaultMarginBps: canSeeCost ? product.defaultMarginBps : null,
  };
}

const costInputSchema = {
  kind: z.enum(PRODUCT_KINDS).optional(),
  costValue: z.string().nullable().optional(),
  defaultMarginBps: z.number().int().min(-10000).max(100000).nullable().optional(),
};

async function resolveOwnClassificationId(
  classificationId: string | null | undefined,
  organizationId: string,
): Promise<string | null> {
  if (!classificationId) return null;
  const classification = await prisma.productTaxClassification.findFirst({
    where: { id: classificationId, organizationId },
    select: { id: true },
  });
  return classification?.id ?? null;
}

const isUniqueViolation = (error: unknown) => (error as { code?: string } | null)?.code === "P2002";

/** Produto arquivado não aparece na lista, mas o código dele continua ocupado. */
async function describeTakenSku(organizationId: string, sku: string): Promise<string> {
  const owner = await prisma.forgeProduct.findFirst({ where: { organizationId, sku }, select: { name: true, archivedAt: true } });
  if (!owner) return `O SKU ${sku} já está em uso.`;
  return owner.archivedAt
    ? `O SKU ${sku} é do produto arquivado "${owner.name}". Restaure-o em "Arquivados" ou use outro SKU.`
    : `O SKU ${sku} já é do produto "${owner.name}".`;
}

export const listForgeProducts = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({ method: "GET", summary: "List forge products", tags: ["Forge"] })
  .input(z.object({ search: z.string().optional(), archived: z.boolean().optional(), includeIds: z.array(z.string()).max(200).optional() }))
  .output(z.object({ products: z.array(productShape), canSeeCost: z.boolean() }))
  .handler(async ({ input, context, errors }) => {
    try {
      const products = await prisma.forgeProduct.findMany({
        where: {
          organizationId: context.org.id,
          // Arquivado (spec 0212) só aparece no filtro "Arquivados" ou na proposta em edição que já o usa.
          AND: [input.archived ? { archivedAt: { not: null } } : { OR: [{ archivedAt: null }, { id: { in: input.includeIds ?? [] } }] }],
          ...(input.search
            ? {
                OR: [
                  { name: { contains: input.search, mode: "insensitive" } },
                  { sku: { contains: input.search, mode: "insensitive" } },
                ],
              }
            : {}),
        },
        orderBy: { createdAt: "desc" },
      });
      const canSeeCost = await canSeeForgeCost(context.org.id, context.user.id);
      return { products: products.map((product) => toProductOutput(product, canSeeCost)), canSeeCost };
    } catch {
      throw errors.INTERNAL_SERVER_ERROR;
    }
  });

export const createForgeProduct = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({ method: "POST", summary: "Create forge product", tags: ["Forge"] })
  .input(
    z.object({
      name: z.string(),
      sku: z.string(),
      imageUrl: z.string().optional(),
      unit: z.string().default("un"),
      description: z.string().optional(),
      value: z.string(),
      taxClassificationId: z.string().nullable().optional(),
      ...costInputSchema,
    }),
  )
  .output(z.object({ product: productShape }))
  .handler(async ({ input, context, errors }) => {
    try {
      const canSeeCost = await canSeeForgeCost(context.org.id, context.user.id);
      const product = await prisma.forgeProduct.create({
        data: {
          organizationId: context.org.id,
          name: input.name,
          sku: input.sku,
          imageUrl: input.imageUrl && input.imageUrl.trim() !== "" ? input.imageUrl : null,
          unit: input.unit,
          description: input.description && input.description.trim() !== "" ? input.description : null,
          value: input.value,
          createdById: context.user.id,
          taxClassificationId: await resolveOwnClassificationId(input.taxClassificationId, context.org.id),
          kind: input.kind,
          ...(canSeeCost ? { costValue: input.costValue ?? null, defaultMarginBps: input.defaultMarginBps ?? null } : {}),
        },
      });
      return { product: toProductOutput(product, canSeeCost) };
    } catch (err) {
      if (isUniqueViolation(err)) throw errors.BAD_REQUEST({ message: await describeTakenSku(context.org.id, input.sku) });
      console.error("[forge/products create]", err);
      throw errors.INTERNAL_SERVER_ERROR;
    }
  });

export const updateForgeProduct = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({ method: "PATCH", summary: "Update forge product", tags: ["Forge"] })
  .input(
    z.object({
      id: z.string(),
      name: z.string().optional(),
      sku: z.string().optional(),
      imageUrl: z.string().nullable().optional(),
      unit: z.string().optional(),
      description: z.string().nullable().optional(),
      value: z.string().optional(),
      taxClassificationId: z.string().nullable().optional(),
      ...costInputSchema,
    }),
  )
  .output(z.object({ product: productShape }))
  .handler(async ({ input, context, errors }) => {
    try {
      const canSeeCost = await canSeeForgeCost(context.org.id, context.user.id);
      const product = await prisma.forgeProduct.update({
        where: { id: input.id, organizationId: context.org.id },
        data: {
          name: input.name,
          sku: input.sku,
          imageUrl: input.imageUrl,
          unit: input.unit,
          description: input.description,
          value: input.value,
          ...(input.taxClassificationId !== undefined
            ? { taxClassificationId: await resolveOwnClassificationId(input.taxClassificationId, context.org.id) }
            : {}),
          kind: input.kind,
          ...(canSeeCost ? { costValue: input.costValue, defaultMarginBps: input.defaultMarginBps } : {}),
        },
      });
      return { product: toProductOutput(product, canSeeCost) };
    } catch (err) {
      if (isUniqueViolation(err) && input.sku) throw errors.BAD_REQUEST({ message: await describeTakenSku(context.org.id, input.sku) });
      console.error("[forge/products update]", err);
      throw errors.INTERNAL_SERVER_ERROR;
    }
  });

export const deleteForgeProduct = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({ method: "DELETE", summary: "Delete forge product", tags: ["Forge"] })
  .input(z.object({ id: z.string() }))
  .output(z.object({ ok: z.boolean() }))
  .handler(async ({ input, context, errors }) => {
    const product = await prisma.forgeProduct.findFirst({
      where: { id: input.id, organizationId: context.org.id },
      select: { id: true, _count: { select: { proposalProducts: true } } },
    });
    if (!product) throw errors.NOT_FOUND({ message: "Produto não encontrado." });
    // O item da proposta aponta para o produto: apagar quebraria as propostas já feitas.
    const proposalCount = product._count.proposalProducts;
    if (proposalCount > 0) {
      throw errors.BAD_REQUEST({
        message: `Este produto está em ${proposalCount} ${proposalCount === 1 ? "proposta" : "propostas"} e não pode ser excluído. Tire-o das propostas antes de excluir.`,
      });
    }
    await prisma.forgeProduct.delete({ where: { id: product.id } });
    return { ok: true };
  });

const USAGE_LIST_LIMIT = 10;

/** Em quantas e em quais propostas o produto está (spec 0212). Só propostas da empresa ativa. */
export const getForgeProductUsage = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({ method: "GET", summary: "Proposals that use a forge product", tags: ["Forge"] })
  .input(z.object({ id: z.string() }))
  .handler(async ({ input, context, errors }) => {
    const product = await prisma.forgeProduct.findFirst({ where: { id: input.id, organizationId: context.org.id }, select: { id: true } });
    if (!product) throw errors.NOT_FOUND({ message: "Produto não encontrado." });
    const where = { organizationId: context.org.id, products: { some: { productId: product.id } } };
    const [proposalCount, proposals] = await Promise.all([
      prisma.forgeProposal.count({ where }),
      prisma.forgeProposal.findMany({ where, orderBy: { number: "desc" }, take: USAGE_LIST_LIMIT, select: { id: true, number: true, title: true, status: true } }),
    ]);
    return { proposalCount, proposals };
  });

const setArchived = (isArchived: boolean) =>
  base
    .use(requiredAuthMiddleware)
    .use(requireOrgMiddleware)
    .route({ method: "POST", summary: isArchived ? "Archive forge product" : "Restore forge product", tags: ["Forge"] })
    .input(z.object({ id: z.string() }))
    .handler(async ({ input, context, errors }) => {
      const updated = await prisma.forgeProduct.updateMany({
        where: { id: input.id, organizationId: context.org.id },
        data: { archivedAt: isArchived ? new Date() : null },
      });
      if (updated.count === 0) throw errors.NOT_FOUND({ message: "Produto não encontrado." });
      return { ok: true };
    });

export const archiveForgeProduct = setArchived(true);
export const restoreForgeProduct = setArchived(false);
