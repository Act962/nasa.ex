import "server-only";

import prisma from "@/lib/prisma";
import { birthdayDiscountUntil, formatIsoDateBr } from "../lib/birthday";
import { loadLeadForgeHistory } from "./lead-forge-history";

// Oferta de aniversário do lead (spec 0163): desconto do STAR FRIENDS + o que o cliente já comprou.
// Montada em código, sem IA: sai igual todo ano, nunca cita custo ou margem e não gasta Stars.

const OFFER_ITEMS_LIMIT = 3;

export interface BirthdayDiscount {
  percent: number;
  validDays: number;
  programName: string;
}

export async function loadBirthdayDiscount(organizationId: string): Promise<BirthdayDiscount | null> {
  const program = await prisma.loyaltyProgram.findUnique({
    where: { organizationId },
    select: { isActive: true, name: true, birthdayDiscountPercent: true, birthdayDiscountDays: true },
  });
  if (!program?.isActive || !program.birthdayDiscountPercent) return null;
  return { percent: program.birthdayDiscountPercent, validDays: program.birthdayDiscountDays, programName: program.name };
}

/** Itens mais comprados pelo cliente, do mais frequente para o menos. */
async function loadTopPurchasedItems(organizationId: string, leadId: string): Promise<string[]> {
  const history = await loadLeadForgeHistory(organizationId, leadId);
  const countByItem = new Map<string, number>();
  for (const purchase of history.purchases) {
    for (const item of purchase.items) countByItem.set(item.name, (countByItem.get(item.name) ?? 0) + 1);
  }
  return [...countByItem.entries()]
    .sort((first, second) => second[1] - first[1])
    .slice(0, OFFER_ITEMS_LIMIT)
    .map(([name]) => name);
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} e ${names.at(-1)}`;
}

export interface BirthdayOfferVariables {
  idade: string;
  desconto: string;
  validade: string;
  itens: string;
  /** Frase pronta da oferta; vazia quando a empresa não configurou desconto de aniversário. */
  oferta: string;
}

export async function buildBirthdayOffer(params: {
  organizationId: string;
  leadId: string;
  celebratedOn: string;
  age: number | null;
  discount: BirthdayDiscount | null;
}): Promise<BirthdayOfferVariables> {
  const items = await loadTopPurchasedItems(params.organizationId, params.leadId);
  const itemsText = joinNames(items);
  const base = { idade: params.age !== null ? String(params.age) : "", itens: itemsText };
  if (!params.discount) return { ...base, desconto: "", validade: "", oferta: "" };

  const until = formatIsoDateBr(birthdayDiscountUntil(params.celebratedOn, params.discount.validDays));
  const percentText = `${params.discount.percent}%`;
  const scope = itemsText ? `, inclusive em ${itemsText}` : "";
  return {
    ...base,
    desconto: percentText,
    validade: until,
    oferta: `Como presente do ${params.discount.programName}, você tem ${percentText} de desconto${scope}, até ${until}.`,
  };
}
