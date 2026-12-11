import { useEffect, useState } from "react";
import { ChevronDown, ChevronsUpDown, X } from "lucide-react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import {
  FormBlockInstance,
  FormBlockType,
  FormCategoryType,
  HandleBlurFunc,
  ObjectBlockType,
} from "@/features/form/types";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { useBuilderStore } from "@/features/form/context/builder-form-provider";
import { usePrefillValue } from "@/features/form/context/form-prefill-context";
import { OptionTasksPanel } from "@/features/form/components/common/action-checklist/block-tasks-panels";

const blockCategory: FormCategoryType = "Field";
const blockType: FormBlockType = "Dropdown";

type Option = { id: string; label: string };
type AttributesType = {
  label: string;
  helperText: string;
  placeholder: string;
  required: boolean;
  options: Option[];
};

const propertiesValidateSchema = z.object({
  label: z.string().trim().max(255).optional(),
  helperText: z.string().trim().max(255).optional(),
  placeholder: z.string().trim().max(255).optional(),
  required: z.boolean().default(false).optional(),
});
type PropertiesType = z.input<typeof propertiesValidateSchema>;

export const DropdownBlock: ObjectBlockType = {
  blockType,
  blockCategory,
  createInstance: (id) => ({
    id,
    blockType,
    attributes: {
      label: "Selecione",
      helperText: "",
      placeholder: "Selecione uma opção",
      required: false,
      options: [
        { id: "opt-1", label: "Opção 1" },
        { id: "opt-2", label: "Opção 2" },
      ],
    } satisfies AttributesType,
  }),
  blockBtnElement: { icon: ChevronsUpDown, label: "Lista suspensa" },
  canvasComponent: CanvasView,
  formComponent: FormView,
  propertiesComponent: PropertiesView,
};

type Instance = FormBlockInstance & { attributes: AttributesType };

function CanvasView({ blockInstance }: { blockInstance: FormBlockInstance }) {
  const { label, placeholder, required, helperText } = (blockInstance as Instance).attributes;
  return (
    <div className="flex flex-col gap-2 w-full">
      {label?.trim() && (

        <Label className="text-base font-normal! mb-2 whitespace-normal break-words leading-snug">

          {label}

          {required && <span className="text-destructive"> *</span>}

        </Label>

      )}
      <Select disabled>
        <SelectTrigger>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
      </Select>
      {helperText && <p className="text-[0.8rem] text-muted-foreground break-words whitespace-normal">{helperText}</p>}
    </div>
  );
}

function FormView({
  blockInstance,
  handleBlur,
  isError: isSubmitError,
  errorMessage,
}: {
  blockInstance: FormBlockInstance;
  handleBlur?: HandleBlurFunc;
  isError?: boolean;
  errorMessage?: string;
}) {
  const block = blockInstance as Instance;
  const { label, placeholder, options, required, helperText } = block.attributes;

  // Prefill: a resposta salva é o LABEL (`opt?.label ?? ""`). Convertemos
  // de volta pra ID procurando a option correspondente; se não achar, fica
  // vazio (option foi renomeada/removida desde a resposta original).
  const prefill = usePrefillValue(block.id);
  const initialOption = prefill
    ? options.find((o) => o.label === prefill)
    : undefined;
  const [value, setValue] = useState<string>(initialOption?.id ?? "");
  const [isError, setIsError] = useState(false);
  useEffect(() => {
    if (initialOption && handleBlur) {
      handleBlur(block.id, {
        value: initialOption.label,
        meta: { id: initialOption.id },
      });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function onChange(v: string) {
    setValue(v);
    const isValid = !required || v.length > 0;
    setIsError(!isValid);
    const opt = options.find((o) => o.id === v);
    handleBlur?.(block.id, { value: opt?.label ?? "", meta: { id: v } });
  }

  return (
    <div className="flex flex-col gap-2 w-full">
      {label?.trim() && (
        <Label className={`text-base font-normal! mb-2 whitespace-normal break-words leading-snug ${isError || isSubmitError ? "text-destructive" : ""}`}>
          {label}
          {required && <span className="text-destructive"> *</span>}
        </Label>
      )}
      <Select value={value} onValueChange={onChange}>
        <SelectTrigger className={isError || isSubmitError ? "border-destructive!" : ""}>
          <SelectValue placeholder={placeholder} />
        </SelectTrigger>
        <SelectContent>
          {options.map((opt) => (
            <SelectItem key={opt.id} value={opt.id}>
              {opt.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {helperText && <p className="text-[0.8rem] text-muted-foreground break-words whitespace-normal">{helperText}</p>}
      {(isError || isSubmitError) && (
        <p className="text-destructive text-[0.8rem] break-words whitespace-normal">{errorMessage || "Selecione uma opção."}</p>
      )}
    </div>
  );
}

function PropertiesView({
  positionIndex,
  parentId,
  blockInstance,
}: {
  positionIndex?: number;
  parentId?: string;
  blockInstance: FormBlockInstance;
}) {
  const block = blockInstance as Instance;
  const { updateChildBlock } = useBuilderStore();
  const form = useForm<PropertiesType>({
    resolver: zodResolver(propertiesValidateSchema),
    mode: "onBlur",
    defaultValues: {
      label: block.attributes.label,
      helperText: block.attributes.helperText,
      placeholder: block.attributes.placeholder,
      required: block.attributes.required,
    },
  });

  useEffect(() => {
    form.reset({
      label: block.attributes.label,
      helperText: block.attributes.helperText,
      placeholder: block.attributes.placeholder,
      required: block.attributes.required,
    });
  }, [block.attributes, form]);

  function commit(partial: Partial<AttributesType>) {
    if (!parentId) return;
    updateChildBlock(parentId, block.id, {
      ...block,
      attributes: { ...block.attributes, ...partial },
    });
  }

  return (
    <div className="w-full pb-4">
      <div className="w-full flex flex-row items-center justify-between gap-1 bg-foreground/10 rounded-md h-auto p-1 px-2 mb-[10px]">
        <span className="text-sm font-medium text-muted-foreground tracking-wider">
          Lista (dropdown) {positionIndex}
        </span>
        <ChevronDown className="w-4 h-4" />
      </div>
      <Form {...form}>
        <form onSubmit={(e) => e.preventDefault()} className="w-full space-y-3 px-4">
          <FormField
            control={form.control}
            name="label"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-[13px] font-normal">Título</FormLabel>
                <FormControl>
                  <Input {...field} onChange={(e) => { field.onChange(e); commit({ label: e.target.value }); }} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="placeholder"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-[13px] font-normal">Placeholder</FormLabel>
                <FormControl>
                  <Input {...field} onChange={(e) => { field.onChange(e); commit({ placeholder: e.target.value }); }} />
                </FormControl>
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="helperText"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-[13px] font-normal">Nota</FormLabel>
                <FormControl>
                  <Input {...field} onChange={(e) => { field.onChange(e); commit({ helperText: e.target.value }); }} />
                </FormControl>
                <FormDescription className="text-[11px] mt-1">Texto auxiliar.</FormDescription>
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="required"
            render={({ field }) => (
              <FormItem>
                <div className="flex items-center justify-between gap-2">
                  <FormLabel className="text-[13px] font-normal">Obrigatório</FormLabel>
                  <FormControl>
                    <Switch checked={!!field.value} onCheckedChange={(v) => { field.onChange(v); commit({ required: v }); }} />
                  </FormControl>
                </div>
              </FormItem>
            )}
          />
          <div className="space-y-2">
            <Label className="text-[13px] font-normal">Opções</Label>
            {block.attributes.options.map((opt, idx) => (
              <div key={opt.id} className="flex items-center gap-2">
                <Input
                  value={opt.label}
                  onChange={(e) => {
                    const next = [...block.attributes.options];
                    next[idx] = { ...next[idx], label: e.target.value };
                    commit({ options: next });
                  }}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  onClick={() => commit({ options: block.attributes.options.filter((_, i) => i !== idx) })}
                >
                  <X className="w-4 h-4" />
                </Button>
              </div>
            ))}
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() =>
                commit({
                  options: [
                    ...block.attributes.options,
                    { id: `opt-${Date.now()}`, label: `Opção ${block.attributes.options.length + 1}` },
                  ],
                })
              }
            >
              Adicionar opção
            </Button>
          </div>
        </form>
      </Form>
      <OptionTasksPanel blockInstance={blockInstance} />
    </div>
  );
}
