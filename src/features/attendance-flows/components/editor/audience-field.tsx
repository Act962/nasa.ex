"use client";

// "Quem entra neste fluxo" no bloco Início (spec 0154, RF-1): todos, só leads com etiqueta ou só membros da equipe.
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { useTags } from "@/features/tags/hooks/use-tags";
import { useAttendanceMemberOptions } from "../../hooks/use-attendance-flows";
import { FLOW_AUDIENCE_KINDS, FLOW_AUDIENCE_LABELS, parseFlowAudience, type FlowAudience, type FlowAudienceKind } from "../../lib/entry-rules";

interface PickOption {
  id: string;
  label: string;
  color?: string | null;
  note?: string;
}

export function CheckList({
  options,
  selectedIds,
  emptyText,
  maxSelected,
  onChange,
}: {
  options: PickOption[];
  selectedIds: string[];
  emptyText: string;
  /** No limite, as opções ainda não marcadas ficam desligadas. */
  maxSelected?: number;
  onChange: (ids: string[]) => void;
}) {
  const selected = new Set(selectedIds);
  const isFull = maxSelected !== undefined && selected.size >= maxSelected;
  return (
    <div className="max-h-60 space-y-1 overflow-y-auto rounded-md border border-border p-1">
      {options.map((option) => (
        <label key={option.id} className="flex cursor-pointer items-start gap-2 rounded-md px-3 py-2 text-sm hover:bg-muted">
          <Checkbox
            className="mt-0.5"
            checked={selected.has(option.id)}
            disabled={isFull && !selected.has(option.id)}
            onCheckedChange={(checked) => {
              const next = new Set(selected);
              if (checked) next.add(option.id);
              else next.delete(option.id);
              onChange([...next]);
            }}
          />
          {option.color !== undefined && <span className="mt-1.5 size-2.5 shrink-0 rounded-full" style={{ backgroundColor: option.color ?? "#94a3b8" }} />}
          <span className="min-w-0">
            {option.label}
            {option.note && <span className="block text-[11px] text-muted-foreground">{option.note}</span>}
          </span>
        </label>
      ))}
      {options.length === 0 && <p className="p-2 text-xs text-muted-foreground">{emptyText}</p>}
    </div>
  );
}

function memberNote(member: { hasPhone: boolean; usesAstro: boolean }): string | undefined {
  if (!member.hasPhone) return "Sem telefone no cadastro: não vai ser reconhecido.";
  if (member.usesAstro) return "Usa o ASTRO pelo WhatsApp: no número do ASTRO, as mensagens dele vão para o ASTRO.";
  return undefined;
}

export function AudienceField({ value, onChange }: { value: unknown; onChange: (audience: FlowAudience) => void }) {
  const audience = parseFlowAudience(value);
  const { tags } = useTags();
  const { data: memberData } = useAttendanceMemberOptions(audience.kind === "MEMBERS");
  return (
    <div className="space-y-2" data-guide={GUIDE_ANCHORS.flowAstroAudience.id}>
      <Label>Quem entra neste fluxo</Label>
      <Select value={audience.kind} onValueChange={(kind) => onChange({ ...audience, kind: kind as FlowAudienceKind })}>
        <SelectTrigger className="w-full">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {FLOW_AUDIENCE_KINDS.map((kind) => (
            <SelectItem key={kind} value={kind}>
              {FLOW_AUDIENCE_LABELS[kind]}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {audience.kind === "TAGS" && (
        <CheckList
          options={tags.map((tag) => ({ id: tag.id, label: tag.name, color: tag.color ?? null }))}
          selectedIds={audience.tagIds}
          emptyText="Nenhuma etiqueta cadastrada."
          onChange={(tagIds) => onChange({ ...audience, tagIds })}
        />
      )}
      {audience.kind === "MEMBERS" && (
        <CheckList
          options={(memberData?.members ?? []).map((member) => ({ id: member.userId, label: member.name, note: memberNote(member) }))}
          selectedIds={audience.userIds}
          emptyText="Carregando membros..."
          onChange={(userIds) => onChange({ ...audience, userIds })}
        />
      )}
      <p className="text-xs text-muted-foreground">
        {audience.kind === "ALL"
          ? "Qualquer contato do número, menos quem está no público de outro fluxo."
          : "Quem está neste público só é atendido pelos fluxos dele e nunca cai nos fluxos de todos. O membro é reconhecido pelo telefone do cadastro."}
      </p>
    </div>
  );
}
