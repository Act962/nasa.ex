import Link from "next/link";
import { ChevronRightIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ClientJourneyRow } from "../../server/client-journey-overview";
import { describeAddedAt, describeDueDate } from "../../lib/client-journey-due";
import { clientPanelHref } from "../../lib/client-journey-include";

// Um cliente numa jornada: quem é, o que falta agora e quanto já andou (spec 0193, RF-21).

export function JourneyClientRow({
  row,
  isBoardNameVisible = false,
  isAddedAtVisible = false,
}: {
  row: ClientJourneyRow;
  isBoardNameVisible?: boolean;
  isAddedAtVisible?: boolean;
}) {
  const progress = row.total > 0 ? Math.round((row.done / row.total) * 100) : 0;
  return (
    <li className="border-t first:border-t-0">
      <Link
        href={clientPanelHref(row.leadId, row.workspaceId)}
        className="grid grid-cols-[minmax(0,1fr)_4.5rem] items-center gap-x-4 gap-y-1 px-4 py-3 transition-colors hover:bg-muted active:bg-muted @2xl:grid-cols-[minmax(0,1.3fr)_minmax(0,1.6fr)_8rem_1.25rem] @2xl:px-5"
      >
        <div className="min-w-0">
          <p className="flex items-baseline gap-2">
            <span className="truncate font-medium">{row.name}</span>
            {isAddedAtVisible && <span className="shrink-0 text-xs text-muted-foreground">{describeAddedAt(row.addedAt)}</span>}
          </p>
          <p className="truncate text-[13px] text-muted-foreground">
            {isBoardNameVisible && `${row.boardName} · `}
            {row.stageName ?? "Sem etapa"}
          </p>
        </div>
        <div className="min-w-0 text-[13px] max-@2xl:order-last max-@2xl:col-span-2">
          {row.nextItem ? (
            <>
              <p className="truncate">{row.nextItem.title}</p>
              <p className={cn("truncate text-muted-foreground", row.isOverdue && "font-medium text-destructive")}>
                {row.nextItem.finishDate ? describeDueDate(row.nextItem.finishDate, row.isOverdue) : "sem prazo"}
              </p>
            </>
          ) : (
            <p className="text-muted-foreground">Nada pendente</p>
          )}
        </div>
        <div>
          <p className="text-[13px] text-muted-foreground tabular-nums">
            {row.done} de {row.total}
          </p>
          <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-border">
            <div className="h-full rounded-full bg-success" style={{ width: `${progress}%` }} />
          </div>
        </div>
        <ChevronRightIcon className="size-4 text-muted-foreground max-@2xl:hidden" />
      </Link>
    </li>
  );
}
