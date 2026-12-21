"use client";

import { useMemo, useState } from "react";
import dayjs from "dayjs";
import { toast } from "sonner";
import { CalendarIcon, XIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  Dialog,
  DialogBody,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Spinner } from "@/components/ui/spinner";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";
import { normalizeWhatsappPhoneBr, phoneMaskFull } from "@/utils/format-phone";
import {
  CUSTOM_REMINDER_VARIABLES,
  MAX_CUSTOM_REMINDER_RECIPIENTS,
  RECURRENCE_LABELS,
  type CustomReminderRecurrence,
} from "../lib/custom-reminder";
import {
  useCustomReminderOptions,
  useDeleteCustomReminder,
  useReminderLeadSearch,
  useReminderTemplates,
  useSaveCustomReminder,
} from "../hooks/use-custom-reminders";

// Formulário do lembrete personalizado (spec 0188, RF-3): janela no centro da tela, componentes do shadcn.

type RecipientKind = "lead" | "team" | "phone";

export interface EditableCustomReminder {
  id: string;
  title: string;
  message: string;
  trackingId: string | null;
  leadId: string | null;
  leadName: string | null;
  recipientPhones: string[];
  recurrenceType: CustomReminderRecurrence;
  remindTime: string;
  nextRemindAt: Date | string | null;
  templateName: string | null;
  templateLanguage: string | null;
  templateParams: string[];
}

const DEFAULT_MESSAGE = "Olá, {nome}! Passando para lembrar: ";

function FieldLabel({ children }: { children: React.ReactNode }) {
  return (
    <p className="mb-1.5 text-xs font-medium text-muted-foreground">
      {children}
    </p>
  );
}

type ReminderOptions = NonNullable<
  ReturnType<typeof useCustomReminderOptions>["data"]
>;

interface InitialFormState {
  recipientKind: RecipientKind;
  lead: { id: string; name: string; phone: string } | null;
  teamPhones: string[];
  otherPhones: string[];
}

function initialRecipients(
  reminder: EditableCustomReminder | null,
  options: ReminderOptions,
): InitialFormState {
  if (!reminder)
    return {
      recipientKind: "team",
      lead: null,
      teamPhones: [],
      otherPhones: [],
    };
  if (reminder.leadId) {
    return {
      recipientKind: "lead",
      lead: {
        id: reminder.leadId,
        name: reminder.leadName ?? "Cliente",
        phone: reminder.recipientPhones[0] ?? "",
      },
      teamPhones: [],
      otherPhones: [],
    };
  }
  // Lembrete salvo com números que não são da equipe abre na aba "Outro número".
  const teamSet = new Set(
    options.team.map((member) => normalizeWhatsappPhoneBr(member.phone)),
  );
  const isAllTeam = reminder.recipientPhones.every((phone) =>
    teamSet.has(phone),
  );
  return isAllTeam
    ? {
        recipientKind: "team",
        lead: null,
        teamPhones: reminder.recipientPhones,
        otherPhones: [],
      }
    : {
        recipientKind: "phone",
        lead: null,
        teamPhones: [],
        otherPhones: reminder.recipientPhones,
      };
}

export function CustomReminderDialog({
  open,
  onOpenChange,
  reminder,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  reminder: EditableCustomReminder | null;
}) {
  const { data: options } = useCustomReminderOptions({ enabled: open });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent scrollable className="sm:max-w-xl">
        <DialogHeader className="px-6 pt-6">
          <DialogTitle>
            {reminder ? "Editar lembrete" : "Novo lembrete"}
          </DialogTitle>
          <DialogDescription>
            Cada envio fica registrado na Agenda de envios: enviado, entregue,
            lido ou com falha.
          </DialogDescription>
        </DialogHeader>
        {open && options ? (
          <ReminderForm
            key={reminder?.id ?? "new"}
            reminder={reminder}
            options={options}
            onClose={() => onOpenChange(false)}
          />
        ) : (
          <div className="flex justify-center py-16">
            <Spinner />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function ReminderForm({
  reminder,
  options,
  onClose,
}: {
  reminder: EditableCustomReminder | null;
  options: ReminderOptions;
  onClose: () => void;
}) {
  const save = useSaveCustomReminder();
  const remove = useDeleteCustomReminder();
  const [initial] = useState(() => initialRecipients(reminder, options));

  const [title, setTitle] = useState(reminder?.title ?? "");
  const [message, setMessage] = useState(reminder?.message ?? DEFAULT_MESSAGE);
  const [recipientKind, setRecipientKind] = useState<RecipientKind>(
    initial.recipientKind,
  );
  const [lead, setLead] = useState(initial.lead);
  const [leadQuery, setLeadQuery] = useState("");
  const [teamPhones, setTeamPhones] = useState<string[]>(initial.teamPhones);
  const [otherPhones, setOtherPhones] = useState<string[]>(initial.otherPhones);
  const [phoneDraft, setPhoneDraft] = useState("");
  const [trackingId, setTrackingId] = useState<string | null>(
    reminder?.trackingId ?? null,
  );
  const [recurrenceType, setRecurrenceType] =
    useState<CustomReminderRecurrence>(reminder?.recurrenceType ?? "ONCE");
  const [firstDate, setFirstDate] = useState<Date>(() =>
    reminder?.nextRemindAt
      ? new Date(reminder.nextRemindAt)
      : dayjs().add(1, "day").toDate(),
  );
  const [remindTime, setRemindTime] = useState(reminder?.remindTime ?? "09:00");
  const [templateKey, setTemplateKey] = useState<string | null>(
    reminder?.templateName && reminder.templateLanguage
      ? `${reminder.templateName}|${reminder.templateLanguage}`
      : null,
  );
  const [templateParams, setTemplateParams] = useState<string[]>(
    reminder?.templateParams ?? [],
  );

  const numbers = options.numbers;
  const selectedNumber =
    numbers.find((number) => number.trackingId === trackingId) ?? null;
  const { data: templateData, isLoading: isLoadingTemplates } =
    useReminderTemplates(trackingId, {
      enabled: Boolean(selectedNumber?.isOfficial),
    });
  const templates = templateData?.templates ?? [];
  const selectedTemplate =
    templates.find(
      (template) => `${template.name}|${template.language}` === templateKey,
    ) ?? null;
  const { data: leadResults } = useReminderLeadSearch(leadQuery, {
    enabled: recipientKind === "lead" && !lead,
  });

  const recipientPhones = useMemo(() => {
    if (recipientKind === "lead") return lead?.phone ? [lead.phone] : [];
    if (recipientKind === "team") return teamPhones;
    return otherPhones;
  }, [recipientKind, lead, teamPhones, otherPhones]);

  const addOtherPhone = () => {
    const normalized = normalizeWhatsappPhoneBr(phoneDraft);
    if (!normalized) return toast.error("Telefone inválido. Use DDD + número.");
    if (otherPhones.length >= MAX_CUSTOM_REMINDER_RECIPIENTS)
      return toast.error(`No máximo ${MAX_CUSTOM_REMINDER_RECIPIENTS} números`);
    setOtherPhones((current) => [...new Set([...current, normalized])]);
    setPhoneDraft("");
  };

  const toggleTeamPhone = (phone: string) =>
    setTeamPhones((current) =>
      current.includes(phone)
        ? current.filter((item) => item !== phone)
        : [...current, phone],
    );

  const handleSave = () => {
    if (!title.trim()) return toast.error("Dê um nome ao lembrete");
    if (!trackingId) return toast.error("Escolha o número que envia");
    if (recipientPhones.length === 0)
      return toast.error("Escolha para quem vai o lembrete");
    const [templateName, templateLanguage] = selectedTemplate
      ? [selectedTemplate.name, selectedTemplate.language]
      : [null, null];
    save.mutate(
      {
        id: reminder?.id,
        title,
        message,
        trackingId,
        leadId: recipientKind === "lead" ? (lead?.id ?? null) : null,
        recipientPhones,
        recurrenceType,
        remindTime,
        firstDate: dayjs(firstDate).format("YYYY-MM-DD"),
        dayOfMonth: null,
        templateName,
        templateLanguage,
        templateParams: selectedTemplate
          ? templateParams.slice(0, selectedTemplate.bodyVariableCount)
          : [],
      },
      {
        onSuccess: () => {
          toast.success(reminder ? "Lembrete atualizado" : "Lembrete criado");
          onClose();
        },
        onError: (error) =>
          toast.error(error.message || "Não foi possível salvar"),
      },
    );
  };

  const handleDelete = () => {
    if (!reminder) return;
    remove.mutate(
      { reminderId: reminder.id },
      {
        onSuccess: () => {
          toast.success("Lembrete excluído");
          onClose();
        },
        onError: (error) =>
          toast.error(error.message || "Não foi possível excluir"),
      },
    );
  };

  return (
    <>
      <DialogBody className="space-y-5">
        <div>
          <FieldLabel>Nome do lembrete</FieldLabel>
          <Input
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            placeholder="Ex.: Reunião de alinhamento"
            maxLength={120}
          />
        </div>

        <div>
          <FieldLabel>Para quem</FieldLabel>
          <ToggleGroup
            type="single"
            variant="outline"
            value={recipientKind}
            onValueChange={(value) =>
              value && setRecipientKind(value as RecipientKind)
            }
          >
            <ToggleGroupItem value="lead">Um cliente</ToggleGroupItem>
            <ToggleGroupItem value="team">Equipe</ToggleGroupItem>
            <ToggleGroupItem value="phone">Outro número</ToggleGroupItem>
          </ToggleGroup>

          {recipientKind === "lead" && (
            <div className="mt-2">
              {lead ? (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs">
                  {lead.name} · {phoneMaskFull(lead.phone)}
                  <button
                    type="button"
                    onClick={() => setLead(null)}
                    aria-label="Trocar cliente"
                  >
                    <XIcon className="size-3" />
                  </button>
                </span>
              ) : (
                <>
                  <Input
                    value={leadQuery}
                    onChange={(event) => setLeadQuery(event.target.value)}
                    placeholder="Buscar cliente pelo nome ou telefone"
                  />
                  <ul className="mt-1 max-h-40 overflow-y-auto rounded-md border">
                    {(leadResults?.leads ?? []).map((result) => (
                      <li key={result.id}>
                        <button
                          type="button"
                          className="flex w-full justify-between px-3 py-2 text-left text-sm hover:bg-muted"
                          onClick={() =>
                            setLead({
                              id: result.id,
                              name: result.name,
                              phone: result.phone ?? "",
                            })
                          }
                        >
                          <span className="truncate">{result.name}</span>
                          <span className="text-xs text-muted-foreground">
                            {phoneMaskFull(result.phone)}
                          </span>
                        </button>
                      </li>
                    ))}
                    {leadResults && leadResults.leads.length === 0 && (
                      <li className="px-3 py-2 text-xs text-muted-foreground">
                        Nenhum cliente com telefone encontrado.
                      </li>
                    )}
                  </ul>
                </>
              )}
            </div>
          )}

          {recipientKind === "team" && (
            <div className="mt-2 flex flex-wrap gap-1.5">
              {options.team.map((member) => {
                const phone =
                  normalizeWhatsappPhoneBr(member.phone) ?? member.phone;
                const isSelected = teamPhones.includes(phone);
                return (
                  <button
                    key={member.userId}
                    type="button"
                    onClick={() => toggleTeamPhone(phone)}
                    className={cn(
                      "rounded-full border px-3 py-1 text-xs transition-colors",
                      isSelected
                        ? "border-primary bg-primary/10 text-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {member.name}
                  </button>
                );
              })}
              {options.team.length === 0 && (
                <p className="text-xs text-muted-foreground">
                  Ninguém da equipe tem telefone no perfil. Use “Outro número”.
                </p>
              )}
            </div>
          )}

          {recipientKind === "phone" && (
            <div className="mt-2 space-y-2">
              <div className="flex gap-2">
                <Input
                  value={phoneDraft}
                  onChange={(event) => setPhoneDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addOtherPhone();
                    }
                  }}
                  placeholder="(86) 99999-0000"
                />
                <Button type="button" variant="outline" onClick={addOtherPhone}>
                  Adicionar
                </Button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {otherPhones.map((phone) => (
                  <span
                    key={phone}
                    className="inline-flex items-center gap-1.5 rounded-full bg-muted px-3 py-1 text-xs"
                  >
                    {phoneMaskFull(phone)}
                    <button
                      type="button"
                      onClick={() =>
                        setOtherPhones((current) =>
                          current.filter((item) => item !== phone),
                        )
                      }
                      aria-label="Remover"
                    >
                      <XIcon className="size-3" />
                    </button>
                  </span>
                ))}
              </div>
            </div>
          )}
          <p className="mt-1.5 text-xs text-muted-foreground">
            Cada pessoa recebe a sua mensagem e tem o seu status.
          </p>
        </div>

        <div>
          <FieldLabel>Enviar pelo número</FieldLabel>
          <Select
            value={trackingId ?? undefined}
            onValueChange={(value) => {
              setTrackingId(value);
              setTemplateKey(null);
              setTemplateParams([]);
            }}
          >
            <SelectTrigger className="w-full">
              <SelectValue placeholder="Escolha o número" />
            </SelectTrigger>
            <SelectContent>
              {numbers.map((number) => (
                <SelectItem
                  key={number.trackingId}
                  value={number.trackingId}
                  disabled={!number.isConnected}
                >
                  {number.name}
                  {number.phone ? ` · ${phoneMaskFull(number.phone)}` : ""}
                  {number.isOfficial ? " · oficial" : ""}
                  {!number.isConnected ? " · desconectado" : ""}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        <div>
          <FieldLabel>Mensagem</FieldLabel>
          <Textarea
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            rows={4}
            maxLength={4000}
          />
          <p className="mt-1.5 text-xs text-muted-foreground">
            Variáveis:{" "}
            {CUSTOM_REMINDER_VARIABLES.map(
              (variable) => `{${variable.key}}`,
            ).join(" ")}
          </p>
        </div>

        {selectedNumber?.isOfficial && (
          <div className="rounded-xl border border-warning/40 bg-warning/5 p-3">
            <p className="text-sm font-medium">
              Número oficial: escolha o modelo da Meta
            </p>
            <p className="text-xs text-muted-foreground">
              Fora da janela de 24 horas o WhatsApp só aceita modelo aprovado.
              Com a conversa aberta, sai a mensagem acima.
            </p>
            {templateData?.error ? (
              <p className="mt-2 text-xs text-destructive">
                {templateData.error}
              </p>
            ) : (
              <Select
                value={templateKey ?? undefined}
                onValueChange={(value) => {
                  setTemplateKey(value);
                  setTemplateParams([]);
                }}
              >
                <SelectTrigger className="mt-2 w-full">
                  <SelectValue
                    placeholder={
                      isLoadingTemplates
                        ? "Carregando modelos…"
                        : "Sem modelo (não envia com a conversa fechada)"
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {templates.map((template) => (
                    <SelectItem
                      key={`${template.name}|${template.language}`}
                      value={`${template.name}|${template.language}`}
                    >
                      {template.name} ({template.language})
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
            {selectedTemplate && (
              <div className="mt-2 space-y-2">
                <p className="whitespace-pre-wrap rounded-md bg-muted px-3 py-2 text-xs text-muted-foreground">
                  {selectedTemplate.bodyText}
                </p>
                {Array.from(
                  { length: selectedTemplate.bodyVariableCount },
                  (_unused, index) => (
                    <div
                      key={index}
                      className="flex items-center gap-2 text-xs"
                    >
                      <code className="rounded bg-muted px-1.5 py-0.5">{`{{${index + 1}}}`}</code>
                      <span>→</span>
                      <Select
                        value={templateParams[index]}
                        onValueChange={(value) =>
                          setTemplateParams((current) => {
                            const next = [...current];
                            next[index] = value;
                            return next;
                          })
                        }
                      >
                        <SelectTrigger className="h-8 w-40">
                          <SelectValue placeholder="Escolha" />
                        </SelectTrigger>
                        <SelectContent>
                          {CUSTOM_REMINDER_VARIABLES.map((variable) => (
                            <SelectItem key={variable.key} value={variable.key}>
                              {variable.label}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  ),
                )}
              </div>
            )}
          </div>
        )}

        <div>
          <FieldLabel>Quando</FieldLabel>
          <ToggleGroup
            type="single"
            variant="outline"
            value={recurrenceType}
            onValueChange={(value) =>
              value && setRecurrenceType(value as CustomReminderRecurrence)
            }
            className="flex-wrap"
          >
            {(Object.keys(RECURRENCE_LABELS) as CustomReminderRecurrence[]).map(
              (recurrence) => (
                <ToggleGroupItem key={recurrence} value={recurrence}>
                  {RECURRENCE_LABELS[recurrence]}
                </ToggleGroupItem>
              ),
            )}
          </ToggleGroup>
          <div className="mt-2 flex gap-2">
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  className="flex-1 justify-start font-normal"
                >
                  <CalendarIcon className="mr-2 size-4" />
                  {recurrenceType === "ONCE" ? "" : "A partir de "}
                  {dayjs(firstDate).format("DD/MM/YYYY")}
                </Button>
              </PopoverTrigger>
              <PopoverContent className="w-auto p-0" align="start">
                <Calendar
                  mode="single"
                  selected={firstDate}
                  onSelect={(date) => date && setFirstDate(date)}
                  disabled={(date) => dayjs(date).isBefore(dayjs(), "day")}
                />
              </PopoverContent>
            </Popover>
            <Input
              type="time"
              value={remindTime}
              onChange={(event) => setRemindTime(event.target.value)}
              className="w-28"
            />
          </div>
          {recurrenceType !== "ONCE" && (
            <p className="mt-1.5 text-xs text-muted-foreground">
              A repetição segue o dia da semana ou do mês da primeira data.
            </p>
          )}
        </div>
      </DialogBody>

      <DialogFooter className="border-t px-6 py-4">
        {reminder && (
          <Button
            type="button"
            variant="ghost"
            className="mr-auto text-destructive"
            onClick={handleDelete}
            disabled={remove.isPending}
          >
            Excluir
          </Button>
        )}
        <Button type="button" variant="outline" onClick={onClose}>
          Cancelar
        </Button>
        <Button type="button" onClick={handleSave} disabled={save.isPending}>
          {save.isPending ? "Salvando…" : "Salvar lembrete"}
        </Button>
      </DialogFooter>
    </>
  );
}
