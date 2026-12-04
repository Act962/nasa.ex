import "server-only";

// Itens da proposta como o CLIENTE pode ver (spec 0161, RF-10 e RF-14): nunca custo; em
// "Só o valor final", um único item com o título e o total das linhas. Usado pela página
// pública, pela rota pública e pelo recibo.

type DecimalLike = { toString(): string };

export interface StoredProposalLine {
  id: string;
  productId: string;
  quantity: DecimalLike;
  unitValue: DecimalLike;
  discount: DecimalLike | null;
  description: string | null;
  order: number;
  product: { id: string; name: string; unit: string; imageUrl: string | null; description?: string | null };
}

export interface ClientProposalLine {
  id: string;
  productId: string;
  quantity: string;
  unitValue: string;
  discount: string | null;
  description: string | null;
  order: number;
  product: { id: string; name: string; unit: string; imageUrl: string | null; description: string | null };
}

const FINAL_VALUE_LINE_ID = "valor-final";

export function toClientProposalLines(proposal: {
  title: string;
  showItemPricesToClient: boolean;
  products: StoredProposalLine[];
}): ClientProposalLine[] {
  if (proposal.showItemPricesToClient || proposal.products.length === 0) {
    return proposal.products.map((line) => ({
      id: line.id,
      productId: line.productId,
      quantity: line.quantity.toString(),
      unitValue: line.unitValue.toString(),
      discount: line.discount?.toString() ?? null,
      description: line.description,
      order: line.order,
      product: {
        id: line.product.id,
        name: line.product.name,
        unit: line.product.unit,
        imageUrl: line.product.imageUrl,
        description: line.product.description ?? null,
      },
    }));
  }
  const finalValue = proposal.products.reduce(
    (sum, line) => sum + Number(line.quantity) * Number(line.unitValue) - Number(line.discount ?? 0),
    0,
  );
  return [
    {
      id: FINAL_VALUE_LINE_ID,
      productId: FINAL_VALUE_LINE_ID,
      quantity: "1",
      unitValue: (Math.round(finalValue * 100) / 100).toFixed(2),
      discount: null,
      description: null,
      order: 0,
      product: { id: FINAL_VALUE_LINE_ID, name: proposal.title, unit: "serv", imageUrl: null, description: null },
    },
  ];
}

/** Seleção dos itens para telas do cliente: só o que `toClientProposalLines` precisa, nunca `unitCost`. */
export const CLIENT_PROPOSAL_LINES_SELECT = {
  select: {
    id: true,
    productId: true,
    quantity: true,
    unitValue: true,
    discount: true,
    description: true,
    order: true,
    product: { select: { id: true, name: true, unit: true, imageUrl: true, description: true } },
  },
  orderBy: { order: "asc" as const },
};
