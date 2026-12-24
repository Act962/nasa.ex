"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useCreateJourneyBoard, useNewJourneyOptions, useSetJourneyBoardFlag } from "../../hooks/use-client-journey-config";
import { journeyConfigHref } from "../../lib/client-journey-include";

// Nova jornada: em branco, cópia de outra ou um quadro que já existe no Workspace (spec 0193, RF-16).

const BLANK_VALUE = "blank";
const COPY_PREFIX = "copy:";
const EXISTING_PREFIX = "existing:";

export function NewBoardDialog() {
  const router = useRouter();
  const createBoard = useCreateJourneyBoard();
  const setBoardFlag = useSetJourneyBoardFlag();
  const [isOpen, setIsOpen] = useState(false);
  const { journeys, otherWorkspaces } = useNewJourneyOptions(isOpen);
  const [name, setName] = useState("");
  const [source, setSource] = useState(BLANK_VALUE);
  const isExisting = source.startsWith(EXISTING_PREFIX);
  const isPending = createBoard.isPending || setBoardFlag.isPending;

  const finish = ({ workspaceId }: { workspaceId: string }) => {
    setIsOpen(false);
    setName("");
    setSource(BLANK_VALUE);
    router.push(journeyConfigHref(workspaceId));
  };
  const submit = () => {
    if (isExisting) {
      setBoardFlag.mutate({ workspaceId: source.slice(EXISTING_PREFIX.length), isClientJourney: true }, { onSuccess: finish });
      return;
    }
    createBoard.mutate(
      { name: name.trim(), copyFromId: source.startsWith(COPY_PREFIX) ? source.slice(COPY_PREFIX.length) : null },
      { onSuccess: finish },
    );
  };

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <Button type="button" size="sm" variant="ghost" className="-mr-2 text-muted-foreground">
          <PlusIcon />
          Nova jornada
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Nova jornada</DialogTitle>
          <DialogDescription>Um fluxo próprio, com etapas, checklist e mensagens.</DialogDescription>
        </DialogHeader>
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label>Começar com</Label>
            <Select value={source} onValueChange={setSource}>
              <SelectTrigger className="w-full" aria-label="Começar com">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={BLANK_VALUE}>Em branco, com três etapas</SelectItem>
                {journeys.length > 0 && (
                  <SelectGroup>
                    <SelectLabel>Copiar uma jornada</SelectLabel>
                    {journeys.map((board) => (
                      <SelectItem key={board.id} value={`${COPY_PREFIX}${board.id}`}>
                        Cópia de {board.name}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                )}
                {otherWorkspaces.length > 0 && (
                  <SelectGroup>
                    <SelectLabel>Usar um quadro do Workspace</SelectLabel>
                    {otherWorkspaces.map((workspace) => (
                      <SelectItem key={workspace.id} value={`${EXISTING_PREFIX}${workspace.id}`}>
                        {workspace.name}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                )}
              </SelectContent>
            </Select>
          </div>
          {!isExisting && (
            <div className="space-y-1.5">
              <Label htmlFor="new-journey-name">Nome</Label>
              <Input id="new-journey-name" value={name} onChange={(event) => setName(event.target.value)} maxLength={80} placeholder="Ex.: Pós-venda" />
            </div>
          )}
        </div>
        <DialogFooter>
          <Button type="button" disabled={isPending || (!isExisting && !name.trim())} onClick={submit}>
            {isExisting ? "Usar este quadro" : "Criar jornada"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
