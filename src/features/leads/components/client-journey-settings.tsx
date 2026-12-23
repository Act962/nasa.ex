"use client";

import { useState } from "react";
import { PlusIcon, Trash2Icon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useQueryListForms } from "@/features/form/hooks/use-form";
import {
  useClientJourneySettings,
  useSetJourneyBoard,
  useSetJourneyStageChecklist,
  useUpdateClientPanelLabels,
} from "../hooks/use-lead-client-panel";

// Configuração do acompanhamento do cliente por funil (spec 0193, RF-1, RF-4 e RF-13).

const NO_BOARD_VALUE = "__no_board__";
const NO_RESPONSIBLE_VALUE = "__nobody__";
const NO_FORM_VALUE = "__noform__";

interface TemplateItem {
  title: string;
  dueInDays?: number | null;
  responsibleId?: string | null;
  isClientVisible?: boolean;
  formId?: string | null;
}

function StageChecklistEditor({
  stage,
  members,
  forms,
}: {
  stage: { id: string; name: string; checklistTemplate: TemplateItem[] };
  members: { id: string; name: string }[];
  forms: { id: string; name: string }[];
}) {
  const saveChecklist = useSetJourneyStageChecklist();
  const [items, setItems] = useState<TemplateItem[]>(stage.checklistTemplate);
  const isDirty = JSON.stringify(items) !== JSON.stringify(stage.checklistTemplate);
  const update = (index: number, patch: Partial<TemplateItem>) =>
    setItems((current) => current.map((item, itemIndex) => (itemIndex === index ? { ...item, ...patch } : item)));

  return (
    <div className="space-y-2 rounded-lg border p-2.5">
      <p className="text-sm font-medium">{stage.name}</p>
      {items.map((item, index) => (
        <div key={index} className="space-y-1.5 rounded-md bg-muted/40 p-1.5">
        <div className="flex items-center gap-1.5">
          <Input value={item.title} onChange={(event) => update(index, { title: event.target.value })} placeholder="Item" maxLength={200} className="h-8" />
          <Input
            type="number"
            min={0}
            value={item.dueInDays ?? ""}
            onChange={(event) => update(index, { dueInDays: event.target.value === "" ? null : Number(event.target.value) })}
            placeholder="Dias"
            className="h-8 w-16"
            aria-label="Prazo em dias"
          />
          <Select value={item.responsibleId ?? NO_RESPONSIBLE_VALUE} onValueChange={(value) => update(index, { responsibleId: value === NO_RESPONSIBLE_VALUE ? null : value })}>
            <SelectTrigger className="h-8 w-28">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_RESPONSIBLE_VALUE}>Sem responsável</SelectItem>
              {members.map((member) => (
                <SelectItem key={member.id} value={member.id}>
                  {member.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Button variant="ghost" size="icon" className="size-8 shrink-0" onClick={() => setItems((current) => current.filter((_, itemIndex) => itemIndex !== index))} aria-label="Tirar item">
            <Trash2Icon className="size-3.5" />
          </Button>
        </div>
        <div className="flex items-center gap-2">
          <label className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
            <Switch checked={item.isClientVisible ?? false} onCheckedChange={(checked) => update(index, { isClientVisible: checked })} />
            Cliente vê
          </label>
          <Select value={item.formId ?? NO_FORM_VALUE} onValueChange={(value) => update(index, { formId: value === NO_FORM_VALUE ? null : value })}>
            <SelectTrigger className="h-8 min-w-0 flex-1" aria-label="Formulário que conclui o item">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value={NO_FORM_VALUE}>Sem formulário</SelectItem>
              {forms.map((form) => (
                <SelectItem key={form.id} value={form.id}>
                  Conclui com: {form.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        </div>
      ))}
      <div className="flex items-center justify-between gap-2">
        <Button variant="ghost" size="xs" onClick={() => setItems((current) => [...current, { title: "" }])}>
          <PlusIcon className="size-3.5" />
          Item
        </Button>
        {isDirty && (
          <Button
            size="xs"
            className="rounded-full"
            disabled={saveChecklist.isPending || items.some((item) => !item.title.trim())}
            onClick={() => saveChecklist.mutate({ stageId: stage.id, items: items.map((item) => ({ ...item, title: item.title.trim() })) })}
          >
            Salvar
          </Button>
        )}
      </div>
    </div>
  );
}

export function ClientJourneySettings({ trackingId }: { trackingId: string }) {
  const { settings, isLoading } = useClientJourneySettings(trackingId);
  const { forms } = useQueryListForms({ enabled: !!settings?.journeyWorkspaceId });
  const setBoard = useSetJourneyBoard();
  const updateLabels = useUpdateClientPanelLabels();
  const [panelLabel, setPanelLabel] = useState<string | null>(null);
  const [stageLabel, setStageLabel] = useState<string | null>(null);

  if (isLoading || !settings) return <p className="text-sm text-muted-foreground">Carregando…</p>;

  const saveLabels = () =>
    updateLabels.mutate({ panelLabel: panelLabel ?? settings.labels.panelLabel, stageLabel: stageLabel ?? settings.labels.stageLabel });

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">
        Escolha um quadro do Workspace: cada coluna vira uma etapa do cliente, e a ficha do lead ganha uma aba com o que falta.
      </p>
      <Select
        value={settings.journeyWorkspaceId ?? NO_BOARD_VALUE}
        onValueChange={(value) => setBoard.mutate({ trackingId, workspaceId: value === NO_BOARD_VALUE ? null : value })}
        disabled={setBoard.isPending}
      >
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NO_BOARD_VALUE}>Sem acompanhamento</SelectItem>
          {settings.workspaces.map((workspace) => (
            <SelectItem key={workspace.id} value={workspace.id}>
              {workspace.name}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {settings.journeyWorkspaceId && (
        <>
          <div className="grid grid-cols-2 gap-2">
            <Input
              value={panelLabel ?? settings.labels.panelLabel}
              onChange={(event) => setPanelLabel(event.target.value)}
              onBlur={() => panelLabel !== null && saveLabels()}
              maxLength={30}
              aria-label="Nome da aba"
              placeholder="Acompanhamento"
            />
            <Input
              value={stageLabel ?? settings.labels.stageLabel}
              onChange={(event) => setStageLabel(event.target.value)}
              onBlur={() => stageLabel !== null && saveLabels()}
              maxLength={30}
              aria-label="Nome da etapa"
              placeholder="Etapa"
            />
          </div>
          <p className="text-xs text-muted-foreground">Itens que entram no card quando o cliente chega em cada etapa:</p>
          {settings.stages.map((stage) => (
            <StageChecklistEditor key={`${stage.id}-${JSON.stringify(stage.checklistTemplate)}`} stage={stage} members={settings.members} forms={forms} />
          ))}
        </>
      )}
    </div>
  );
}
