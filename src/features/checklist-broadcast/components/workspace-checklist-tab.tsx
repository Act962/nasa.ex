"use client";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Separator } from "@/components/ui/separator";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { zodResolver } from "@hookform/resolvers/zod";
import { InfoIcon } from "lucide-react";
import { useEffect } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import {
  useChecklistInstances,
  useUpdateWorkspaceChecklistSettings,
  useWorkspaceChecklistSettings,
} from "../hooks/use-checklist-broadcast";
import { GroupPicker } from "./group-picker";

const settingsSchema = z
  .object({
    instanceId: z.string().nullable(),
    group: z.object({ jid: z.string(), name: z.string() }).nullable(),
    audience: z.enum(["TEAM", "CLIENT"]),
    useAi: z.boolean(),
    dailyEnabled: z.boolean(),
    dailyTime: z.string(),
    dailyWeekdays: z.array(z.string()),
    dailyScope: z.enum(["ATTENTION", "PENDING"]),
    attentionWindowDays: z.string(),
  })
  .refine(
    (values) => !values.dailyEnabled || (values.instanceId && values.group),
    {
      message: "Escolha o número e o grupo padrão para ligar o envio diário",
      path: ["dailyEnabled"],
    },
  )
  .refine((values) => !values.dailyEnabled || values.dailyWeekdays.length > 0, {
    message: "Escolha pelo menos um dia",
    path: ["dailyWeekdays"],
  });

type SettingsFormValues = z.infer<typeof settingsSchema>;

// Hora cheia: o envio diário roda na varredura de hora em hora que já existe.
const TIME_OPTIONS = Array.from({ length: 15 }, (_, index) =>
  `${String(6 + index).padStart(2, "0")}:00`,
);

const WEEKDAY_OPTIONS = [
  { value: "1", label: "Seg" },
  { value: "2", label: "Ter" },
  { value: "3", label: "Qua" },
  { value: "4", label: "Qui" },
  { value: "5", label: "Sex" },
  { value: "6", label: "Sáb" },
  { value: "0", label: "Dom" },
];

const WINDOW_OPTIONS = ["0", "1", "2", "3", "5", "7"];

function windowLabel(days: string) {
  if (days === "0") return "Atrasado ou vencendo hoje";
  if (days === "1") return "Atrasado ou vencendo até amanhã";
  return `Atrasado ou vencendo em até ${days} dias`;
}

export function WorkspaceChecklistTab({
  workspaceId,
}: {
  workspaceId: string;
}) {
  const { data: settings, isLoading: isLoadingSettings } =
    useWorkspaceChecklistSettings(workspaceId);
  const { data: instances = [], isLoading: isLoadingInstances } =
    useChecklistInstances();
  const updateSettings = useUpdateWorkspaceChecklistSettings();

  const form = useForm<SettingsFormValues>({
    resolver: zodResolver(settingsSchema),
    defaultValues: {
      instanceId: null,
      group: null,
      audience: "TEAM",
      useAi: true,
      dailyEnabled: false,
      dailyTime: "08:00",
      dailyWeekdays: ["1", "2", "3", "4", "5"],
      dailyScope: "ATTENTION",
      attentionWindowDays: "2",
    },
  });

  useEffect(() => {
    if (!settings) return;
    form.reset({
      instanceId: settings.instanceId,
      group: settings.groupJid
        ? {
            jid: settings.groupJid,
            name: settings.groupName ?? settings.groupJid,
          }
        : null,
      audience: settings.audience,
      useAi: settings.useAi,
      dailyEnabled: settings.dailyEnabled,
      dailyTime: settings.dailyTime,
      dailyWeekdays: settings.dailyWeekdays.map(String),
      dailyScope: settings.dailyScope,
      attentionWindowDays: String(settings.attentionWindowDays),
    });
  }, [settings, form]);

  const instanceId = useWatch({ control: form.control, name: "instanceId" });
  const isDailyEnabled = useWatch({
    control: form.control,
    name: "dailyEnabled",
  });

  const handleSubmit = (values: SettingsFormValues) => {
    updateSettings.mutate(
      {
        workspaceId,
        instanceId: values.instanceId,
        groupJid: values.group?.jid ?? null,
        groupName: values.group?.name ?? null,
        audience: values.audience,
        useAi: values.useAi,
        dailyEnabled: values.dailyEnabled,
        dailyTime: values.dailyTime,
        dailyWeekdays: values.dailyWeekdays.map(Number),
        dailyScope: values.dailyScope,
        attentionWindowDays: Number(values.attentionWindowDays),
      },
      {
        onSuccess: () => toast.success("Configurações do WhatsApp salvas"),
        onError: (error) => toast.error(error.message),
      },
    );
  };

  if (isLoadingSettings || isLoadingInstances) {
    return <Skeleton className="h-96 w-full" />;
  }

  return (
    <form
      onSubmit={form.handleSubmit(handleSubmit)}
      className="max-w-xl space-y-6"
    >
      <div>
        <h3 className="text-lg font-semibold">Checklist no WhatsApp</h3>
        <p className="text-sm text-muted-foreground">
          Vale para todos os cards deste quadro. Cada card pode trocar o grupo.
        </p>
      </div>

      {instances.length === 0 && (
        <Alert>
          <InfoIcon />
          <AlertTitle>Nenhum número disponível</AlertTitle>
          <AlertDescription>
            Conecte um WhatsApp (uazapi) em algum tracking do qual você
            participa. A API oficial da Meta não envia mensagens para grupos.
          </AlertDescription>
        </Alert>
      )}

      <FieldGroup>
        <Controller
          control={form.control}
          name="instanceId"
          render={({ field }) => (
            <Field>
              <FieldLabel>Número que envia</FieldLabel>
              <Select
                value={field.value ?? ""}
                onValueChange={(value) => {
                  field.onChange(value);
                  form.setValue("group", null);
                }}
                disabled={instances.length === 0}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Escolha o número" />
                </SelectTrigger>
                <SelectContent>
                  {instances.map((instance) => (
                    <SelectItem key={instance.id} value={instance.id}>
                      {instance.label}
                      {instance.phoneNumber ? ` · ${instance.phoneNumber}` : ""}
                      {!instance.isConnected ? " (desconectado)" : ""}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
        />

        <Controller
          control={form.control}
          name="group"
          render={({ field }) => (
            <Field>
              <FieldLabel>Grupo padrão</FieldLabel>
              <GroupPicker
                instanceId={instanceId}
                value={field.value}
                onChange={field.onChange}
              />
            </Field>
          )}
        />

        <Controller
          control={form.control}
          name="audience"
          render={({ field }) => (
            <Field>
              <FieldLabel>Este grupo é</FieldLabel>
              <ToggleGroup
                type="single"
                variant="outline"
                value={field.value}
                onValueChange={(value) => value && field.onChange(value)}
                className="w-full"
              >
                <ToggleGroupItem value="TEAM" className="flex-1">
                  Da equipe
                </ToggleGroupItem>
                <ToggleGroupItem value="CLIENT" className="flex-1">
                  Do cliente
                </ToggleGroupItem>
              </ToggleGroup>
              <FieldDescription>
                Da equipe: cobrança com o nome e o prazo de cada pessoa. Do
                cliente: só o andamento, sem nomes da equipe nem atrasos.
              </FieldDescription>
            </Field>
          )}
        />

        <Controller
          control={form.control}
          name="useAi"
          render={({ field }) => (
            <Field orientation="horizontal">
              <FieldContent>
                <FieldLabel>Mensagem escrita pela IA</FieldLabel>
                <FieldDescription>
                  Desligado, vai um texto padrão no lugar. A IA consome Stars.
                </FieldDescription>
              </FieldContent>
              <Switch checked={field.value} onCheckedChange={field.onChange} />
            </Field>
          )}
        />

        <Controller
          control={form.control}
          name="attentionWindowDays"
          render={({ field }) => (
            <Field>
              <FieldLabel>Cobrar itens</FieldLabel>
              <Select value={field.value} onValueChange={field.onChange}>
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {WINDOW_OPTIONS.map((days) => (
                    <SelectItem key={days} value={days}>
                      {windowLabel(days)}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
          )}
        />
      </FieldGroup>

      <Separator />

      <FieldGroup>
        <Controller
          control={form.control}
          name="dailyEnabled"
          render={({ field, fieldState }) => (
            <Field orientation="horizontal" data-invalid={fieldState.invalid}>
              <FieldContent>
                <FieldLabel>Envio diário automático</FieldLabel>
                <FieldDescription>
                  Manda o checklist dos cards com itens pendentes no grupo de
                  cada card.
                </FieldDescription>
                <FieldError errors={[fieldState.error]} />
              </FieldContent>
              <Switch checked={field.value} onCheckedChange={field.onChange} />
            </Field>
          )}
        />

        {isDailyEnabled && (
          <>
            <div className="grid gap-4 sm:grid-cols-[140px_1fr]">
              <Controller
                control={form.control}
                name="dailyTime"
                render={({ field }) => (
                  <Field>
                    <FieldLabel>Horário</FieldLabel>
                    <Select value={field.value} onValueChange={field.onChange}>
                      <SelectTrigger>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        {TIME_OPTIONS.map((time) => (
                          <SelectItem key={time} value={time}>
                            {time}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </Field>
                )}
              />
              <Controller
                control={form.control}
                name="dailyWeekdays"
                render={({ field, fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel>Dias</FieldLabel>
                    <ToggleGroup
                      type="multiple"
                      variant="outline"
                      value={field.value}
                      onValueChange={field.onChange}
                      className="flex-wrap"
                    >
                      {WEEKDAY_OPTIONS.map((weekday) => (
                        <ToggleGroupItem
                          key={weekday.value}
                          value={weekday.value}
                        >
                          {weekday.label}
                        </ToggleGroupItem>
                      ))}
                    </ToggleGroup>
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
            </div>

            <Controller
              control={form.control}
              name="dailyScope"
              render={({ field }) => (
                <Field>
                  <FieldLabel>Quais cards</FieldLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="ATTENTION">
                        Com item atrasado ou vencendo
                      </SelectItem>
                      <SelectItem value="PENDING">
                        Todos com item pendente
                      </SelectItem>
                    </SelectContent>
                  </Select>
                  <FieldDescription>
                    Cards concluídos ou arquivados nunca são enviados.
                  </FieldDescription>
                </Field>
              )}
            />
          </>
        )}
      </FieldGroup>

      <div className="flex justify-end">
        <Button type="submit" disabled={updateSettings.isPending}>
          Salvar
        </Button>
      </div>
    </form>
  );
}
