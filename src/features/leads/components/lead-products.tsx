"use client";

import type { ReactNode } from "react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import type {
  CatalogOrderStatus,
  ForgeContractStatus,
  ForgeProposalStatus,
} from "@/generated/prisma/enums";
import {
  CalendarIcon,
  FileSignature,
  ImageIcon,
  ReceiptIcon,
  ShoppingBasket,
  WalletIcon,
} from "lucide-react";
import { OrbitaSpinner } from "@/components/orbita-spinner";
import { useLeadProducts } from "../hooks/use-lead-products";
import { SendQuoteDialog } from "@/features/nerp-catalog/components/send-quote-dialog";
import type { QuoteFormItem } from "@/features/nerp-catalog/components/send-quote-form";
import { QUOTE_STATE_LABEL, type QuoteState } from "@/features/nerp-catalog/lib/order-quote";

type PurchaseItem = {
  name: string;
  quantity: number;
  unitValue: number;
  discount: number;
  total: number;
  imageUrl: string | null;
};

type CatalogQuote = {
  orderId: string;
  saleNumber: number;
  state: QuoteState;
  canSend: boolean;
  shipping: number;
  discount: number;
  items: QuoteFormItem[];
};

type Purchase = {
  key: string;
  origin: "catalog" | "forge";
  title: string;
  date: string;
  total: number;
  statusLabel: string;
  statusClassName: string;
  items: PurchaseItem[];
  catalogQuote?: CatalogQuote;
};

const CATALOG_STATUS_STYLE: Record<
  CatalogOrderStatus,
  { label: string; className: string }
> = {
  RECEIVED: {
    label: "Recebido",
    className: "text-muted-foreground border-line/30 bg-knob/10",
  },
  NEGOTIATING: {
    label: "Em negociação",
    className: "text-info border-info/30 bg-info/10",
  },
  AWAITING_PAYMENT: {
    label: "Aguardando pagamento",
    className: "text-warning border-warning/30 bg-warning/10",
  },
  PAID: {
    label: "Pago",
    className: "text-success border-success/30 bg-success/10",
  },
  IN_LOGISTICS: {
    label: "Em logística",
    className: "text-info border-info/30 bg-info/10",
  },
  DELIVERED: {
    label: "Entregue",
    className: "text-success border-success/30 bg-success/10",
  },
  CANCELED: {
    label: "Cancelado",
    className: "text-destructive border-destructive/30 bg-destructive/10",
  },
};

const FORGE_PAID_STYLE = {
  label: "Paga",
  className: "text-success border-success/30 bg-success/10",
};

const FORGE_ACTIVE_CONTRACT_STYLE = {
  label: "Contrato ativo",
  className: "text-success border-success/30 bg-success/10",
};

const FORGE_PROPOSAL_STATUS_LABEL: Record<ForgeProposalStatus, string> = {
  RASCUNHO: "Rascunho",
  ENVIADA: "Enviada",
  VISUALIZADA: "Visualizada",
  APROVADA: "Aprovada",
  PAGA: "Paga",
  EXPIRADA: "Expirada",
  CANCELADA: "Cancelada",
};

function toForgeStatusStyle(
  status: ForgeProposalStatus,
  contractStatus: ForgeContractStatus | null,
) {
  if (contractStatus === "ATIVO") return FORGE_ACTIVE_CONTRACT_STYLE;
  if (status === "PAGA") return FORGE_PAID_STYLE;
  if (status === "APROVADA") {
    return { label: "Aprovada", className: "text-success border-success/30 bg-success/10" };
  }
  return {
    label: FORGE_PROPOSAL_STATUS_LABEL[status],
    className: "text-muted-foreground border-border bg-muted/30",
  };
}

const currencyFormatter = new Intl.NumberFormat("pt-BR", {
  style: "currency",
  currency: "BRL",
});

function formatCurrency(value: number) {
  return currencyFormatter.format(value);
}

function formatDate(isoDate: string) {
  return new Date(isoDate).toLocaleDateString("pt-BR");
}

interface LeadProductsProps {
  leadId: string;
  starFriendsSlot?: ReactNode;
}

export function LeadProducts({ leadId, starFriendsSlot }: LeadProductsProps) {
  const { data, isLoading } = useLeadProducts(leadId);

  const purchases: Purchase[] = [
    ...(data?.catalogOrders ?? []).map((order) => ({
      key: `catalog-${order.id}`,
      origin: "catalog" as const,
      title: `Pedido #${order.saleNumber}`,
      date: order.paidAt ?? order.createdAt,
      total: order.total,
      statusLabel: CATALOG_STATUS_STYLE[order.status].label,
      statusClassName: CATALOG_STATUS_STYLE[order.status].className,
      items: order.items.map((item) => ({
        name: item.name,
        quantity: item.quantity,
        unitValue: item.unitPrice,
        discount: 0,
        total: item.total,
        imageUrl: item.imageUrl,
      })),
      catalogQuote: {
        orderId: order.id,
        saleNumber: order.saleNumber,
        state: order.quoteState,
        canSend: order.canSendQuote,
        shipping: order.shipping,
        discount: order.discount,
        items: order.items,
      },
    })),
    ...(data?.forge ?? []).map((proposal) => {
      const statusStyle = toForgeStatusStyle(
        proposal.status,
        proposal.contractStatus,
      );
      return {
        key: `forge-${proposal.proposalId}`,
        origin: "forge" as const,
        title: `Proposta #${proposal.number} — ${proposal.title}`,
        date: proposal.purchasedAt,
        total: proposal.total,
        statusLabel: statusStyle.label,
        statusClassName: statusStyle.className,
        items: proposal.items,
      };
    }),
  ].sort((first, second) => second.date.localeCompare(first.date));

  const totals = data?.totals;

  return (
    <div className="flex h-full flex-col gap-4 overflow-y-auto py-4">
      {/* Slot STAR FRIENDS */}
      {starFriendsSlot}

      <div className="grid grid-cols-3 gap-2">
        <SummaryCard
          icon={<ReceiptIcon className="size-4" />}
          label="Compras"
          value={String(totals?.purchasesCount ?? 0)}
        />
        <SummaryCard
          icon={<WalletIcon className="size-4" />}
          label="Receita gerada"
          value={formatCurrency(totals?.totalSpent ?? 0)}
          valueClassName="text-success"
        />
        <SummaryCard
          icon={<CalendarIcon className="size-4" />}
          label="Última compra"
          value={
            totals?.lastPurchaseAt ? formatDate(totals.lastPurchaseAt) : "—"
          }
        />
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center gap-2 py-8 text-sm text-muted-foreground">
          <OrbitaSpinner className="size-4 " /> Carregando…
        </div>
      ) : purchases.length === 0 ? (
        <div className="flex flex-col items-center gap-2 rounded-xl border border-border/40 py-10 text-center text-xs text-muted-foreground">
          <ShoppingBasket className="size-6" />
          Este lead ainda não tem pedidos nem serviços contratados.
        </div>
      ) : (
        <ol className="flex flex-col gap-3 border-l border-border/60 pl-4">
          {purchases.map((purchase) => (
            <PurchaseCard key={purchase.key} purchase={purchase} />
          ))}
        </ol>
      )}

      {data?.proposals && data.proposals.length > 0 && (
        <ProposalsSummary proposals={data.proposals} proposalTotals={data.proposalTotals} />
      )}
    </div>
  );
}

type LeadProductsData = NonNullable<ReturnType<typeof useLeadProducts>["data"]>;

const OUTCOME_STYLE: Record<"APPROVED" | "OPEN" | "LOST", { label: string; className: string }> = {
  APPROVED: { label: "Aprovadas", className: "text-success" },
  OPEN: { label: "Em aberto", className: "text-info" },
  LOST: { label: "Não aprovadas", className: "text-destructive" },
};

/** Propostas do cliente: aprovadas, em aberto e não aprovadas (spec 0162), para o gestor ver o histórico. */
function ProposalsSummary({
  proposals,
  proposalTotals,
}: {
  proposals: LeadProductsData["proposals"];
  proposalTotals: LeadProductsData["proposalTotals"];
}) {
  return (
    <section className="flex flex-col gap-2">
      <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Propostas</p>
      <div className="grid grid-cols-3 gap-2">
        {(["APPROVED", "OPEN", "LOST"] as const).map((outcome) => (
          <div key={outcome} className="rounded-xl border border-border/50 p-3">
            <p className="text-[11px] text-muted-foreground">
              {OUTCOME_STYLE[outcome].label} · {proposalTotals[outcome].count}
            </p>
            <p className={cn("text-sm font-bold tabular-nums", OUTCOME_STYLE[outcome].className)}>
              {formatCurrency(proposalTotals[outcome].value)}
            </p>
          </div>
        ))}
      </div>
      <ul className="flex flex-col divide-y rounded-xl border border-border/50">
        {proposals.map((proposal) => (
          <li key={proposal.proposalId} className="flex items-center justify-between gap-2 px-3 py-2 text-xs">
            <span className="min-w-0 truncate">
              <span className="text-muted-foreground">Nº {proposal.number} · </span>
              {proposal.title}
            </span>
            <span className="flex shrink-0 items-center gap-2">
              <span className="text-muted-foreground">{formatDate(proposal.createdAt)}</span>
              <span className={cn("font-medium", OUTCOME_STYLE[proposal.outcome].className)}>
                {FORGE_PROPOSAL_STATUS_LABEL[proposal.status]}
              </span>
              <span className="tabular-nums font-semibold">{formatCurrency(proposal.total)}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

function SummaryCard({
  icon,
  label,
  value,
  valueClassName,
}: {
  icon: ReactNode;
  label: string;
  value: string;
  valueClassName?: string;
}) {
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-border/50 p-3">
      <span className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        {icon}
        {label}
      </span>
      <span
        className={cn("truncate text-base font-bold tabular-nums", valueClassName)}
      >
        {value}
      </span>
    </div>
  );
}

function PurchaseCard({ purchase }: { purchase: Purchase }) {
  const isCatalog = purchase.origin === "catalog";

  return (
    <li className="relative rounded-xl border border-border/50 p-3">
      <span className="absolute top-4 -left-[21px] size-2.5 rounded-full border-2 border-background bg-primary" />
      <div className="flex items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <Badge
              variant="outline"
              className={cn(
                "gap-1",
                isCatalog
                  ? "text-success border-success/30"
                  : "text-info border-info/30",
              )}
            >
              {isCatalog ? (
                <ShoppingBasket className="size-3" />
              ) : (
                <FileSignature className="size-3" />
              )}
              {isCatalog ? "Catálogo online" : "Comercial"}
            </Badge>
            <Badge variant="outline" className={purchase.statusClassName}>
              {purchase.statusLabel}
            </Badge>
          </div>
          <p className="truncate text-sm font-medium">{purchase.title}</p>
          <p className="text-[11px] text-muted-foreground">
            {formatDate(purchase.date)}
          </p>
          {purchase.catalogQuote?.canSend && (
            <p className="text-[11px] font-medium text-warning">
              {QUOTE_STATE_LABEL[purchase.catalogQuote.state]}
            </p>
          )}
        </div>
        <p className="shrink-0 text-sm font-semibold tabular-nums text-success">
          {formatCurrency(purchase.total)}
        </p>
      </div>

      {purchase.catalogQuote?.canSend && (
        <div className="mt-3 flex justify-end">
          <SendQuoteDialog
            orderId={purchase.catalogQuote.orderId}
            saleNumber={purchase.catalogQuote.saleNumber}
            items={purchase.catalogQuote.items}
            shipping={purchase.catalogQuote.shipping}
            discount={purchase.catalogQuote.discount}
          />
        </div>
      )}

      {purchase.items.length > 0 && (
        <ul className="mt-3 flex flex-col gap-2">
          {purchase.items.map((item, index) => (
            <li
              key={`${purchase.key}-${index}`}
              className="flex items-center gap-3"
            >
              {item.imageUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={item.imageUrl}
                  alt={item.name}
                  className="size-10 shrink-0 rounded-md border border-border/50 object-cover"
                />
              ) : (
                <div className="flex size-10 shrink-0 items-center justify-center rounded-md border border-border/50 bg-muted/30 text-muted-foreground">
                  <ImageIcon className="size-4" />
                </div>
              )}
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium">{item.name}</p>
                <p className="text-[11px] text-muted-foreground tabular-nums">
                  {item.quantity} × {formatCurrency(item.unitValue)}
                  {item.discount > 0 &&
                    ` · desconto ${formatCurrency(item.discount)}`}
                </p>
              </div>
              <p className="shrink-0 text-xs font-medium tabular-nums">
                {formatCurrency(item.total)}
              </p>
            </li>
          ))}
        </ul>
      )}
    </li>
  );
}
