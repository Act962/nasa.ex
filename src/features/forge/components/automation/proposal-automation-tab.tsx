"use client";

import { useRef, useState } from "react";
import {
  Ban,
  Bell,
  Braces,
  Check,
  CircleCheck,
  CircleX,
  Columns3,
  Eye,
  FilePlus,
  FileSignature,
  Mail,
  MessageCircle,
  PenLine,
  Plus,
  Send,
  TriangleAlert,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { FallbackTemplateSection, type OfficialNumber } from "@/features/attendance-flows/components/editor/message-template-fields";
import { GUIDE_ANCHORS } from "@/features/astro-guides/lib/anchors";
import { GUIDE_RESULT_KINDS } from "@/features/astro-guides/lib/result-kinds";
import { useOrgMembersDetailed } from "@/features/settings/hooks/use-org-members";
import { useTags } from "@/features/tags/hooks/use-tags";
import { emitTourResult } from "@/features/tour/store";
import { cn } from "@/lib/utils";
import {
  isTemplateSelectionComplete,
  readTemplateSelection,
  type WorkflowTemplateSelection,
} from "@/features/tracking-executions/components/send-message/template-fields";
import { useForgeEventRules, useSaveForgeEventRule } from "@/features/forge/hooks/use-forge-event-rules";
import {
  FORGE_EVENT_META,
  PROPOSAL_EVENT_VARIABLES,
  PROPOSAL_MESSAGE_MAX_LENGTH,
  renderProposalMessage,
  type ForgeEventGroup,
  type ForgeEventKey,
  type ProposalEventVariable,
} from "@/features/forge/lib/proposal-events";
import { ClosingSettingsCard } from "./closing-settings-card";

// Aba "Automação" (spec 0175): por acontecimento da proposta e do contrato, mover no funil, avisar a equipe e
// mandar mensagem ao cliente.

// Radix Select não aceita valor vazio: "none" representa "sem escolha".
const NONE = "none";

interface EventRuleValues {
  event: ForgeEventKey;
  trackingId: string | null;
  statusId: string | null;
  tagId: string | null;
  notifyTeam: boolean;
  notifyByWhatsApp: boolean;
  notifyByEmail: boolean;
  recipientUserIds: string[];
  teamMessage: string | null;
  notifyLead: boolean;
  leadMessage: string | null;
  leadTemplate: Partial<WorkflowTemplateSelection> | null;
}

interface TrackingOption {
  id: string;
  name: string;
  columns: { id: string; name: string }[];
}

type JourneyItemKey = ForgeEventKey | "CLOSING";

const EVENT_ICONS: Record<ForgeEventKey, LucideIcon> = {
  SENT: Send,
  VIEWED: Eye,
  ACCEPTED: CircleCheck,
  REJECTED: CircleX,
  CONTRACT_CREATED: FilePlus,
  SIGNED: PenLine,
  CONTRACT_CANCELED: Ban,
};

const GROUP_LABELS: Record<ForgeEventGroup, string> = { proposal: "Proposta", contract: "Contrato" };

/** Dados de exemplo da prévia: mostram o formato, não um cliente de verdade. */
const PREVIEW_VALUES: Record<ProposalEventVariable, string> = {
  lead: "Maria Souza",
  primeiro_nome: "Maria",
  telefone: "(86) 99999-0000",
  proposta: "Proposta comercial",
  numero: "42",
  numero_contrato: "17",
  valor: "R$ 2.500,00",
  evento: "aceitou",
  motivo: "achou caro",
  responsavel: "Você",
  empresa: "sua empresa",
  link_proposta: "orbita.nasaex.com/proposta/…",
  link_contrato: "orbita.nasaex.com/contrato/…",
};

const isFunnelRuleOn = (rule: EventRuleValues) => Boolean(rule.statusId || rule.tagId);

/** Aba "Automação" do Comercial: o que acontece depois de cada passo da proposta e do contrato. */
export function ProposalAutomationTab({ onOpenProposals }: { onOpenProposals: () => void }) {
  const { data, isLoading } = useForgeEventRules();
  const [selected, setSelected] = useState<JourneyItemKey>("SENT");

  if (isLoading || !data) return <Spinner />;
  const selectedRule = selected === "CLOSING" ? null : data.rules.find((rule) => rule.event === selected);
  const groups: ForgeEventGroup[] = ["proposal", "contract"];

  return (
    <div className="space-y-4" data-guide={GUIDE_ANCHORS.forgeEventRules.id}>
      {data.proposalsWithoutClient > 0 && (
        <MissingClientBanner
          text={
            data.proposalsWithoutClient === 1
              ? "1 proposta em aberto está sem cliente: nada desta aba roda nela."
              : `${data.proposalsWithoutClient} propostas em aberto estão sem cliente: nada desta aba roda nelas.`
          }
          actionLabel="Ver propostas"
          onAction={onOpenProposals}
        />
      )}
      {data.contractsWithoutClient > 0 && (
        <MissingClientBanner
          text={
            data.contractsWithoutClient === 1
              ? "1 contrato pendente ou ativo está sem cliente: só a equipe é avisada nele. Escolha o cliente ao editar o contrato."
              : `${data.contractsWithoutClient} contratos pendentes ou ativos estão sem cliente: só a equipe é avisada neles. Escolha o cliente ao editar o contrato.`
          }
        />
      )}

      <div className="grid gap-4 md:grid-cols-[280px_minmax(0,1fr)]">
        <nav className="h-fit rounded-xl border border-border p-2" aria-label="Jornada da proposta e do contrato">
          {groups.map((group) => (
            <div key={group} className="border-b border-border pb-1 mb-1">
              <p className="px-2 pt-2 pb-1 text-[11px] tracking-wide text-muted-foreground uppercase">{GROUP_LABELS[group]}</p>
              {data.rules
                .filter((rule) => FORGE_EVENT_META[rule.event].group === group)
                .map((rule) => (
                  <JourneyButton
                    key={rule.event}
                    icon={EVENT_ICONS[rule.event]}
                    label={FORGE_EVENT_META[rule.event].label}
                    isSelected={selected === rule.event}
                    onClick={() => setSelected(rule.event)}
                  />
                ))}
            </div>
          ))}
          <JourneyButton
            icon={FileSignature}
            label="Modelo do contrato"
            isSelected={selected === "CLOSING"}
            onClick={() => setSelected("CLOSING")}
          />
        </nav>

        <div className="min-w-0">
          {selected === "CLOSING" ? (
            <ClosingSettingsCard />
          ) : (
            selectedRule && (
              <EventRuleForm
                key={selectedRule.event}
                initialValues={selectedRule}
                canEdit={data.canEdit}
                trackings={data.trackings}
                officialNumbers={data.officialNumbers}
              />
            )
          )}
          {!data.canEdit && (
            <p className="mt-3 text-xs text-muted-foreground">Só o dono, um administrador ou um moderador muda a automação.</p>
          )}
        </div>
      </div>
    </div>
  );
}

function MissingClientBanner(props: { text: string; actionLabel?: string; onAction?: () => void }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-sm text-warning">
      <span className="flex items-center gap-2">
        <TriangleAlert className="size-4 shrink-0" />
        {props.text}
      </span>
      {props.actionLabel && (
        <Button type="button" size="sm" variant="outline" onClick={props.onAction}>
          {props.actionLabel}
        </Button>
      )}
    </div>
  );
}

function JourneyButton(props: { icon: LucideIcon; label: string; isSelected: boolean; onClick: () => void }) {
  const Icon = props.icon;
  return (
    <button
      type="button"
      onClick={props.onClick}
      aria-current={props.isSelected ? "true" : undefined}
      className={cn(
        "flex w-full items-center gap-2.5 rounded-lg px-2 py-2 text-left transition-colors hover:bg-muted",
        props.isSelected && "bg-muted",
      )}
    >
      <Icon className="size-4 shrink-0 text-muted-foreground" />
      <span className="min-w-0 flex-1 truncate text-sm font-medium">{props.label}</span>
    </button>
  );
}

function MessageField(props: { value: string; placeholder: string; disabled: boolean; onChange: (value: string) => void; hint: string }) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  const insertVariable = (key: string) => {
    const token = `{{${key}}}`;
    // Cortar no limite quebraria a variável no meio.
    if (props.value.length + token.length > PROPOSAL_MESSAGE_MAX_LENGTH) return;
    const position = textareaRef.current?.selectionStart ?? props.value.length;
    props.onChange(`${props.value.slice(0, position)}${token}${props.value.slice(position)}`);
    const caret = position + token.length;
    requestAnimationFrame(() => {
      textareaRef.current?.focus();
      textareaRef.current?.setSelectionRange(caret, caret);
    });
  };
  return (
    <div className="space-y-1.5">
      <Textarea
        ref={textareaRef}
        value={props.value}
        onChange={(event) => props.onChange(event.target.value)}
        rows={3}
        maxLength={PROPOSAL_MESSAGE_MAX_LENGTH}
        disabled={props.disabled}
        placeholder={props.placeholder}
      />
      <div className="flex items-center justify-between gap-3">
        <p className="text-[11px] text-muted-foreground">{props.hint}</p>
        <DropdownMenu>
          <DropdownMenuTrigger asChild disabled={props.disabled}>
            <Button type="button" variant="ghost" size="sm" className="h-7 shrink-0 gap-1 rounded-full text-xs text-info">
              <Braces className="size-3.5" /> Inserir dado
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="max-h-72 w-64 overflow-y-auto">
            {PROPOSAL_EVENT_VARIABLES.map((variable) => (
              <DropdownMenuItem key={variable.key} onSelect={() => insertVariable(variable.key)} className="flex-col items-start gap-0">
                <span className="text-sm">{variable.description}</span>
                <span className="font-mono text-[11px] text-muted-foreground">{`{{${variable.key}}}`}</span>
              </DropdownMenuItem>
            ))}
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </div>
  );
}

/** Uma linha do cartão: ícone, título, resumo e chave. O conteúdo só aparece com a chave ligada. */
function RuleRow(props: {
  icon: LucideIcon;
  title: string;
  description: string;
  checked: boolean;
  disabled: boolean;
  onChange: (checked: boolean) => void;
  children?: React.ReactNode;
}) {
  const Icon = props.icon;
  return (
    <div className="px-5 py-4">
      <label className="flex items-center gap-3">
        <span className={cn("grid size-8 shrink-0 place-items-center rounded-lg bg-muted", props.checked && "bg-info/15 text-info")}>
          <Icon className="size-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-semibold">{props.title}</span>
          <span className="block text-xs text-muted-foreground">{props.description}</span>
        </span>
        <Switch checked={props.checked} disabled={props.disabled} onCheckedChange={props.onChange} />
      </label>
      {props.checked && props.children && <div className="mt-4 space-y-3 sm:pl-11">{props.children}</div>}
    </div>
  );
}

function InlineSelect(props: {
  value: string | null;
  emptyLabel: string;
  options: { id: string; name: string }[];
  disabled: boolean;
  onChange: (value: string | null) => void;
}) {
  return (
    <Select value={props.value ?? NONE} disabled={props.disabled} onValueChange={(value) => props.onChange(value === NONE ? null : value)}>
      <SelectTrigger className="h-8 w-auto max-w-56 rounded-full text-xs">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={NONE}>{props.emptyLabel}</SelectItem>
        {props.options.map((option) => (
          <SelectItem key={option.id} value={option.id}>
            {option.name}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function ChannelPill(props: { icon: LucideIcon; label: string; checked: boolean; disabled: boolean; isFixed?: boolean; onChange?: (checked: boolean) => void }) {
  const Icon = props.icon;
  return (
    <button
      type="button"
      disabled={props.disabled || props.isFixed}
      aria-pressed={props.checked}
      onClick={() => props.onChange?.(!props.checked)}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs transition-colors",
        props.checked ? "border-info/50 bg-info/10 text-foreground" : "text-muted-foreground hover:bg-muted",
        props.isFixed && "cursor-default",
      )}
    >
      {props.checked ? <Check className="size-3.5 text-info" /> : <Plus className="size-3.5" />}
      <Icon className="size-3.5" />
      {props.label}
    </button>
  );
}

function EventRuleForm(props: {
  initialValues: EventRuleValues;
  canEdit: boolean;
  trackings: TrackingOption[];
  officialNumbers: OfficialNumber[];
}) {
  const [values, setValues] = useState<EventRuleValues>(props.initialValues);
  const [isFunnelOn, setIsFunnelOn] = useState(isFunnelRuleOn(props.initialValues) || Boolean(props.initialValues.trackingId));
  const { tags } = useTags();
  const { data: membersData } = useOrgMembersDetailed();
  const members = membersData?.members ?? [];
  const saveRule = useSaveForgeEventRule();
  const meta = FORGE_EVENT_META[values.event];
  const isDisabled = !props.canEdit || saveRule.isPending;
  const selectedTracking = props.trackings.find((tracking) => tracking.id === values.trackingId);
  const responsibleLabel = meta.group === "contract" ? "o responsável (ou quem criou o contrato)" : "o responsável pela proposta";

  const update = (patch: Partial<EventRuleValues>) => setValues((current) => ({ ...current, ...patch }));

  const recipients = members.filter((member) => values.recipientUserIds.includes(member.userId));
  const availableMembers = members.filter((member) => !values.recipientUserIds.includes(member.userId));
  const recipientsWithoutPhone = values.notifyByWhatsApp ? recipients.filter((member) => member.hasWhatsAppPhone === false) : [];

  const handleSave = () => {
    if (values.notifyLead && values.leadTemplate && !isTemplateSelectionComplete(values.leadTemplate)) {
      toast.error("Escolha o template e preencha todas as variáveis, ou desligue o template.");
      return;
    }
    // Quem saiu da empresa não aparece na lista e sai ao salvar (o servidor recusaria quem não é membro).
    const memberIds = new Set(members.map((member) => member.userId));
    const funnel = isFunnelOn
      ? { trackingId: values.trackingId, statusId: values.statusId, tagId: values.tagId }
      : { trackingId: null, statusId: null, tagId: null };
    saveRule.mutate(
      {
        ...values,
        ...funnel,
        recipientUserIds: membersData ? values.recipientUserIds.filter((userId) => memberIds.has(userId)) : values.recipientUserIds,
        teamMessage: values.teamMessage?.trim() || null,
        leadMessage: values.leadMessage?.trim() || null,
        leadTemplate: values.leadTemplate ? readTemplateSelection(values.leadTemplate) : null,
      },
      {
        onSuccess: () => {
          toast.success(`"${meta.label}" salvo`);
          emitTourResult({ kind: GUIDE_RESULT_KINDS.forgeEventRuleSaved });
        },
        onError: (error) => toast.error(error instanceof Error ? error.message : "Não foi possível salvar"),
      },
    );
  };

  const leadPreview = renderProposalMessage(values.leadMessage?.trim() || meta.defaultLeadMessage, PREVIEW_VALUES);

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-base font-semibold">{meta.label}</h3>
        <p className="text-xs text-muted-foreground">{meta.hint}</p>
      </div>

      <div className="divide-y divide-border overflow-hidden rounded-[var(--radius)] border border-line bg-card">
        <RuleRow
          icon={Columns3}
          title="Mover no funil"
          description={isFunnelOn ? "Só move o lead que está no funil escolhido." : "Desligado"}
          checked={isFunnelOn}
          disabled={isDisabled}
          onChange={setIsFunnelOn}
        >
          <div className="flex flex-wrap items-center gap-2 text-sm">
            <span>Levar o lead para</span>
            <InlineSelect
              value={values.trackingId}
              emptyLabel="Escolha o funil"
              options={props.trackings}
              disabled={isDisabled}
              onChange={(trackingId) => update({ trackingId, statusId: null })}
            />
            <span className="text-muted-foreground">›</span>
            <InlineSelect
              value={values.statusId}
              emptyLabel="Não mudar de coluna"
              options={selectedTracking?.columns ?? []}
              disabled={isDisabled || !selectedTracking}
              onChange={(statusId) => update({ statusId })}
            />
            <span>e marcar a tag</span>
            <InlineSelect value={values.tagId} emptyLabel="Nenhuma" options={tags} disabled={isDisabled} onChange={(tagId) => update({ tagId })} />
          </div>
          <p className="text-[11px] text-muted-foreground">
            Mover dispara os gatilhos da coluna, como no arraste. A tag começa os fluxos &quot;Lead com Tag&quot;.
          </p>
        </RuleRow>

        <RuleRow
          icon={Users}
          title="Avisar a equipe"
          description="Quem fez a mudança não recebe."
          checked={values.notifyTeam}
          disabled={isDisabled}
          onChange={(notifyTeam) => update({ notifyTeam })}
        >
          <div className="space-y-1.5">
            <p className="text-xs text-muted-foreground">Para</p>
            <div className="flex flex-wrap items-center gap-1.5">
              {recipients.length === 0 && <span className="text-xs text-muted-foreground">Ninguém escolhido: vai para {responsibleLabel}.</span>}
              {recipients.map((member) => (
                <span key={member.userId} className="inline-flex items-center gap-1.5 rounded-full border bg-muted/40 py-0.5 pr-1 pl-1 text-xs">
                  <span className="grid size-5 place-items-center rounded-full bg-info/15 text-[10px] font-semibold text-info">
                    {member.user.name.slice(0, 1).toUpperCase()}
                  </span>
                  {member.user.name}
                  <button
                    type="button"
                    disabled={isDisabled}
                    aria-label={`Tirar ${member.user.name}`}
                    className="grid size-5 place-items-center rounded-full text-muted-foreground hover:bg-muted"
                    onClick={() => update({ recipientUserIds: values.recipientUserIds.filter((userId) => userId !== member.userId) })}
                  >
                    <X className="size-3" />
                  </button>
                </span>
              ))}
              {availableMembers.length > 0 && (
                <Popover>
                  <PopoverTrigger asChild disabled={isDisabled}>
                    <button type="button" className="inline-flex items-center gap-1 rounded-full border border-dashed px-2.5 py-1 text-xs text-info hover:bg-info/5">
                      <Plus className="size-3" /> Pessoa
                    </button>
                  </PopoverTrigger>
                  <PopoverContent align="start" className="w-64 p-1">
                    {availableMembers.map((member) => (
                      <button
                        key={member.userId}
                        type="button"
                        className="flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-sm hover:bg-muted"
                        onClick={() => update({ recipientUserIds: [...values.recipientUserIds, member.userId] })}
                      >
                        <span className="truncate">{member.user.name}</span>
                        {member.hasWhatsAppPhone === false && <span className="shrink-0 text-[11px] text-warning">sem telefone</span>}
                      </button>
                    ))}
                  </PopoverContent>
                </Popover>
              )}
            </div>
          </div>
          <div className="space-y-1.5">
            <p className="text-xs text-muted-foreground">Por onde</p>
            <div className="flex flex-wrap gap-1.5">
              <ChannelPill icon={Bell} label="Sino e celular" checked disabled={isDisabled} isFixed />
              <ChannelPill
                icon={MessageCircle}
                label="WhatsApp"
                checked={values.notifyByWhatsApp}
                disabled={isDisabled}
                onChange={(notifyByWhatsApp) => update({ notifyByWhatsApp })}
              />
              <ChannelPill
                icon={Mail}
                label="E-mail"
                checked={values.notifyByEmail}
                disabled={isDisabled}
                onChange={(notifyByEmail) => update({ notifyByEmail })}
              />
            </div>
            {values.notifyByWhatsApp && (
              <p className="text-[11px] text-muted-foreground">
                WhatsApp sai pelo número escolhido em &quot;Números dos avisos&quot; (engrenagem) e consome Stars. No número oficial, só chega a quem escreveu para ele nas últimas 24h.
              </p>
            )}
            {recipientsWithoutPhone.length > 0 && (
              <p className="text-[11px] text-warning">
                {recipientsWithoutPhone.map((member) => member.user.name).join(", ")} sem telefone: fica de fora do WhatsApp.
              </p>
            )}
          </div>
          <MessageField
            value={values.teamMessage ?? ""}
            placeholder={meta.defaultTeamMessage}
            disabled={isDisabled}
            hint="Em branco, vai o texto de exemplo."
            onChange={(teamMessage) => update({ teamMessage })}
          />
        </RuleRow>

        <RuleRow
          icon={MessageCircle}
          title="Mandar mensagem ao cliente"
          description="WhatsApp pela conversa do cliente (sem conversa, pelo número de &quot;Números dos avisos&quot;). Consome Stars."
          checked={values.notifyLead}
          disabled={isDisabled}
          onChange={(notifyLead) => update({ notifyLead })}
        >
          <MessageField
            value={values.leadMessage ?? ""}
            placeholder={meta.defaultLeadMessage}
            disabled={isDisabled}
            hint="Em branco, vai o texto de exemplo."
            onChange={(leadMessage) => update({ leadMessage })}
          />
          <div className="max-w-md rounded-2xl rounded-bl-sm border border-success/30 bg-success/10 px-3 py-2 text-sm">
            <span className="block text-[11px] text-success">Prévia com dados de exemplo</span>
            <span className="whitespace-pre-wrap">{leadPreview}</span>
          </div>
          {props.officialNumbers.length > 0 ? (
            <FallbackTemplateSection
              numbers={props.officialNumbers}
              value={values.leadTemplate}
              onChange={(leadTemplate) => update({ leadTemplate })}
              disabledHint="Só vale para número da API oficial. Sem template, a mensagem não sai quando o cliente não escreve há mais de 24h, e a linha do tempo do lead mostra o motivo."
            />
          ) : (
            <p className="text-[11px] text-muted-foreground">Número não oficial: a mensagem sai sempre como texto.</p>
          )}
        </RuleRow>
      </div>

      {props.canEdit && (
        <div className="flex justify-end">
          <Button
            type="button"
            onClick={handleSave}
            disabled={saveRule.isPending}
            className="min-w-40"
            data-guide={GUIDE_ANCHORS.forgeEventRuleSave.id}
          >
            {saveRule.isPending ? "Salvando..." : `Salvar "${meta.label}"`}
          </Button>
        </div>
      )}
    </div>
  );
}
