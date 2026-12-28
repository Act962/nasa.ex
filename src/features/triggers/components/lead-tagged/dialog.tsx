import { Badge } from "@/components/ui/badge";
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
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Field,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { useCanCreateTags } from "@/features/tags/hooks/use-can-create-tags";
import { useCreateTag } from "@/features/tags/hooks/use-tag";
import { useTags } from "@/features/tags/hooks/use-tags";
import { cn } from "@/lib/utils";
import { DEFAULT_UI_COLORS } from "@/utils/whatsapp-utils";
import { zodResolver } from "@hookform/resolvers/zod";
import { Check, PlusIcon, Trash2Icon, X } from "lucide-react";
import { useParams } from "next/navigation";
import { useState } from "react";
import { Controller, useFieldArray, useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

const conditionTypeSchema = z.enum(["CONTAINS_TAG", "NOT_CONTAINS_TAG"]);

const conditionSchema = z.object({
  type: conditionTypeSchema,
  tagIds: z.array(z.string()).min(1, "Selecione ao menos uma tag"),
});

const formSchema = z.object({
  tagIds: z.array(z.string()).min(1, "Selecione ao menos uma tag"),
  conditions: z.array(conditionSchema).max(5, "Máximo de 5 condições"),
});

export type LeadTaggedTriggerFormValues = z.infer<typeof formSchema>;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: LeadTaggedTriggerFormValues) => void;
  defaultValues?: Partial<LeadTaggedTriggerFormValues>;
}

export const LeadTaggedTriggerDialog = ({
  open,
  onOpenChange,
  onSubmit,
  defaultValues,
}: Props) => {
  const { trackingId } = useParams<{ trackingId: string }>();
  const [openPopover, setOpenPopover] = useState(false);

  const form = useForm<LeadTaggedTriggerFormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: {
      tagIds: defaultValues?.tagIds ?? [],
      conditions: defaultValues?.conditions ?? [],
    },
  });

  const { fields, append, remove } = useFieldArray({
    control: form.control,
    name: "conditions",
  });

  // includeArchived: mostra tags arquivadas pra preservar referências em
  // gatilhos pré-existentes. Trigger nunca vai disparar pra tag arquivada
  // (porque ninguém anexa), mas o user vê e pode trocar conscientemente.
  const { tags, isLoadingTags } = useTags({
    trackingId: "ALL",
    includeArchived: true,
  });

  const handleAddCondition = () => {
    if (fields.length >= 5) {
      toast.error("O limite máximo é de 5 condições");
      return;
    }
    append({ type: "CONTAINS_TAG", tagIds: [] });
  };

  const handleSubmit = (values: LeadTaggedTriggerFormValues) => {
    onSubmit(values);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-node-config className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Lead com Tags</DialogTitle>
          <DialogDescription>
            Este gatilho será acionado quando um lead receber uma tag.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={form.handleSubmit(handleSubmit)} className="space-y-6">
          <FieldGroup>
            <Field>
              <FieldLabel>Tags</FieldLabel>
              <Controller
                name="tagIds"
                control={form.control}
                render={({ field }) => (
                  <Popover open={openPopover} onOpenChange={setOpenPopover}>
                    <PopoverTrigger asChild>
                      <Button
                        variant="outline"
                        role="combobox"
                        aria-expanded={openPopover}
                        className="w-full justify-start h-auto min-h-10 py-2"
                      >
                        <div className="flex flex-wrap gap-1">
                          {field.value && field.value.length > 0 ? (
                            <>
                              {field.value.slice(0, 5).map((id) => {
                                const tag = tags.find((t) => t.id === id);
                                return (
                                  <Badge
                                    key={id}
                                    variant="secondary"
                                    className="font-normal"
                                    style={{
                                      backgroundColor: tag?.color || undefined,
                                      color: tag?.color ? "#fff" : undefined,
                                    }}
                                  >
                                    {tag?.name || id}
                                  </Badge>
                                );
                              })}
                              {field.value.length > 5 && (
                                <Badge
                                  variant="outline"
                                  className="font-normal"
                                >
                                  +{field.value.length - 5}
                                </Badge>
                              )}
                            </>
                          ) : (
                            <span className="text-muted-foreground">
                              Selecione as tags...
                            </span>
                          )}
                        </div>
                      </Button>
                    </PopoverTrigger>
                    <PopoverContent className="p-0 " align="start">
                      <Command>
                        <CommandInput placeholder="Pesquisar tag..." />
                        <CommandList onWheel={(e)=>e.stopPropagation()} className="min-h-0 max-h-60 overflow-y-auto scroll-cols-tracking">
                          {isLoadingTags ? (
                            <div className="flex items-center justify-center p-4">
                              <Spinner />
                            </div>
                          ) : (
                            <>
                              <CommandEmpty>
                                Nenhuma tag encontrada.
                              </CommandEmpty>
                              <CommandGroup>
                                {tags.map((tag) => {
                                  const isSelected = field.value?.includes(
                                    tag.id,
                                  );
                                  return (
                                    <CommandItem
                                      key={tag.id}
                                      value={`${tag.id}-${tag.name}`}
                                      onSelect={() => {
                                        const current = field.value || [];
                                        const next = isSelected
                                          ? current.filter(
                                              (id) => id !== tag.id,
                                            )
                                          : [...current, tag.id];
                                        field.onChange(next);
                                      }}
                                    >
                                      <div
                                        className={cn(
                                          "flex h-4 w-4 items-center justify-center rounded-sm border border-primary",
                                          isSelected
                                            ? "bg-primary text-primary-foreground"
                                            : "opacity-50 [&_svg]:invisible",
                                        )}
                                      >
                                        <Check className="h-4 w-4" />
                                      </div>

                                      <span>{tag.name}</span>
                                    </CommandItem>
                                  );
                                })}
                              </CommandGroup>
                            </>
                          )}
                        </CommandList>
                        {trackingId && (
                          <CreateTagInline
                            trackingId={trackingId}
                            onCreated={(tagId) => {
                              const current = field.value || [];
                              if (!current.includes(tagId)) {
                                field.onChange([...current, tagId]);
                              }
                            }}
                          />
                        )}
                      </Command>
                    </PopoverContent>
                  </Popover>
                )}
              />
              <FieldError>{form.formState.errors.tagIds?.message}</FieldError>
            </Field>

            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <FieldLabel className="text-base">Condicionais</FieldLabel>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleAddCondition}
                  disabled={fields.length >= 5}
                >
                  <PlusIcon className="mr-2 h-4 w-4" />
                  Adicionar Condição
                </Button>
              </div>

              {fields.length === 0 && (
                <div className="rounded-lg border border-dashed p-8 text-center">
                  <p className="text-sm text-muted-foreground">
                    Nenhuma condição adicionada. O fluxo executará para todos os
                    leads neste status.
                  </p>
                </div>
              )}

              <div className="space-y-3">
                {fields.map((field, index) => (
                  <div
                    key={field.id}
                    className="flex flex-col gap-3 rounded-lg border p-4 bg-muted/30 relative group"
                  >
                    <div className="flex items-start gap-3">
                      <div className="flex-1 space-y-3">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                          <Controller
                            control={form.control}
                            name={`conditions.${index}.type`}
                            render={({ field: typeField }) => (
                              <Select
                                onValueChange={typeField.onChange}
                                value={typeField.value}
                              >
                                <SelectTrigger className="bg-background">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="CONTAINS_TAG">
                                    Contém a tag
                                  </SelectItem>
                                  <SelectItem value="NOT_CONTAINS_TAG">
                                    Não contém a tag
                                  </SelectItem>
                                </SelectContent>
                              </Select>
                            )}
                          />

                          <div className="col-span-3">
                            <Controller
                              control={form.control}
                              name={`conditions.${index}.tagIds`}
                              render={({ field: tagField }) => (
                                <TagMultiSelect
                                  selectedTagIds={tagField.value}
                                  onChange={tagField.onChange}
                                  tags={tags as any[]}
                                  placeholder="Tags..."
                                  trackingId={trackingId}
                                />
                              )}
                            />
                          </div>
                        </div>
                      </div>

                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="text-destructive hover:text-destructive hover:bg-destructive/10"
                        onClick={() => remove(index)}
                      >
                        <Trash2Icon className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
              {fields.length > 0 && (
                <p className="text-[12px] text-muted-foreground italic">
                  * O fluxo só prosseguirá se TODAS as condições acima forem
                  verdadeiras.
                </p>
              )}
            </div>
          </FieldGroup>

          <DialogFooter>
            <Button type="submit">Salvar Gatilho</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};

interface TagMultiSelectProps {
  selectedTagIds: string[];
  onChange: (ids: string[]) => void;
  tags: any[];
  placeholder?: string;
  trackingId?: string;
}

const TagMultiSelect = ({
  selectedTagIds,
  onChange,
  tags,
  placeholder,
  trackingId,
}: TagMultiSelectProps) => {
  const [open, setOpen] = useState(false);

  const handleToggleTag = (tagId: string) => {
    const newIds = selectedTagIds.includes(tagId)
      ? selectedTagIds.filter((id) => id !== tagId)
      : [...selectedTagIds, tagId];
    onChange(newIds);
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <div
          className={cn(
            "flex flex-wrap gap-1 min-h-10 p-2 border rounded-md cursor-pointer bg-background hover:bg-accent/50 transition-colors",
            open && "ring-1 ring-ring border-primary",
          )}
        >
          {selectedTagIds.length === 0 && (
            <span className="text-sm text-muted-foreground px-1">
              {placeholder || "Selecionar tags..."}
            </span>
          )}
          {selectedTagIds.map((tagId) => {
            const tag = tags.find((t) => t.id === tagId);
            // IDs sem tag correspondente = placeholders agent-mode
            // (`<<TAG_*>>`) ou tags hard-deletadas. Em vez de
            // `return null` (escondia tudo e prendia o ID), renderiza
            // badge especial com X clicável pro user limpar.
            const isPlaceholder = /^<<.+>>$/.test(tagId);
            const isOrphan = !tag;
            return (
              <Badge
                key={tagId}
                className={cn(
                  "text-[11px] h-6 gap-1 pr-1",
                  isPlaceholder &&
                    "bg-warning/15 text-warning border border-warning/40",
                  isOrphan &&
                    !isPlaceholder &&
                    "bg-destructive/15 text-destructive border border-destructive/40",
                )}
                style={
                  tag && !isOrphan
                    ? {
                        backgroundColor: tag.color || "",
                        color: "white",
                      }
                    : undefined
                }
              >
                {tag?.name ?? tagId}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleToggleTag(tagId);
                  }}
                  className="hover:bg-foreground/10 rounded-full p-0.5"
                >
                  <X className="size-3" />
                </button>
              </Badge>
            );
          })}
        </div>
      </PopoverTrigger>
      <PopoverContent className="p-0" align="start">
        <Command>
          <CommandInput placeholder="Buscar tag..." className="h-9" />
          <CommandList onWheel={(e)=>e.stopPropagation()} className="min-h-0 max-h-60 overflow-y-auto scroll-cols-tracking">
            <CommandEmpty>Nenhuma tag encontrada.</CommandEmpty>
            <CommandGroup>
              {tags.map((tag) => (
                <CommandItem
                  key={tag.id}
                  value={`${tag.name}-${tag.id}`}
                  onSelect={() => handleToggleTag(tag.id)}
                  className="text-sm"
                >
                  <div
                    className={cn(
                      "mr-2 flex size-4 items-center justify-center rounded-sm border border-primary",
                      selectedTagIds.includes(tag.id)
                        ? "bg-primary text-primary-foreground"
                        : "opacity-50 [&_svg]:invisible",
                    )}
                  >
                    <Check className={cn("h-3 w-3")} />
                  </div>
                  <div
                    className="w-2.5 h-2.5 rounded-full mr-2"
                    style={{ backgroundColor: tag.color }}
                  />
                  <span>{tag.name}</span>
                </CommandItem>
              ))}
            </CommandGroup>
          </CommandList>
          {trackingId && (
            <CreateTagInline
              trackingId={trackingId}
              onCreated={(tagId) => {
                if (!selectedTagIds.includes(tagId)) {
                  onChange([...selectedTagIds, tagId]);
                }
              }}
            />
          )}
        </Command>
      </PopoverContent>
    </Popover>
  );
};

interface CreateTagInlineProps {
  trackingId: string;
  onCreated: (tagId: string) => void;
}

const CreateTagInline = ({ trackingId, onCreated }: CreateTagInlineProps) => {
  const [isOpen, setIsOpen] = useState(false);
  const [name, setName] = useState("");
  const [color, setColor] = useState(DEFAULT_UI_COLORS[0]);
  const createTag = useCreateTag();
  const canCreateTags = useCanCreateTags();

  const handleCreate = () => {
    const trimmed = name.trim();
    if (!trimmed) return;
    createTag.mutate(
      { name: trimmed, trackingId, color },
      {
        onSuccess: (data) => {
          onCreated(data.tagId);
          setName("");
          setColor(DEFAULT_UI_COLORS[0]);
          setIsOpen(false);
        },
      },
    );
  };

  if (!canCreateTags) return null;

  if (!isOpen) {
    return (
      <div className="border-t p-1">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="w-full justify-start font-normal"
          onClick={() => setIsOpen(true)}
        >
          <PlusIcon className="mr-2 h-4 w-4" />
          Criar nova tag
        </Button>
      </div>
    );
  }

  return (
    <div className="border-t p-2 space-y-2">
      <div className="flex items-center gap-2">
        <Popover>
          <PopoverTrigger asChild>
            <button
              type="button"
              className="size-7 shrink-0 rounded-full border cursor-pointer"
              style={{ backgroundColor: color }}
              aria-label="Selecionar cor"
            />
          </PopoverTrigger>
          <PopoverContent className="w-auto p-2" align="start">
            <div className="flex flex-wrap gap-1.5 max-w-[200px]">
              {DEFAULT_UI_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  className={cn(
                    "size-5 rounded-full cursor-pointer hover:scale-110 transition-transform",
                    color === c && "ring-1 ring-offset-1 ring-primary",
                  )}
                  style={{ backgroundColor: c }}
                  onClick={() => setColor(c)}
                />
              ))}
            </div>
          </PopoverContent>
        </Popover>
        <Input
          autoFocus
          value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              handleCreate();
            }
            if (e.key === "Escape") {
              e.preventDefault();
              setIsOpen(false);
            }
          }}
          placeholder="Nome da tag"
          className="h-8"
        />
      </div>
      <div className="flex items-center justify-end gap-1">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => setIsOpen(false)}
        >
          Cancelar
        </Button>
        <Button
          type="button"
          size="sm"
          onClick={handleCreate}
          disabled={!name.trim() || createTag.isPending}
        >
          {createTag.isPending ? <Spinner /> : "Criar"}
        </Button>
      </div>
    </div>
  );
};
