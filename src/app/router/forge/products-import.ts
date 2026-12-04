import { base } from "@/app/middlewares/base";
import { requiredAuthMiddleware } from "@/app/middlewares/auth";
import { requireOrgMiddleware } from "@/app/middlewares/org";
import prisma from "@/lib/prisma";
import { z } from "zod";
import { canSeeForgeCost } from "@/features/forge/server/cost-visibility";
import { PRODUCT_KINDS, priceFromCost, type KindMargins } from "@/features/forge/lib/quote-margin";

// Importa o catálogo da planilha (spec 0161, RF-4). A tela lê a planilha e manda as linhas;
// `apply: false` devolve a prévia (novos, atualizados) sem gravar.

const MAX_ROWS = 2000;
const UPDATE_BATCH_SIZE = 200;

const rowSchema = z.object({
  line: z.number().int(),
  name: z.string().trim().min(1).max(200),
  sku: z.string().trim().min(1).max(60),
  kind: z.enum(PRODUCT_KINDS),
  unit: z.string().trim().min(1).max(20),
  costValue: z.number().min(0).nullable(),
  marginBps: z.number().int().min(-10000).max(100000).nullable(),
  value: z.number().min(0).nullable(),
});

type ImportRow = z.infer<typeof rowSchema>;

function resolveSalePrice(row: ImportRow, kindMargins: KindMargins): number {
  if (row.value != null) return row.value;
  return priceFromCost(row.costValue ?? 0, row.marginBps ?? kindMargins[row.kind]);
}

export const importForgeProductsSheet = base
  .use(requiredAuthMiddleware)
  .use(requireOrgMiddleware)
  .route({ method: "POST", summary: "Import forge catalog from a sheet", tags: ["Forge"] })
  .input(z.object({ rows: z.array(rowSchema).min(1).max(MAX_ROWS), apply: z.boolean() }))
  .output(
    z.object({
      newCount: z.number(),
      updateCount: z.number(),
      newSkus: z.array(z.string()),
      updatedSkus: z.array(z.string()),
      isApplied: z.boolean(),
    }),
  )
  .handler(async ({ input, context, errors }) => {
    if (!(await canSeeForgeCost(context.org.id, context.user.id))) {
      throw errors.FORBIDDEN({ message: "Só quem pode editar o Forge importa o catálogo com custos." });
    }
    const organizationId = context.org.id;
    const [existing, settings] = await Promise.all([
      prisma.forgeProduct.findMany({
        where: { organizationId, sku: { in: input.rows.map((row) => row.sku) } },
        select: { id: true, sku: true },
      }),
      prisma.forgeSettings.findUnique({
        where: { organizationId },
        select: { laborMarginBps: true, materialMarginBps: true, partMarginBps: true, serviceMarginBps: true },
      }),
    ]);
    const kindMargins: KindMargins = {
      LABOR: settings?.laborMarginBps ?? 0,
      MATERIAL: settings?.materialMarginBps ?? 0,
      PART: settings?.partMarginBps ?? 0,
      SERVICE: settings?.serviceMarginBps ?? 0,
    };
    const existingIdBySku = new Map(existing.map((product) => [product.sku, product.id]));
    const newRows = input.rows.filter((row) => !existingIdBySku.has(row.sku));
    const updateRows = input.rows.filter((row) => existingIdBySku.has(row.sku));

    if (input.apply) {
      if (newRows.length > 0) {
        await prisma.forgeProduct.createMany({
          data: newRows.map((row) => ({
            organizationId,
            name: row.name,
            sku: row.sku,
            unit: row.unit,
            kind: row.kind,
            costValue: row.costValue,
            defaultMarginBps: row.marginBps,
            value: resolveSalePrice(row, kindMargins),
            createdById: context.user.id,
          })),
          skipDuplicates: true,
        });
      }
      for (let start = 0; start < updateRows.length; start += UPDATE_BATCH_SIZE) {
        const batch = updateRows.slice(start, start + UPDATE_BATCH_SIZE);
        await prisma.$transaction(
          batch.map((row) =>
            prisma.forgeProduct.update({
              where: { id: existingIdBySku.get(row.sku), organizationId },
              data: {
                name: row.name,
                unit: row.unit,
                kind: row.kind,
                costValue: row.costValue,
                defaultMarginBps: row.marginBps,
                value: resolveSalePrice(row, kindMargins),
              },
            }),
          ),
        );
      }
    }

    return {
      newCount: newRows.length,
      updateCount: updateRows.length,
      newSkus: newRows.map((row) => row.sku),
      updatedSkus: updateRows.map((row) => row.sku),
      isApplied: input.apply,
    };
  });
