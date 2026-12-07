import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Field, FieldDescription, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  DEFAULT_HTTP_RESPONSE_VARIABLE,
  HTTP_METHODS,
  MAX_HTTP_HEADERS,
  hasHttpBody,
  headerNameProblem,
  httpResponseVariableOf,
} from "@/features/workflows/lib/http-request";
import { zodResolver } from "@hookform/resolvers/zod";
import { XIcon } from "lucide-react";
import { useEffect } from "react";
import { Controller, useFieldArray, useForm } from "react-hook-form";
import { z } from "zod";

const formSchema = z.object({
  endpoint: z
    .string()
    .trim()
    .regex(/^https?:\/\/\S+$/i, { message: "A URL começa com https:// ou http://" }),
  method: z.enum(HTTP_METHODS),
  headers: z
    .array(
      z.object({
        key: z.string().refine((key) => !headerNameProblem(key), { message: "Nome de cabeçalho inválido" }),
        value: z.string(),
      }),
    )
    .max(MAX_HTTP_HEADERS),
  body: z.string().optional(),
  variableName: z.string().optional(),
});

export type HttpRequestFormValues = z.infer<typeof formSchema>;

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: HttpRequestFormValues) => void;
  defaultValues?: Partial<HttpRequestFormValues>;
}

function toFormValues(defaultValues?: Partial<HttpRequestFormValues>): HttpRequestFormValues {
  return {
    endpoint: defaultValues?.endpoint || "",
    method: defaultValues?.method || "GET",
    headers: Array.isArray(defaultValues?.headers) ? defaultValues.headers : [],
    body: defaultValues?.body || "",
    variableName: defaultValues?.variableName || "",
  };
}

export const HttpRequestDialog = ({ open, onOpenChange, onSubmit, defaultValues }: Props) => {
  const form = useForm<HttpRequestFormValues>({
    resolver: zodResolver(formSchema),
    defaultValues: toFormValues(defaultValues),
  });
  const headerFields = useFieldArray({ control: form.control, name: "headers" });

  useEffect(() => {
    form.reset(toFormValues(defaultValues));
  }, [defaultValues, form, open]);

  const watchMethod = form.watch("method");

  const handleSubmit = (values: HttpRequestFormValues) => {
    onSubmit({ ...values, headers: values.headers.filter((header) => header.key.trim()) });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-node-config className="max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Requisição HTTP</DialogTitle>
          <DialogDescription>Envia dados para outro sistema, como um webhook do n8n.</DialogDescription>
        </DialogHeader>
        <form onSubmit={form.handleSubmit(handleSubmit)}>
          <FieldGroup>
            <Controller
              control={form.control}
              name="method"
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="method">Método</FieldLabel>
                  <Select onValueChange={field.onChange} value={field.value}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {HTTP_METHODS.map((method) => (
                        <SelectItem key={method} value={method}>
                          {method}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </Field>
              )}
            />
            <Controller
              control={form.control}
              name="endpoint"
              render={({ field, fieldState }) => (
                <Field>
                  <FieldLabel htmlFor="endpoint">URL</FieldLabel>
                  <Input id="endpoint" placeholder="https://n8n.suaempresa.com/webhook/novo-lead" {...field} />
                  <FieldDescription>
                    {fieldState.error?.message ?? "Aceita variáveis, como {{lead_id}}. Endereço interno (localhost, rede privada) é recusado."}
                  </FieldDescription>
                </Field>
              )}
            />
            <Field>
              <FieldLabel>Cabeçalhos</FieldLabel>
              {headerFields.fields.map((headerField, index) => (
                <div key={headerField.id} className="flex items-center gap-2">
                  <Input placeholder="Authorization" {...form.register(`headers.${index}.key`)} />
                  <Input placeholder="Bearer seu-token" {...form.register(`headers.${index}.value`)} />
                  <Button type="button" variant="ghost" size="icon" title="Tirar" onClick={() => headerFields.remove(index)}>
                    <XIcon className="size-4" />
                  </Button>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="border-dashed"
                disabled={headerFields.fields.length >= MAX_HTTP_HEADERS}
                onClick={() => headerFields.append({ key: "", value: "" })}
              >
                Adicionar cabeçalho
              </Button>
              <FieldDescription>
                {form.formState.errors.headers ? "Algum nome de cabeçalho está inválido." : "Quem edita esta automação vê os valores, inclusive tokens."}
              </FieldDescription>
            </Field>
            {hasHttpBody(watchMethod) && (
              <Controller
                control={form.control}
                name="body"
                render={({ field }) => (
                  <Field>
                    <FieldLabel htmlFor="body">Corpo</FieldLabel>
                    <Textarea
                      id="body"
                      placeholder={'{\n  "leadId": "{{lead_id}}",\n  "nome": "{{nome}}",\n  "telefone": "{{phone}}",\n  "resumo": "{{resumo_ia}}"\n}'}
                      className="min-h-[140px] font-mono text-sm"
                      {...field}
                    />
                    <FieldDescription>
                      JSON vai com Content-Type: application/json e as variáveis entram sem quebrar o JSON. Use {"{{nome}}"},{" "}
                      {"{{phone}}"}, {"{{email}}"}, {"{{lead_id}}"} e as outras do Enviar Mensagem. {"{{resumo_ia}}"} manda um
                      resumo da conversa feito pela IA (2★, cobrado só quando sai).
                    </FieldDescription>
                  </Field>
                )}
              />
            )}
            <Controller
              control={form.control}
              name="variableName"
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="variableName">Guardar a resposta em</FieldLabel>
                  <Input id="variableName" placeholder={DEFAULT_HTTP_RESPONSE_VARIABLE} {...field} />
                  <FieldDescription>
                    Os passos seguintes leem a resposta, como {`{{${httpResponseVariableOf(field.value)}.data.id}}`}. Se o
                    sistema de destino falhar ou não responder em 10 segundos, a automação para aqui, sem repetir o envio.
                  </FieldDescription>
                </Field>
              )}
            />
          </FieldGroup>
          <DialogFooter className="mt-4">
            <Button type="submit">Salvar</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
