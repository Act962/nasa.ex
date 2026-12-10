"use client";

import { Button } from "@/components/ui/button";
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
import { Switch } from "@/components/ui/switch";
import { GroupPicker } from "@/features/checklist-broadcast/components/group-picker";
import { useWorkspaceChecklistSettings } from "@/features/checklist-broadcast/hooks/use-checklist-broadcast";
import { zodResolver } from "@hookform/resolvers/zod";
import { useParams } from "next/navigation";
import { useEffect } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import {
  DEFAULT_SEND_CHECKLIST_GROUP_CONFIG,
  type WsSendChecklistGroupConfig,
  wsSendChecklistGroupSchema,
} from "./config";

interface WsSendChecklistGroupDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSubmit: (values: WsSendChecklistGroupConfig) => void;
  defaultValues?: WsSendChecklistGroupConfig;
}

export function WsSendChecklistGroupDialog({
  open,
  onOpenChange,
  onSubmit,
  defaultValues,
}: WsSendChecklistGroupDialogProps) {
  const { workspaceId } = useParams<{ workspaceId: string }>();
  const { data: workspaceSettings } = useWorkspaceChecklistSettings(
    workspaceId ?? "",
  );

  const form = useForm<WsSendChecklistGroupConfig>({
    resolver: zodResolver(wsSendChecklistGroupSchema),
    defaultValues: defaultValues ?? DEFAULT_SEND_CHECKLIST_GROUP_CONFIG,
  });

  useEffect(() => {
    if (open) form.reset(defaultValues ?? DEFAULT_SEND_CHECKLIST_GROUP_CONFIG);
  }, [open, defaultValues, form]);

  const groupMode = useWatch({ control: form.control, name: "groupMode" });
  const groupJid = useWatch({ control: form.control, name: "groupJid" });
  const groupName = useWatch({ control: form.control, name: "groupName" });

  const handleSubmit = (values: WsSendChecklistGroupConfig) => {
    onSubmit(
      values.groupMode === "CARD"
        ? { ...values, groupJid: null, groupName: null }
        : values,
    );
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Enviar checklist no grupo</DialogTitle>
          <DialogDescription>
            Envia o checklist do card num grupo do WhatsApp e, logo abaixo, a
            mensagem de acompanhamento escrita pela IA. Usa o número configurado
            na aba WhatsApp do quadro.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={form.handleSubmit(handleSubmit)}>
          <FieldGroup>
            <Controller
              control={form.control}
              name="groupMode"
              render={({ field }) => (
                <Field>
                  <FieldLabel>Grupo</FieldLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="CARD">
                        Grupo do card (padrão do quadro)
                      </SelectItem>
                      <SelectItem value="CUSTOM">
                        Um grupo específico
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              )}
            />

            {groupMode === "CUSTOM" && (
              <Controller
                control={form.control}
                name="groupJid"
                render={({ fieldState }) => (
                  <Field data-invalid={fieldState.invalid}>
                    <FieldLabel>Grupo específico</FieldLabel>
                    <GroupPicker
                      instanceId={workspaceSettings?.instanceId ?? null}
                      value={
                        groupJid
                          ? { jid: groupJid, name: groupName ?? groupJid }
                          : null
                      }
                      onChange={(group) => {
                        form.setValue("groupJid", group.jid, {
                          shouldValidate: true,
                        });
                        form.setValue("groupName", group.name);
                      }}
                    />
                    {!workspaceSettings?.instanceId && (
                      <FieldDescription>
                        Escolha o número na aba WhatsApp das configurações do
                        quadro.
                      </FieldDescription>
                    )}
                    <FieldError errors={[fieldState.error]} />
                  </Field>
                )}
              />
            )}

            <Controller
              control={form.control}
              name="audience"
              render={({ field }) => (
                <Field>
                  <FieldLabel>Tom da mensagem</FieldLabel>
                  <Select value={field.value} onValueChange={field.onChange}>
                    <SelectTrigger>
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="INHERIT">
                        O do grupo (equipe ou cliente)
                      </SelectItem>
                      <SelectItem value="TEAM">
                        Equipe — cobrança nominal com prazo
                      </SelectItem>
                      <SelectItem value="CLIENT">
                        Cliente — só o andamento
                      </SelectItem>
                    </SelectContent>
                  </Select>
                </Field>
              )}
            />

            <Controller
              control={form.control}
              name="useAi"
              render={({ field }) => (
                <Field orientation="horizontal">
                  <FieldContent>
                    <FieldLabel>Mensagem da IA</FieldLabel>
                    <FieldDescription>
                      Desligado, vai um texto padrão.
                    </FieldDescription>
                  </FieldContent>
                  <Switch
                    checked={field.value}
                    onCheckedChange={field.onChange}
                  />
                </Field>
              )}
            />
          </FieldGroup>

          <DialogFooter className="mt-6">
            <Button type="submit">Salvar</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
