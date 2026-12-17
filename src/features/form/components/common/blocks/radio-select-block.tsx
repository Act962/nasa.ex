import {
  FormBlockInstance,
  FormBlockType,
  FormCategoryType,
  HandleBlurFunc,
  ObjectBlockType,
} from "@/features/form/types";
import { ChevronDown, CircleIcon, TagIcon, X } from "lucide-react";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Checkbox } from "@/components/ui/checkbox";
import { useBuilderStore } from "@/features/form/context/builder-form-provider";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useState } from "react";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { v4 as uuidv4 } from "uuid";
import { FormSettings } from "@/generated/prisma/client";
import type { FormSettingsTyped } from "@/features/form/types";
import { getContrastColor } from "@/utils/get-contrast-color";
import { TagDropdown } from "./dropdown-select-tag";
import { usePrefillValue } from "@/features/form/context/form-prefill-context";
import { OptionTasksPanel } from "@/features/form/components/common/action-checklist/block-tasks-panels";

const blockCategory: FormCategoryType = "Field";
const blockType: FormBlockType = "RadioSelect";

type attributesType = {
  label: string;
  options: { value: string; tagId?: string | null }[];
  required: boolean;
  /**
   * Quando true, o bloco renderiza checkboxes (múltipla escolha) em vez
   * de radios. Valor serializado: CSV das opções marcadas; meta.tagIds
   * vira array.
   */
  allowMultiple: boolean;
};

type propertiesValidateSchemaType = z.input<typeof propertiesValidateSchema>;

const propertiesValidateSchema = z.object({
  label: z.string().trim().max(255).optional(),
  required: z.boolean().default(false),
  allowMultiple: z.boolean().default(false).optional(),
  options: z.array(
    z.object({ value: z.string().min(1), tagId: z.string().nullable() }),
  ),
});

export const RadioSelectBlock: ObjectBlockType = {
  blockCategory,
  blockType,

  createInstance: (id: string) => ({
    id,
    blockType,
    attributes: {
      label: "Selecione uma opção",
      options: [
        { value: "Opção 1", tagId: null },
        { value: "Opção 2", tagId: null },
      ],
      required: false,
      allowMultiple: false,
    },
  }),

  blockBtnElement: {
    icon: CircleIcon,
    label: "Escolha única",
  },

  canvasComponent: RadioSelectCanvasComponent,
  formComponent: RadioSelectFormComponent,
  propertiesComponent: RadioSelectPropertiesComponent,
};

type NewInstance = FormBlockInstance & {
  attributes: attributesType;
};
//Preview Component
function RadioSelectCanvasComponent({
  blockInstance,
  settings,
}: {
  blockInstance: FormBlockInstance;
  settings?: FormSettings | FormSettingsTyped | null;
}) {
  const block = blockInstance as NewInstance;

  const { label, options, required, allowMultiple } = block.attributes;

  const textColor = getContrastColor(settings?.backgroundColor || "");

  return (
    <div className="flex flex-col gap-3 w-full">
      {label?.trim() && (
        <Label
          className="text-base font-normal! mb-2 whitespace-normal break-words leading-snug"
          style={{ color: textColor }}
        >
          {label}
          {required && <span className="text-destructive"> *</span>}
        </Label>
      )}

      {allowMultiple ? (
        <div className="space-y-3 pointer-events-none">
          {options?.map((option: OptionType, index: number) => (
            <div key={index} className="flex items-center space-x-2">
              <Checkbox
                disabled
                id={`pv-${option.value}`}
                style={{ borderColor: settings?.primaryColor }}
              />
              <Label
                htmlFor={`pv-${option.value}`}
                className="font-normal!"
                style={{ color: textColor }}
              >
                {option.value}
              </Label>
            </div>
          ))}
        </div>
      ) : (
        <RadioGroup
          disabled={true}
          className="space-y-3 disabled:cursor-default pointer-events-none cursor-default"
        >
          {options?.map((option: OptionType, index: number) => (
            <div key={index} className="flex items-center space-x-2">
              <RadioGroupItem
                disabled
                value={option.value}
                id={option.value}
                style={{ borderColor: settings?.primaryColor }}
              />
              <Label
                htmlFor={option.value}
                className="font-normal!"
                style={{ color: textColor }}
              >
                {option.value}
              </Label>
            </div>
          ))}
        </RadioGroup>
      )}
    </div>
  );
}
//Form Component
type OptionType = {
  value: string;
  meta?: {
    tagId?: string | null;
  };
};
function RadioSelectFormComponent({
  blockInstance,
  handleBlur,
  isError: isSubmitError,
  errorMessage,
  settings,
}: {
  blockInstance: FormBlockInstance;
  handleBlur?: HandleBlurFunc;
  isError?: boolean;
  errorMessage?: string;
  settings?: FormSettings | FormSettingsTyped | null;
}) {
  const block = blockInstance as NewInstance;
  const { label, options, required, allowMultiple } = block.attributes;

  const textColor = getContrastColor(settings?.backgroundColor || "");

  // Prefill (modo edição): se a resposta tem valor salvo, preenche o estado
  // inicial e propaga via handleBlur no mount pra que o salvamento subsequente
  // não sobrescreva com vazio mesmo se o user não tocar no campo.
  //
  // Múltipla escolha: o valor é salvo como CSV ("Opção 1, Opção 3"). Aqui
  // reconstruímos a lista de selected[] e fazemos cross-check com options
  // pra ignorar opções que foram removidas no builder depois do save.
  const prefill = usePrefillValue(block.id);
  const initialOption = prefill
    ? options.find((o) => o.value === prefill)
    : undefined;
  const initialSelected = (() => {
    if (!prefill || !allowMultiple) return [] as string[];
    const optionValues = new Set(options.map((o) => o.value));
    return prefill
      .split(",")
      .map((s) => s.trim())
      .filter((v) => v && optionValues.has(v));
  })();
  const [value, setValue] = useState<{
    value: string;
    meta: Record<string, unknown>;
  }>(() => {
    if (allowMultiple && initialSelected.length > 0) {
      const tagIds = initialSelected
        .map((v) => options.find((o) => o.value === v)?.tagId)
        .filter((t): t is string => !!t);
      return {
        value: initialSelected.join(", "),
        meta: { tagIds, selected: initialSelected },
      };
    }
    return {
      value: prefill ?? "",
      meta: { tagId: initialOption?.tagId || null },
    };
  });
  // Pra múltipla escolha mantemos lista das opções marcadas.
  const [selected, setSelected] = useState<string[]>(initialSelected);
  const [isError, setIsError] = useState(false);
  useEffect(() => {
    if (!handleBlur) return;
    // Re-propaga o valor inicial pra que o `formVals` do submit-component
    // tenha o estado já preenchido — sem isso, sair sem tocar no campo
    // salvava vazio mesmo com prefill carregado.
    if (allowMultiple && initialSelected.length > 0) {
      const tagIds = initialSelected
        .map((v) => options.find((o) => o.value === v)?.tagId)
        .filter((t): t is string => !!t);
      handleBlur(block.id, {
        value: initialSelected.join(", "),
        meta: { tagIds, selected: initialSelected },
      });
    } else if (prefill) {
      handleBlur(block.id, {
        value: prefill,
        meta: { tagId: initialOption?.tagId || null },
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const validateField = (val: string) => {
    if (required) {
      return val.trim().length > 0;
    }
    return true; // If not required, always valid.
  };

  function commitMulti(next: string[]) {
    setSelected(next);
    const csv = next.join(", ");
    const tagIds = next
      .map((v) => options.find((o) => o.value === v)?.tagId)
      .filter((t): t is string => !!t);
    setValue({ value: csv, meta: { tagIds } });
    const isValid = !required || next.length > 0;
    setIsError(!isValid);
    handleBlur?.(block.id, { value: csv, meta: { tagIds, selected: next } });
  }

  return (
    <div className="flex flex-col gap-3 w-full">
      {label?.trim() && (
        <Label
          className={`text-base font-normal! mb-2 whitespace-normal break-words leading-snug ${isError || isSubmitError ? "text-destructive" : ""}`}
          style={{ color: textColor }}
        >
          {label}
          {required && <span className="text-destructive"> *</span>}
          {allowMultiple && (
            <span className="ml-2 text-[10px] uppercase tracking-wider text-muted-foreground">
              (múltipla escolha)
            </span>
          )}
        </Label>
      )}

      {allowMultiple ? (
        <div className="space-y-3">
          {options?.map((option: OptionType, index: number) => {
            const uniqueId = `option-multi-${index}-${block.id}`;
            const checked = selected.includes(option.value);
            return (
              <div key={index} className="flex items-center space-x-2">
                <Checkbox
                  id={uniqueId}
                  checked={checked}
                  onCheckedChange={(v) => {
                    const next = v
                      ? [...selected, option.value]
                      : selected.filter((s) => s !== option.value);
                    commitMulti(next);
                  }}
                  className={`cursor-pointer ${
                    isError || isSubmitError ? "border-destructive" : ""
                  }`}
                  style={{
                    borderColor: settings?.primaryColor || undefined,
                  }}
                />
                <Label
                  htmlFor={uniqueId}
                  className="font-normal! cursor-pointer"
                  style={{ color: textColor || undefined }}
                >
                  {option.value}
                </Label>
              </div>
            );
          })}
        </div>
      ) : (
        <RadioGroup
          value={value.value}
          className="space-y-3"
          onValueChange={(v) => {
            const option = options.find((o) => o.value === v);
            setValue({ value: v, meta: { tagId: option?.tagId || null } });
            const isValid = validateField(v);
            setIsError(!isValid);
            handleBlur?.(block.id, {
              value: v,
              meta: { tagId: option?.tagId || null },
            });
          }}
        >
          {options?.map((option: OptionType, index: number) => {
            const uniqueId = `option-${uuidv4()}`;
            return (
              <div key={index} className="flex items-center space-x-2">
                <RadioGroupItem
                  value={option.value}
                  id={uniqueId}
                  className={`cursor-pointer ${
                    isError || isSubmitError ? "border-destructive" : ""
                  }`}
                  style={{
                    borderColor: settings?.primaryColor || undefined,
                    color: textColor || undefined,
                  }}
                />
                <Label
                  htmlFor={uniqueId}
                  className="font-normal! cursor-pointer"
                  style={{ color: textColor || undefined }}
                >
                  {option.value}
                </Label>
              </div>
            );
          })}
        </RadioGroup>
      )}

      {isError ? (
        <p className="text-destructive text-[0.8rem] break-words whitespace-normal">
          {required
            ? allowMultiple
              ? "Selecione ao menos uma opção"
              : "Este campo é obrigatório"
            : ""}
        </p>
      ) : (
        errorMessage && (
          <p className="text-destructive text-[0.8rem] break-words whitespace-normal">{errorMessage}</p>
        )
      )}
    </div>
  );
}
//Settings Properties Component
function RadioSelectPropertiesComponent({
  positionIndex,
  parentId,
  blockInstance,
}: {
  positionIndex?: number;
  parentId?: string;
  blockInstance: FormBlockInstance;
}) {
  const block = blockInstance as NewInstance;
  const { updateChildBlock } = useBuilderStore();

  // Define form schema and validation
  const form = useForm<propertiesValidateSchemaType>({
    resolver: zodResolver(propertiesValidateSchema),
    mode: "onBlur",
    defaultValues: {
      label: block.attributes.label,
      required: block.attributes.required,
      allowMultiple: block.attributes.allowMultiple ?? false,
      options: block.attributes.options.map((option) => ({
        value: option.value,
        tagId: option.tagId,
      })),
    },
  });

  // Reset form values when block attributes change
  useEffect(() => {
    form.reset({
      label: block.attributes.label,
      required: block.attributes.required,
      allowMultiple: block.attributes.allowMultiple ?? false,
      options: block.attributes.options || [],
    });
  }, [block.attributes, form]);

  function setChanges(values: propertiesValidateSchemaType) {
    if (!parentId) return null;

    //Update ChildBlock
    updateChildBlock(parentId, block.id, {
      ...block,
      attributes: {
        ...block.attributes,
        ...values,
      },
    });
  }

  const handleTagSelect = (tag: string | null, index: number) => {
    const updatedOptions = form.getValues().options.map((option, i) => {
      if (i === index) {
        return {
          ...option,
          tagId: tag,
        };
      }
      return option;
    });

    form.setValue("options", updatedOptions);

    setChanges({
      ...form.getValues(),
      options: updatedOptions,
    });
  };

  return (
    <div className="w-full pb-4">
      <div className="w-full flex items-center justify-between gap-1 bg-foreground/10 rounded-md h-auto p-1 px-2 mb-[10px]">
        <span className="text-sm font-medium text-muted-foreground tracking-wider">
          Radio {positionIndex}
        </span>
        <ChevronDown className="w-4 h-4" />
      </div>

      <Form {...form}>
        <form
          onSubmit={(e) => e.preventDefault()}
          className="w-full space-y-3 px-4"
        >
          {/* Label Field */}
          <FormField
            control={form.control}
            name="label"
            render={({ field }) => (
              <FormItem className="text-end">
                <div className="flex items-baseline justify-between w-full gap-2">
                  <FormLabel className="text-[13px] font-normal">
                    Label
                  </FormLabel>
                  <div className="w-full max-w-[187px]">
                    <Input
                      {...field}
                      onChange={(e) => {
                        field.onChange(e);
                        setChanges({
                          ...form.getValues(),
                          label: e.target.value,
                        });
                      }}
                      // onKeyDown={(event) => {
                      //   if(event.key === "Enter") event.currentTarget
                      // }}
                    />
                  </div>
                </div>
              </FormItem>
            )}
          />

          {/* Options Field */}
          <FormField
            control={form.control}
            name="options"
            render={({ field }) => (
              <FormItem className="text-end">
                <div className="flex items-baseline justify-between w-full gap-2">
                  <FormLabel className="text-[13px] font-normal">
                    Opções
                  </FormLabel>
                  <div className="flex flex-col gap-1">
                    {field?.value?.map(
                      (
                        option: { value: string; tagId: string | null },
                        index: number,
                      ) => (
                        <div
                          key={index}
                          className="relative flex items-center justify-between gap-2"
                        >
                          <TagDropdown
                            tagId={option.tagId}
                            onSelect={(tag) => handleTagSelect(tag, index)}
                          >
                            <TagIcon className="text-muted-foreground size-4" />
                          </TagDropdown>
                          <Input
                            value={option.value}
                            onChange={(e) => {
                              const updatedOptions = [...(field.value || [])];
                              updatedOptions[index].value = e.target.value;
                              field.onChange(updatedOptions);
                              setChanges({
                                ...form.getValues(),
                                options: updatedOptions,
                              });
                            }}
                            className="max-w-[187px]"
                          />

                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            className="p-0 absolute -right-1 -top-1 bg-foreground rounded-full w-4 h-4"
                            onClick={() => {
                              const updatedOptions = field.value?.filter(
                                (_, i) => i !== index,
                              );
                              field.onChange(updatedOptions);
                              setChanges({
                                ...form.getValues(),
                                options: updatedOptions,
                              });
                            }}
                          >
                            <X className="w-2.5 h-2.5 text-background" />
                          </Button>
                        </div>
                      ),
                    )}

                    <FormMessage />

                    <Button
                      type="button"
                      variant="outline"
                      className="mt-2"
                      size="sm"
                      onClick={() => {
                        const currentOptions = field?.value || [];
                        const newOption = `Opção ${currentOptions.length + 1}`;
                        const updatedOptions = [
                          ...currentOptions,
                          { value: newOption, tagId: null },
                        ];
                        field.onChange(updatedOptions);
                        setChanges({
                          ...form.getValues(),
                          options: updatedOptions,
                        });
                      }}
                    >
                      Adicionar opção
                    </Button>
                  </div>
                </div>
              </FormItem>
            )}
          />

          {/* Múltipla escolha (transforma radios em checkboxes) */}
          <FormField
            control={form.control}
            name="allowMultiple"
            render={({ field }) => (
              <FormItem className="text-end">
                <div className="flex items-baseline justify-between w-full gap-2">
                  <FormLabel className="text-[13px] font-normal">
                    Múltipla escolha
                  </FormLabel>
                  <FormControl>
                    <Switch
                      checked={!!field.value}
                      onCheckedChange={(value) => {
                        field.onChange(value);
                        setChanges({
                          ...form.getValues(),
                          allowMultiple: value,
                        });
                      }}
                    />
                  </FormControl>
                </div>
              </FormItem>
            )}
          />

          {/* Required Field */}
          <FormField
            control={form.control}
            name="required"
            render={({ field }) => (
              <FormItem className="text-end">
                <div className="flex items-baseline justify-between w-full gap-2">
                  <FormLabel className="text-[13px] font-normal">
                    Obrigatorio
                  </FormLabel>
                  <FormControl>
                    <Switch
                      checked={field.value}
                      onCheckedChange={(value) => {
                        field.onChange(value);
                        setChanges({
                          ...form.getValues(),
                          required: value,
                        });
                      }}
                    />
                  </FormControl>
                </div>
                <FormMessage />
              </FormItem>
            )}
          />
        </form>
      </Form>
      <OptionTasksPanel blockInstance={blockInstance} />
    </div>
  );
}
