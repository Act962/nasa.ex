"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PlusIcon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useDebouncedValue } from "@/hooks/use-debounced";
import { cn } from "@/lib/utils";
import { useStartClientJourney } from "../../hooks/use-lead-client-panel";
import { clientPanelHref } from "../../lib/client-journey-include";
import { LeadSearchResults } from "./lead-search-results";

// "Colocar cliente" (spec 0193, RF-18): acha o cliente e cria o card com o checklist completo.

const SEARCH_DELAY_MS = 300;

export function AddClientDialog({ boards, isLabelHiddenWhenNarrow = false }: { boards: { id: string; name: string }[]; isLabelHiddenWhenNarrow?: boolean }) {
  const router = useRouter();
  const startJourney = useStartClientJourney();
  const [isOpen, setIsOpen] = useState(false);
  const [chosenBoardId, setChosenBoardId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search, SEARCH_DELAY_MS);
  const boardId = boards.find((board) => board.id === chosenBoardId)?.id ?? boards[0]?.id;
  if (!boardId) return null;

  const start = (leadId: string) =>
    startJourney.mutate(
      { leadId, workspaceId: boardId },
      {
        onSuccess: () => {
          toast.success("Card e checklist criados");
          setIsOpen(false);
          router.push(clientPanelHref(leadId, boardId));
        },
      },
    );

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button type="button" aria-label="Colocar cliente" className={cn("shrink-0", isLabelHiddenWhenNarrow && "max-@2xl:size-9 max-@2xl:p-0")}>
          <PlusIcon />
          <span className={cn(isLabelHiddenWhenNarrow && "max-@2xl:hidden")}>Colocar cliente</span>
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Colocar cliente</DialogTitle>
          <DialogDescription>Ele entra na primeira etapa, já com o checklist completo da jornada.</DialogDescription>
        </DialogHeader>
        {boards.length > 1 && (
          <Select value={boardId} onValueChange={setChosenBoardId}>
            <SelectTrigger className="w-full" aria-label="Jornada">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {boards.map((board) => (
                <SelectItem key={board.id} value={board.id}>
                  {board.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        )}
        <Input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Nome ou telefone do cliente" aria-label="Nome ou telefone do cliente" />
        {debouncedSearch.trim() && (
          <div className="max-h-72 overflow-y-auto rounded-2xl border">
            <LeadSearchResults
              search={debouncedSearch}
              renderLead={(lead, details) => {
                const isInJourney = lead.journeys.some((journey) => journey.workspaceId === boardId);
                return (
                  <button
                    type="button"
                    disabled={isInJourney || startJourney.isPending}
                    onClick={() => start(lead.id)}
                    className="flex w-full items-center justify-between gap-3 px-4 py-2.5 text-left hover:bg-muted disabled:opacity-60"
                  >
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-medium">{lead.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{details}</span>
                    </span>
                    {isInJourney && <span className="shrink-0 text-xs text-muted-foreground">já está</span>}
                  </button>
                );
              }}
            />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
