"use client";

// Configuração do bloco "Avisar a equipe" no FlowAstro (spec 0156): para quem, o texto, o template reserva e o resumo da IA.
import { XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import type { WorkflowTemplateSelection } from "@/features/tracking-executions/components/send-message/template-fields";
import {
  MAX_NOTIFY_MEMBERS,
  MAX_NOTIFY_PHONES,
  hasInvalidTypedPhone,
  parseNotifyRecipients,
  parseNotifyTeamOptions,
  type NotifyRecipients,
} from "@/features/workflows/lib/notify-team-recipients";
import { useAttendanceMemberOptions } from "../../hooks/use-attendance-flows";
import { CheckList } from "./audience-field";
import { FallbackTemplateSection, type OfficialNumber } from "./message-template-fields";
import { VariableTextarea } from "./variable-textarea";

type NodeData = Record<string, unknown>;

function memberNote(member: { hasPhone: boolean }, sendWhatsApp: boolean): string {
  if (!sendWhatsApp) return "Recebe no sino da plataforma";
  return member.hasPhone ? "Recebe no sino e no WhatsApp" : "Sem telefone no cadastro: só no sino";
}

export function NotifyTeamForm({ data, onChange, officialNumbers }: { data: NodeData; onChange: (data: NodeData) => void; officialNumbers: OfficialNumber[] }) {
  const recipients: NotifyRecipients = parseNotifyRecipients(data) ?? { responsible: true, userIds: [], phones: [] };
  // O que está sendo digitado fica como está; vazio só sai ao clicar no X.
  const typedPhones = Array.isArray((data.recipients as { phones?: unknown } | undefined)?.phones)
    ? ((data.recipients as { phones: unknown[] }).phones.map((phone) => String(phone ?? "")) as string[])
    : [];
  const options = parseNotifyTeamOptions(data);
  const { data: memberData, isLoading } = useAttendanceMemberOptions();
  const members = memberData?.members ?? [];
  const memberIds = new Set(members.map((member) => member.userId));
  const missingIds = isLoading ? [] : recipients.userIds.filter((userId) => !memberIds.has(userId));
  const setRecipients = (changes: Partial<NotifyRecipients>) =>
    onChange({ ...data, recipients: { responsible: recipients.responsible, userIds: recipients.userIds, phones: typedPhones, ...changes } });
  const hasNobody = !recipients.responsible && recipients.userIds.length === 0 && recipients.phones.length === 0;
  const fallbackTemplate = data.fallbackTemplate && typeof data.fallbackTemplate === "object" ? (data.fallbackTemplate as Partial<WorkflowTemplateSelection>) : null;

  return (
    <div className="space-y-5" data-guide={GUIDE_ANCHORS.flowAstroNotifyTeam.id}>
      <div className="space-y-2">
        <Label>Para quem</Label>
        <label className="flex cursor-pointer items-start gap-2 rounded-md border border-border px-3 py-2 text-sm hover:bg-muted">
          <Checkbox className="mt-0.5" checked={recipients.responsible} onCheckedChange={(checked) => setRecipients({ responsible: checked === true })} />
          <span>
            Responsável pelo lead
            <span className="block text-[11px] text-muted-foreground">Quem a Distribuição escolheu ou quem já atende o lead.</span>
          </span>
        </label>
      </div>

      <div className="space-y-2">
        <Label className="text-xs text-muted-foreground">Membros da equipe</Label>
        <CheckList
          options={[
            ...members.map((member) => ({ id: member.userId, label: member.name, note: memberNote(member, options.sendWhatsApp) })),
            ...missingIds.map((userId) => ({ id: userId, label: "Membro removido", note: "Não faz mais parte da empresa e não recebe o aviso." })),
          ]}
          selectedIds={recipients.userIds}
          emptyText={isLoading ? "Carregando membros..." : "Nenhum membro na empresa."}
          maxSelected={MAX_NOTIFY_MEMBERS}
          onChange={(userIds) => setRecipients({ userIds: userIds.slice(0, MAX_NOTIFY_MEMBERS) })}
        />
        {recipients.userIds.length >= MAX_NOTIFY_MEMBERS && (
          <p className="text-[11px] text-muted-foreground">Limite de {MAX_NOTIFY_MEMBERS} membros atingido. Desmarque alguém para escolher outro.</p>
        )}
      </div>

      <div className="space-y-2">
        <Label className="text-xs text-muted-foreground">Números de WhatsApp</Label>
        {typedPhones.map((phone, index) => (
          <div key={index} className="space-y-1">
            <div className="flex items-center gap-2">
              <Input
                value={phone}
                placeholder="86 99999-0000 ou {{vars.telefone}}"
                onChange={(event) => setRecipients({ phones: typedPhones.map((item, itemIndex) => (itemIndex === index ? event.target.value : item)) })}
              />
              <Button variant="ghost" size="icon" title="Tirar" onClick={() => setRecipients({ phones: typedPhones.filter((_, itemIndex) => itemIndex !== index) })}>
                <XIcon className="size-4" />
              </Button>
            </div>
            {phone.trim() && hasInvalidTypedPhone(phone) && <p className="text-[11px] text-destructive">Número com formato errado. Use DDD e número, como 86 99999-0000.</p>}
          </div>
        ))}
        <Button
          variant="outline"
          size="sm"
          className="w-full border-dashed"
          disabled={typedPhones.length >= MAX_NOTIFY_PHONES}
          onClick={() => setRecipients({ phones: [...typedPhones, ""] })}
        >
          Adicionar número
        </Button>
        <p className="text-[11px] text-muted-foreground">Até {MAX_NOTIFY_PHONES} números. Quem recebe por número não vê o link da plataforma.</p>
      </div>

      {hasNobody && <p className="text-xs text-destructive">Escolha pelo menos um destino para o aviso.</p>}

      <div className="space-y-1.5">
        <Label>Aviso</Label>
        <VariableTextarea
          rows={5}
          value={options.message}
          onChange={(message) => onChange({ ...data, message })}
          placeholder="{{nome}} quer falar sobre {{vars.ramo}}"
          maxLength={1000}
        />
        <p className="text-[11px] text-muted-foreground">Use as variáveis para mandar o que o cliente escolheu nos botões.</p>
      </div>

      <label className="flex items-start gap-2 text-sm">
        <Checkbox className="mt-0.5" checked={options.sendWhatsApp} onCheckedChange={(checked) => onChange({ ...data, sendWhatsApp: checked === true })} />
        <span>
          Membros também pelo WhatsApp
          <span className="block text-[11px] text-muted-foreground">
            O WhatsApp sai pelo número deste fluxo, para o telefone do cadastro de cada membro. Os números acima recebem sempre pelo WhatsApp.
          </span>
        </span>
      </label>

      <label className="flex items-start gap-2 text-sm">
        <Checkbox className="mt-0.5" checked={options.shouldHandOff} onCheckedChange={(checked) => onChange({ ...data, shouldHandOff: checked === true })} />
        <span>
          Passar a conversa para a equipe
          <span className="block text-[11px] text-muted-foreground">
            A IA e os fluxos esperam até alguém da equipe responder, em qualquer funil. Se ninguém responder no prazo, a equipe recebe um lembrete no sino. Vale
            para empresas com o estado de atendimento automático.
          </span>
        </span>
      </label>

      {officialNumbers.length > 0 && (
        <FallbackTemplateSection
          numbers={officialNumbers}
          value={fallbackTemplate}
          onChange={(selection) => onChange({ ...data, fallbackTemplate: selection })}
          disabledHint="No número oficial, quem não escreveu para o número nas últimas 24h só recebe por template. Sem template, essa pessoa recebe só no sino (se for membro) e o fluxo segue."
        />
      )}

      <label className="flex items-start gap-2 text-sm">
        <Checkbox className="mt-0.5" checked={options.includeAiSummary} onCheckedChange={(checked) => onChange({ ...data, includeAiSummary: checked === true })} />
        <span>
          Incluir resumo da conversa feito pela IA
          <span className="block text-[11px] text-muted-foreground">Resume as últimas 20 mensagens. Custa 2★ por aviso. Se a IA falhar, o aviso sai sem o resumo e não cobra.</span>
        </span>
      </label>
    </div>
  );
}
