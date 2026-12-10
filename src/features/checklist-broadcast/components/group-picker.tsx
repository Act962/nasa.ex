"use client";

import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { CheckIcon, ChevronsUpDownIcon, UsersIcon } from "lucide-react";
import { useState } from "react";
import { useChecklistGroups } from "../hooks/use-checklist-broadcast";

export interface SelectedGroup {
  jid: string;
  name: string;
}

interface GroupPickerProps {
  instanceId: string | null;
  value: SelectedGroup | null;
  onChange: (group: SelectedGroup) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

export function GroupPicker({
  instanceId,
  value,
  onChange,
  placeholder = "Escolher grupo do WhatsApp",
  disabled,
  className,
}: GroupPickerProps) {
  const [isOpen, setIsOpen] = useState(false);
  const {
    data: groups = [],
    isLoading,
    isError,
    error,
  } = useChecklistGroups({
    instanceId,
    enabled: isOpen,
  });

  const isDisabled = disabled || !instanceId;

  return (
    <Popover open={isOpen} onOpenChange={setIsOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          role="combobox"
          aria-expanded={isOpen}
          disabled={isDisabled}
          className={cn("w-full justify-between font-normal", className)}
        >
          <span className="flex min-w-0 items-center gap-2">
            <UsersIcon className="size-4 shrink-0 text-muted-foreground" />
            <span className={cn("truncate", !value && "text-muted-foreground")}>
              {value?.name ??
                (instanceId ? placeholder : "Escolha o número primeiro")}
            </span>
          </span>
          <ChevronsUpDownIcon className="size-4 shrink-0 opacity-50" />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        className="w-(--radix-popover-trigger-width) min-w-72 p-0"
        align="start"
      >
        <Command>
          <CommandInput placeholder="Buscar grupo…" />
          <CommandList>
            {isLoading && (
              <div className="flex items-center justify-center gap-2 py-6 text-sm text-muted-foreground">
                <Spinner /> Carregando grupos…
              </div>
            )}
            {isError && (
              <div className="px-3 py-6 text-center text-sm text-destructive">
                {error instanceof Error
                  ? error.message
                  : "Não foi possível carregar os grupos"}
              </div>
            )}
            {!isLoading && !isError && (
              <>
                <CommandEmpty>
                  Nenhum grupo encontrado neste número.
                </CommandEmpty>
                <CommandGroup>
                  {groups.map((group) => (
                    <CommandItem
                      key={group.jid}
                      value={`${group.name} ${group.jid}`}
                      onSelect={() => {
                        onChange({ jid: group.jid, name: group.name });
                        setIsOpen(false);
                      }}
                    >
                      <CheckIcon
                        className={cn(
                          "size-4",
                          value?.jid === group.jid
                            ? "opacity-100"
                            : "opacity-0",
                        )}
                      />
                      <span className="truncate">{group.name}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              </>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
