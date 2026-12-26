"use client";

import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useTags } from "@/features/tags/hooks/use-tags";
import { useTagGroups } from "@/features/tags/hooks/use-tag-groups";
import { TagSheet } from "@/features/tags/components/tag-sheet";
import { useCanCreateTags } from "@/features/tags/hooks/use-can-create-tags";
import { orpc } from "@/lib/orpc";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Plus, SettingsIcon, TagsIcon, XIcon } from "lucide-react";
import { useParams } from "next/navigation";
import { useQueryState } from "nuqs";
import { useMemo, useState } from "react";

export function TagsFilter() {
  const params = useParams<{ trackingId?: string }>();
  const [open, setOpen] = useState(false);
  const queryClient = useQueryClient();
  const canCreateTags = useCanCreateTags();
  const { tags, isLoadingTags } = useTags({ trackingId: "ALL" });
  const { data: groupsData } = useTagGroups();
  const [search, setSearch] = useState("");

  // Agrupa tags por TagGroup pra mostrar headings "Grupo X" no popover —
  // mesma estrutura do TagSheet. Tags sem grupo caem em "Sem categoria"
  // por último. Grupos vazios são omitidos pra evitar headings com 0 items.
  const groupedTags = useMemo(() => {
    const groups = groupsData?.groups ?? [];
    const byGroupId = new Map<
      string | null,
      { id: string | null; name: string; color: string; tags: typeof tags }
    >();
    for (const g of groups) {
      byGroupId.set(g.id, { id: g.id, name: g.name, color: g.color, tags: [] });
    }
    byGroupId.set(null, {
      id: null,
      name: "Sem categoria",
      color: "#888",
      tags: [],
    });
    for (const tag of tags) {
      const key = tag.tagGroupId ?? null;
      const entry = byGroupId.get(key) ?? byGroupId.get(null)!;
      entry.tags.push(tag);
    }
    return Array.from(byGroupId.values()).filter((g) => g.tags.length > 0);
  }, [groupsData, tags]);

  const createTagMutation = useMutation(
    orpc.tags.createTag.mutationOptions({
      onSuccess: (data) => {
        setSearch("");
        queryClient.invalidateQueries({
          queryKey: orpc.tags.listTags.queryKey({
            input: {
              query: {
                trackingId: data.trackingId ?? "ALL",
              },
            },
          }),
        });
      },
    }),
  );

  const onCreateTag = (name: string) => {
    if (!params.trackingId) return;
    createTagMutation.mutate({
      name,
      trackingId: params.trackingId,
    });
  };

  const [tagFilter, setTagFilter] = useQueryState("tags");

  // Converte a string da URL em array
  const selectedTags = tagFilter ? tagFilter.split(",") : [];

  const handleTagFilter = (tagName: string) => {
    const isSelected = selectedTags.includes(tagName);

    if (isSelected) {
      // Remove a tag
      const newTags = selectedTags.filter((t) => t !== tagName);
      setTagFilter(newTags.length > 0 ? newTags.join(",") : null);
    } else {
      // Adiciona a tag
      const newTags = [...selectedTags, tagName];
      setTagFilter(newTags.join(","));
    }
  };

  const clearAllFilters = () => {
    setTagFilter(null);
  };

  const selectedCount = selectedTags.length;

  return (
    <>
      <Popover>
        <PopoverTrigger asChild>
          <Button
            variant={selectedCount > 0 ? "default" : "outline"}
            className="justify-start"
            size="sm"
          >
            <TagsIcon className="size-4" />
            Tags
            {selectedCount > 0 && (
              <span className="text-xs font-medium">{selectedCount}</span>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent
          align="start"
          className="p-0 w-64 bg-popover border shadow-lg z-50"
        >
          <Command>
            <CommandInput
              value={search}
              onValueChange={setSearch}
              placeholder="Buscar tags..."
            />

            <CommandList>
              <CommandEmpty>
                {isLoadingTags ? (
                  "Carregando tags..."
                ) : (
                  <div className="flex flex-col items-center justify-center gap-2">
                    {!search || !canCreateTags ? (
                      "Nenhuma tag encontrada."
                    ) : (
                      <div
                        role="button"
                        onClick={() => onCreateTag(search)}
                        className="flex items-center gap-2"
                      >
                        <Plus className="size-4" />
                        Criar tag "{search}"
                      </div>
                    )}
                  </div>
                )}
              </CommandEmpty>
              {groupedTags.map((group) => (
                <CommandGroup key={group.id ?? "none"} heading={group.name}>
                  {group.tags.map((tag) => {
                    const isSelected = selectedTags.includes(tag.slug);

                    return (
                      <CommandItem
                        key={tag.id}
                        value={`${tag.name}-${tag.id}`}
                        className="cursor-pointer"
                        onSelect={() => handleTagFilter(tag.slug)}
                      >
                        <Checkbox checked={isSelected} />
                        <div
                          className="size-2 rounded-full shrink-0"
                          style={{ backgroundColor: tag.color }}
                        />
                        {tag.name}
                      </CommandItem>
                    );
                  })}
                </CommandGroup>
              ))}
            </CommandList>
            <CommandSeparator />
            <div className="p-2 flex justify-end items-center gap-2">
              {selectedCount > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="flex-1"
                  onClick={clearAllFilters}
                >
                  <XIcon className="size-3" />
                  Limpar
                </Button>
              )}
              <Button
                size="icon-sm"
                variant="ghost"
                onClick={() => setOpen(true)}
              >
                <SettingsIcon className="size-4" />
                <span className="sr-only">Configurações</span>
              </Button>
            </div>
          </Command>
        </PopoverContent>
      </Popover>
      <TagSheet
        trackingId={params.trackingId}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  );
}
